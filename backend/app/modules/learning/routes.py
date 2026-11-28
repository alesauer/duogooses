from __future__ import annotations

from typing import Any

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.errors import AppError
from app.core.security import get_current_access, parse_uuid, require_auth
from app.core.time import isoformat_utc
from app.extensions import db
from app.modules.content.models import LearningPath, Lesson, Module, Subject, Unit
from app.modules.content.service import subject_visibility_filter
from app.modules.learning.models import Attempt, LessonSession, ProgressRecord
from app.modules.learning.service import (
    complete_lesson_session,
    start_or_resume_session,
    submit_activity_attempt,
)

learning_blp = Blueprint(
    "learning",
    __name__,
    url_prefix="/api/v1",
    description="Learning Engine: lesson sessions, authoritative grading attempts and progress",
)


class StartSessionRequest(BaseModel):
    lesson_id: str
    force_new: bool = False


class SubmitAttemptRequest(BaseModel):
    activity_version_id: str
    lesson_session_id: str | None = None
    submitted_answer: dict[str, Any]
    client_event_id: str | None = Field(default=None, max_length=128)
    response_time_ms: int = Field(default=0, ge=0, le=3_600_000)


@learning_blp.route("/lesson-sessions", methods=["POST"])
@require_auth
def route_start_session():
    ctx = get_current_access()
    payload = StartSessionRequest.model_validate(request.get_json(silent=True) or {})
    result = start_or_resume_session(
        ctx=ctx,
        lesson_id=parse_uuid(payload.lesson_id, "lesson_id"),
        force_new=payload.force_new,
    )
    return jsonify(result), 200 if result["resumed"] else 201


@learning_blp.route("/lesson-sessions/<session_id>", methods=["GET"])
@require_auth
def route_get_session(session_id: str):
    ctx = get_current_access()
    sid = parse_uuid(session_id, "session_id")
    session = db.session.scalar(
        select(LessonSession).where(
            LessonSession.id == sid,
            LessonSession.user_id == ctx.user_id,
        )
    )
    if session is None:
        raise AppError("NOT_FOUND", "Sessão de lição não encontrada.", 404)
    return jsonify(
        {
            "id": str(session.id),
            "lesson_id": str(session.lesson_id),
            "lesson_version_id": str(session.lesson_version_id),
            "status": session.status,
            "current_activity_index": session.current_activity_index,
            "correct_count": session.correct_count,
            "total_activities": session.total_activities,
            "score_pct": session.score_pct,
            "started_at": isoformat_utc(session.started_at),
            "completed_at": isoformat_utc(session.completed_at),
        }
    ), 200


@learning_blp.route("/lesson-sessions/<session_id>/complete", methods=["POST"])
@require_auth
def route_complete_session(session_id: str):
    ctx = get_current_access()
    result = complete_lesson_session(
        ctx=ctx,
        session_id=parse_uuid(session_id, "session_id"),
    )
    return jsonify(result), 200


@learning_blp.route("/attempts", methods=["POST"])
@require_auth
def route_submit_attempt():
    ctx = get_current_access()
    # Explicitly ignore any untrusted client fields like xp, is_correct, score!
    payload = SubmitAttemptRequest.model_validate(request.get_json(silent=True) or {})
    result = submit_activity_attempt(
        ctx=ctx,
        activity_version_id=parse_uuid(payload.activity_version_id, "activity_version_id"),
        submitted_answer=payload.submitted_answer,
        lesson_session_id=(
            parse_uuid(payload.lesson_session_id, "lesson_session_id")
            if payload.lesson_session_id
            else None
        ),
        client_event_id=payload.client_event_id,
        response_time_ms=payload.response_time_ms,
    )
    return jsonify(result), 200


@learning_blp.route("/attempts/<attempt_id>", methods=["GET"])
@require_auth
def route_get_attempt(attempt_id: str):
    ctx = get_current_access()
    aid = parse_uuid(attempt_id, "attempt_id")
    att = db.session.scalar(
        select(Attempt).where(Attempt.id == aid, Attempt.user_id == ctx.user_id)
    )
    if att is None:
        raise AppError("NOT_FOUND", "Tentativa não encontrada.", 404)
    return jsonify(
        {
            "id": str(att.id),
            "activity_id": str(att.activity_id),
            "activity_version_id": str(att.activity_version_id),
            "lesson_session_id": str(att.lesson_session_id) if att.lesson_session_id else None,
            "is_correct": att.is_correct,
            "score": att.score,
            "xp_awarded": att.xp_awarded,
            "feedback_message": att.feedback_message,
            "created_at": isoformat_utc(att.created_at),
        }
    ), 200


@learning_blp.route("/progress/me", methods=["GET"])
@require_auth
def route_my_progress():
    ctx = get_current_access()
    vis = subject_visibility_filter(ctx)

    progress_rows = db.session.scalars(
        select(ProgressRecord).where(ProgressRecord.user_id == ctx.user_id)
    ).all()
    prog_by_lesson = {p.lesson_id: p for p in progress_rows}

    published_lessons = db.session.execute(
        select(Lesson, Module, LearningPath, Unit, Subject)
        .join(Module, Module.id == Lesson.module_id)
        .join(LearningPath, LearningPath.id == Module.learning_path_id)
        .join(Unit, Unit.id == LearningPath.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .where(Subject.status == "published", Lesson.status == "published", vis)
        .order_by(
            Subject.title.asc(),
            Unit.position.asc(),
            LearningPath.position.asc(),
            Module.position.asc(),
            Lesson.position.asc(),
        )
    ).all()

    subjects_summary: dict[str, dict[str, Any]] = {}
    lesson_progress_map: dict[str, dict[str, Any]] = {}
    next_recommended: dict[str, Any] | None = None

    for lesson, mod, lp, _unit, subj in published_lessons:
        sid = str(subj.id)
        if sid not in subjects_summary:
            subjects_summary[sid] = {
                "subject_id": sid,
                "title": subj.title,
                "code": subj.code,
                "accent_color": subj.accent_color,
                "total_lessons": 0,
                "completed_lessons": 0,
                "progress_pct": 0.0,
            }
        subjects_summary[sid]["total_lessons"] += 1

        pr = prog_by_lesson.get(lesson.id)
        status = pr.status if pr else "not_started"
        if status == "completed":
            subjects_summary[sid]["completed_lessons"] += 1
        elif next_recommended is None:
            next_recommended = {
                "lesson_id": str(lesson.id),
                "lesson_title": lesson.title,
                "module_title": mod.title,
                "learning_path_id": str(lp.id),
                "learning_path_title": lp.title,
                "subject_id": sid,
                "subject_title": subj.title,
                "estimated_minutes": lesson.estimated_minutes,
            }

        lesson_progress_map[str(lesson.id)] = {
            "status": status,
            "best_score_pct": pr.best_score_pct if pr else 0.0,
            "completions_count": pr.completions_count if pr else 0,
            "completed_at": isoformat_utc(pr.completed_at) if pr else None,
        }

    for summary in subjects_summary.values():
        tot = summary["total_lessons"]
        summary["progress_pct"] = (
            round((summary["completed_lessons"] / tot) * 100.0, 1) if tot else 0.0
        )

    return jsonify(
        {
            "total_completed_lessons": sum(1 for p in progress_rows if p.status == "completed"),
            "next_recommended_lesson": next_recommended,
            "subjects": list(subjects_summary.values()),
            "lessons": lesson_progress_map,
        }
    ), 200
