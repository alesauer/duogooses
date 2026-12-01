from __future__ import annotations

from datetime import timedelta
from typing import Any

from flask import jsonify, request
from flask_smorest import Blueprint
from sqlalchemy import case, func, select

from app.core.errors import AppError
from app.core.security import get_current_access, parse_uuid, require_roles
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.adaptive.models import MasteryRecord
from app.modules.auth.models import ClassRoom, Enrollment, OrganizationMembership, User
from app.modules.content.models import (
    Activity,
    Competency,
    Lesson,
    Module,
    Subject,
)
from app.modules.content.service import subject_visibility_filter
from app.modules.gamification.models import XPTransaction
from app.modules.learning.models import Attempt, ProgressRecord

analytics_blp = Blueprint(
    "analytics",
    __name__,
    url_prefix="/api/v1/analytics",
    description="Teacher and institutional learning analytics with tenant isolation",
)


@analytics_blp.route("/overview", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def analytics_overview():
    """RF-083/084: Teacher/Admin dashboard KPIs, activity trend, mastery and review queue."""
    ctx = get_current_access()
    org_id_raw = request.args.get("organization_id")
    org_id = parse_uuid(org_id_raw, "organization_id") if org_id_raw else None

    if org_id is not None and not ctx.can_author_in_org(org_id):
        raise AppError("FORBIDDEN", "Acesso negado aos indicadores desta organização.", 403)

    # Determine visible subject IDs for this scope
    subj_q = select(Subject.id)
    if org_id is not None:
        subj_q = subj_q.where(Subject.organization_id == org_id)
    else:
        subj_q = subj_q.where(subject_visibility_filter(ctx))
    subject_ids = list(db.session.scalars(subj_q).all())

    # Scope learners strictly by org if org_id is given or if non-platform admin has org memberships
    scoped_user_ids: list | None = None
    if org_id is not None:
        scoped_user_ids = list(
            db.session.scalars(
                select(OrganizationMembership.user_id).where(
                    OrganizationMembership.organization_id == org_id
                )
            ).all()
        )
    elif not ctx.is_platform_admin and ctx.allowed_org_ids:
        scoped_user_ids = list(
            db.session.scalars(
                select(OrganizationMembership.user_id).where(
                    OrganizationMembership.organization_id.in_(ctx.allowed_org_ids)
                )
            ).all()
        )

    # Lesson IDs in visible subjects (works for both unit-scoped and direct modules)
    lesson_ids: list = []
    if subject_ids:
        lesson_ids = list(
            db.session.scalars(
                select(Lesson.id)
                .join(Module, Module.id == Lesson.module_id)
                .where(Module.subject_id.in_(subject_ids))
            ).all()
        )

    since_14d = utcnow() - timedelta(days=14)
    act_ids: list = []
    if lesson_ids:
        act_ids = list(
            db.session.scalars(select(Activity.id).where(Activity.lesson_id.in_(lesson_ids))).all()
        )

    # Strict zero-leak guard: if tenant has no learners or no activities, metrics are strictly 0
    empty_scope = (scoped_user_ids is not None and len(scoped_user_ids) == 0) or (
        len(subject_ids) == 0 or len(act_ids) == 0
    )

    if empty_scope:
        total_attempts_14d = 0
        correct_attempts_14d = 0
        active_learners_14d = 0
        trend_rows = []
    else:
        attempt_filters = [Attempt.created_at >= since_14d, Attempt.activity_id.in_(act_ids)]
        if scoped_user_ids is not None:
            attempt_filters.append(Attempt.user_id.in_(scoped_user_ids))

        total_attempts_14d = (
            db.session.scalar(select(func.count(Attempt.id)).where(*attempt_filters)) or 0
        )
        correct_attempts_14d = (
            db.session.scalar(
                select(func.count(Attempt.id)).where(*attempt_filters, Attempt.is_correct.is_(True))
            )
            or 0
        )
        active_learners_14d = (
            db.session.scalar(
                select(func.count(func.distinct(Attempt.user_id))).where(*attempt_filters)
            )
            or 0
        )

        # Daily trend over last 14 days
        day_bucket = func.date_trunc("day", Attempt.created_at).label("day")
        trend_rows = db.session.execute(
            select(
                day_bucket,
                func.count(Attempt.id).label("attempts"),
                func.sum(case((Attempt.is_correct.is_(True), 1), else_=0)).label("correct"),
            )
            .where(*attempt_filters)
            .group_by(day_bucket)
            .order_by(day_bucket.asc())
        ).all()
    daily_trend = [
        {
            "date": row.day.strftime("%Y-%m-%d") if row.day else "",
            "attempts": int(row.attempts or 0),
            "correct": int(row.correct or 0),
            "accuracy_pct": round((int(row.correct or 0) / int(row.attempts)) * 100.0, 1)
            if row.attempts
            else 0.0,
        }
        for row in trend_rows
    ]

    # Competency mastery averages
    if not subject_ids or (scoped_user_ids is not None and len(scoped_user_ids) == 0):
        competency_mastery = []
    else:
        mastery_q = (
            select(
                Competency.id,
                Competency.code,
                Competency.name,
                func.avg(MasteryRecord.mastery_score).label("avg_score"),
                func.count(MasteryRecord.id).label("learners"),
            )
            .join(MasteryRecord, MasteryRecord.competency_id == Competency.id)
            .where(Competency.subject_id.in_(subject_ids))
            .group_by(Competency.id, Competency.code, Competency.name)
            .order_by(func.avg(MasteryRecord.mastery_score).asc())
            .limit(10)
        )
        if scoped_user_ids is not None:
            mastery_q = mastery_q.where(MasteryRecord.user_id.in_(scoped_user_ids))

        competency_mastery = [
            {
                "competency_id": str(r.id),
                "code": r.code,
                "name": r.name,
                "avg_mastery_pct": round(float(r.avg_score or 0.0) * 100.0, 1),
                "learners_count": int(r.learners or 0),
            }
            for r in db.session.execute(mastery_q).all()
        ]

    # Editorial review queue (lessons awaiting review)
    review_queue = []
    if lesson_ids:
        pending_lessons = db.session.scalars(
            select(Lesson)
            .where(Lesson.id.in_(lesson_ids), Lesson.status == "in_review")
            .order_by(Lesson.updated_at.desc())
            .limit(20)
        ).all()
        review_queue = [
            {
                "lesson_id": str(ls.id),
                "title": ls.title,
                "status": ls.status,
                "updated_at": isoformat_utc(ls.updated_at),
            }
            for ls in pending_lessons
        ]

    # Completions count
    if not lesson_ids or (scoped_user_ids is not None and len(scoped_user_ids) == 0):
        completed_lessons_count = 0
    else:
        comp_q = select(func.count(ProgressRecord.id)).where(
            ProgressRecord.status == "completed",
            ProgressRecord.lesson_id.in_(lesson_ids),
        )
        if scoped_user_ids is not None:
            comp_q = comp_q.where(ProgressRecord.user_id.in_(scoped_user_ids))
        completed_lessons_count = db.session.scalar(comp_q) or 0

    return jsonify(
        {
            "kpis": {
                "subjects_count": len(subject_ids),
                "lessons_count": len(lesson_ids),
                "active_learners_14d": int(active_learners_14d),
                "attempts_14d": int(total_attempts_14d),
                "accuracy_pct_14d": (
                    round((correct_attempts_14d / total_attempts_14d) * 100.0, 1)
                    if total_attempts_14d
                    else 0.0
                ),
                "completed_lessons_total": int(completed_lessons_count),
                "pending_review_count": len(review_queue),
            },
            "daily_trend": daily_trend,
            "competency_mastery": competency_mastery,
            "review_queue": review_queue,
        }
    ), 200


@analytics_blp.route("/classes/<class_id>", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def analytics_class_report(class_id: str):
    ctx = get_current_access()
    cid = parse_uuid(class_id, "class_id")
    classroom = db.session.get(ClassRoom, cid)
    if classroom is None:
        raise AppError("NOT_FOUND", "Turma não encontrada.", 404)
    if not ctx.can_author_in_org(classroom.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado ao relatório desta turma.", 403)

    enrollments = db.session.execute(
        select(Enrollment, User)
        .join(User, User.id == Enrollment.user_id)
        .where(Enrollment.class_id == cid, Enrollment.status == "active")
    ).all()

    students_report: list[dict[str, Any]] = []
    for _enr, user in enrollments:
        att_total = (
            db.session.scalar(select(func.count(Attempt.id)).where(Attempt.user_id == user.id)) or 0
        )
        att_ok = (
            db.session.scalar(
                select(func.count(Attempt.id)).where(
                    Attempt.user_id == user.id, Attempt.is_correct.is_(True)
                )
            )
            or 0
        )
        completed = (
            db.session.scalar(
                select(func.count(ProgressRecord.id)).where(
                    ProgressRecord.user_id == user.id, ProgressRecord.status == "completed"
                )
            )
            or 0
        )
        total_xp = (
            db.session.scalar(
                select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                    XPTransaction.user_id == user.id
                )
            )
            or 0
        )
        avg_mastery = (
            db.session.scalar(
                select(func.coalesce(func.avg(MasteryRecord.mastery_score), 0.0)).where(
                    MasteryRecord.user_id == user.id
                )
            )
            or 0.0
        )
        students_report.append(
            {
                "user_id": str(user.id),
                "full_name": user.full_name,
                "email": user.email,
                "completed_lessons": int(completed),
                "attempts": int(att_total),
                "accuracy_pct": round((att_ok / att_total) * 100.0, 1) if att_total else 0.0,
                "total_xp": int(total_xp),
                "avg_mastery_pct": round(float(avg_mastery) * 100.0, 1),
            }
        )

    return jsonify(
        {
            "class": {
                "id": str(classroom.id),
                "organization_id": str(classroom.organization_id),
                "name": classroom.name,
                "code": classroom.code,
                "term": classroom.term,
            },
            "students": students_report,
        }
    ), 200
