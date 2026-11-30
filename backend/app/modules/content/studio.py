"""Studio-specific authoring endpoints (catalog, move, deep duplicate, teachers, degree programs).

Complements the base Content Builder routes while preserving their contracts.
"""

from __future__ import annotations

import uuid
from typing import Any, Literal

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import (
    ROLE_ORG_ADMIN,
    ROLE_PLATFORM_ADMIN,
    ROLE_TEACHER,
    UserAccessContext,
    get_current_access,
    parse_uuid,
    record_audit_log,
    require_roles,
)
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.auth.models import OrganizationMembership, Role, User, UserRole
from app.modules.content.models import (
    Activity,
    Competency,
    DegreeProgram,
    DegreeProgramTeacher,
    LearningPath,
    LearningPathItem,
    Lesson,
    LessonCompetency,
    LessonPrerequisite,
    LessonVersion,
    Module,
    Subject,
    SubjectTeacher,
    Unit,
)
from app.modules.content.service import (
    build_subject_tree,
    ensure_author_for_org,
    export_subject_bundle,
    has_unpublished_changes,
    import_subject_bundle,
    publish_lesson_snapshot,
    purge_lessons_runtime_refs,
    resolve_lesson_subject,
    resolve_subject_org_id,
    serialize_activity_author,
    serialize_lesson_author,
    subject_visibility_filter,
    tenant_degree_filter,
    validate_lesson_for_publish,
)

studio_blp = Blueprint(
    "studio",
    __name__,
    url_prefix="/api/v1/builder",
    description="Content Studio: catalog, move, deep duplicate, teachers and course management",
)

AUTHOR_ROLE_SLUGS = (ROLE_PLATFORM_ADMIN, ROLE_ORG_ADMIN, ROLE_TEACHER)


# ---------------------------------------------------------------------------
# Helpers reused by the base routes
# ---------------------------------------------------------------------------


def touch_lesson_content(lesson: Lesson) -> None:
    """Marks the lesson draft as changed; approval is invalidated by new edits."""
    lesson.content_changed_at = utcnow()
    if lesson.status == "approved":
        lesson.status = "draft"
        lesson.review_note = ""


def lesson_subject_id(lesson: Lesson) -> uuid.UUID:
    mod = db.session.get(Module, lesson.module_id)
    if mod is None:
        raise AppError("NOT_FOUND", "Módulo da lição não encontrado.", 404)
    return mod.subject_id


def _lessons_of_subject(subject_id: uuid.UUID, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not ids:
        return set()
    rows = db.session.scalars(
        select(Lesson.id)
        .join(Module, Module.id == Lesson.module_id)
        .where(Module.subject_id == subject_id, Lesson.id.in_(ids))
    ).all()
    return set(rows)


def _creates_cycle(lesson_id: uuid.UUID, prerequisite_ids: set[uuid.UUID]) -> bool:
    seen: set[uuid.UUID] = set()
    stack = list(prerequisite_ids)
    while stack:
        current = stack.pop()
        if current == lesson_id:
            return True
        if current in seen:
            continue
        seen.add(current)
        stack.extend(
            db.session.scalars(
                select(LessonPrerequisite.prerequisite_id).where(
                    LessonPrerequisite.lesson_id == current
                )
            ).all()
        )
    return False


def apply_lesson_relations(
    lesson: Lesson,
    *,
    prerequisite_ids: list[str] | None,
    competency_ids: list[str] | None,
) -> None:
    subject_id = lesson_subject_id(lesson)

    if prerequisite_ids is not None:
        wanted = {parse_uuid(i, "prerequisite_ids[]") for i in prerequisite_ids}
        if lesson.id in wanted:
            raise AppError(
                "INVALID_PREREQUISITE", "Uma lição não pode ser pré-requisito de si mesma.", 422
            )
        valid = _lessons_of_subject(subject_id, list(wanted))
        if valid != wanted:
            raise AppError(
                "INVALID_PREREQUISITE",
                "Os pré-requisitos devem ser lições da mesma disciplina.",
                422,
            )
        if _creates_cycle(lesson.id, wanted):
            raise AppError(
                "PREREQUISITE_CYCLE",
                "Esta combinação criaria uma dependência circular entre lições.",
                422,
            )
        lesson.prerequisite_links = [
            LessonPrerequisite(lesson_id=lesson.id, prerequisite_id=pid) for pid in sorted(wanted)
        ]

    if competency_ids is not None:
        wanted_c = {parse_uuid(i, "competency_ids[]") for i in competency_ids}
        if wanted_c:
            found = set(
                db.session.scalars(
                    select(Competency.id).where(
                        Competency.subject_id == subject_id, Competency.id.in_(wanted_c)
                    )
                ).all()
            )
            if found != wanted_c:
                raise AppError(
                    "INVALID_COMPETENCY",
                    "As competências devem pertencer à disciplina da lição.",
                    422,
                )
        lesson.competency_links = [
            LessonCompetency(lesson_id=lesson.id, competency_id=cid) for cid in sorted(wanted_c)
        ]


# ---------------------------------------------------------------------------
# Catalog
# ---------------------------------------------------------------------------


def _serialize_degree(dp: DegreeProgram) -> dict[str, Any]:
    return {
        "id": str(dp.id),
        "organization_id": str(dp.organization_id) if dp.organization_id else None,
        "title": dp.title,
        "code": dp.code,
        "description": dp.description,
        "image_url": dp.image_url,
        "status": dp.status,
        "created_at": isoformat_utc(dp.created_at),
        "updated_at": isoformat_utc(dp.updated_at),
    }


@studio_blp.route("/catalog", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_catalog():
    """Courses + subjects with aggregate counters and responsible teachers."""
    ctx = get_current_access()
    degrees = db.session.scalars(
        select(DegreeProgram)
        .where(tenant_degree_filter(ctx))
        .order_by(DegreeProgram.updated_at.desc(), DegreeProgram.title.asc())
    ).all()
    subjects = db.session.scalars(
        select(Subject).where(subject_visibility_filter(ctx)).order_by(Subject.updated_at.desc())
    ).all()

    subject_ids = [s.id for s in subjects]
    degree_ids = [d.id for d in degrees]
    unit_rows: dict[uuid.UUID, int] = {}
    module_rows: dict[uuid.UUID, int] = {}
    lesson_rows: dict[uuid.UUID, tuple[int, int]] = {}
    activity_rows: dict[uuid.UUID, int] = {}
    trail_rows: dict[uuid.UUID, int] = {}
    student_rows: dict[uuid.UUID, int] = {}
    subject_teachers_map: dict[uuid.UUID, list[dict[str, Any]]] = {}
    degree_teachers_map: dict[uuid.UUID, list[dict[str, Any]]] = {}
    degree_direct_trails: dict[uuid.UUID, int] = {}

    if subject_ids:
        for sid, total in db.session.execute(
            select(Unit.subject_id, func.count(Unit.id))
            .where(Unit.subject_id.in_(subject_ids))
            .group_by(Unit.subject_id)
        ).all():
            unit_rows[sid] = int(total)

        for sid, total in db.session.execute(
            select(Module.subject_id, func.count(Module.id))
            .where(Module.subject_id.in_(subject_ids))
            .group_by(Module.subject_id)
        ).all():
            module_rows[sid] = int(total)

        for sid, total, published in db.session.execute(
            select(
                Module.subject_id,
                func.count(Lesson.id),
                func.count(Lesson.id).filter(Lesson.status == "published"),
            )
            .join(Lesson, Lesson.module_id == Module.id)
            .where(Module.subject_id.in_(subject_ids))
            .group_by(Module.subject_id)
        ).all():
            lesson_rows[sid] = (int(total), int(published))

        for sid, total in db.session.execute(
            select(Module.subject_id, func.count(Activity.id))
            .join(Lesson, Lesson.module_id == Module.id)
            .join(Activity, Activity.lesson_id == Lesson.id)
            .where(Module.subject_id.in_(subject_ids))
            .group_by(Module.subject_id)
        ).all():
            activity_rows[sid] = int(total)

        for sid, total in db.session.execute(
            select(LearningPath.subject_id, func.count(LearningPath.id))
            .where(LearningPath.subject_id.in_(subject_ids))
            .group_by(LearningPath.subject_id)
        ).all():
            if sid is not None:
                trail_rows[sid] = int(total)

        from app.modules.learning.models import ProgressRecord

        for sid, total in db.session.execute(
            select(Module.subject_id, func.count(func.distinct(ProgressRecord.user_id)))
            .join(Lesson, Lesson.module_id == Module.id)
            .join(ProgressRecord, ProgressRecord.lesson_id == Lesson.id)
            .where(Module.subject_id.in_(subject_ids))
            .group_by(Module.subject_id)
        ).all():
            student_rows[sid] = int(total)

        for sid, u in db.session.execute(
            select(SubjectTeacher.subject_id, User)
            .join(User, User.id == SubjectTeacher.user_id)
            .where(SubjectTeacher.subject_id.in_(subject_ids))
            .order_by(User.full_name.asc())
        ).all():
            subject_teachers_map.setdefault(sid, []).append(_serialize_teacher(u))

    if degree_ids:
        for did, u in db.session.execute(
            select(DegreeProgramTeacher.degree_program_id, User)
            .join(User, User.id == DegreeProgramTeacher.user_id)
            .where(DegreeProgramTeacher.degree_program_id.in_(degree_ids))
            .order_by(User.full_name.asc())
        ).all():
            degree_teachers_map.setdefault(did, []).append(_serialize_teacher(u))

        for did, total in db.session.execute(
            select(LearningPath.degree_program_id, func.count(LearningPath.id))
            .where(
                LearningPath.degree_program_id.in_(degree_ids),
                LearningPath.subject_id.is_(None),
            )
            .group_by(LearningPath.degree_program_id)
        ).all():
            if did is not None:
                degree_direct_trails[did] = int(total)

    # Roll up course-level counters from subjects (mutually exclusive status buckets)
    degree_agg: dict[uuid.UUID, dict[str, int]] = {
        d.id: {
            "subject_count": 0,
            "published_subject_count": 0,
            "draft_subject_count": 0,
            "archived_subject_count": 0,
            "module_count": 0,
            "lesson_count": 0,
            "published_lesson_count": 0,
            "trail_count": degree_direct_trails.get(d.id, 0),
            "student_count": 0,
        }
        for d in degrees
    }
    for s in subjects:
        if s.degree_program_id and s.degree_program_id in degree_agg:
            agg = degree_agg[s.degree_program_id]
            agg["subject_count"] += 1
            if s.status == "published":
                agg["published_subject_count"] += 1
            elif s.status == "archived":
                agg["archived_subject_count"] += 1
            else:
                agg["draft_subject_count"] += 1
            if s.status != "archived":
                agg["module_count"] += module_rows.get(s.id, 0)
                agg["lesson_count"] += lesson_rows.get(s.id, (0, 0))[0]
                agg["published_lesson_count"] += lesson_rows.get(s.id, (0, 0))[1]
                agg["trail_count"] += trail_rows.get(s.id, 0)
                agg["student_count"] += student_rows.get(s.id, 0)

    from app.modules.content.service import serialize_subject_summary

    return jsonify(
        {
            "degree_programs": [
                {
                    **_serialize_degree(d),
                    **degree_agg[d.id],
                    "teachers": degree_teachers_map.get(d.id, []),
                }
                for d in degrees
            ],
            "subjects": [
                {
                    **serialize_subject_summary(s),
                    "unit_count": unit_rows.get(s.id, 0),
                    "module_count": module_rows.get(s.id, 0),
                    "lesson_count": lesson_rows.get(s.id, (0, 0))[0],
                    "published_lesson_count": lesson_rows.get(s.id, (0, 0))[1],
                    "activity_count": activity_rows.get(s.id, 0),
                    "trail_count": trail_rows.get(s.id, 0),
                    "student_count": student_rows.get(s.id, 0),
                    "teachers": subject_teachers_map.get(s.id, []),
                }
                for s in subjects
            ],
        }
    ), 200


class DegreeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    organization_id: str | None = None
    status: Literal["draft", "published", "archived"] | None = None


@studio_blp.route("/degree-programs/<degree_id>", methods=["PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def update_degree_program(degree_id: str):
    ctx = get_current_access()
    dp = db.session.get(DegreeProgram, parse_uuid(degree_id, "degree_id"))
    if dp is None:
        raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
    ensure_author_for_org(ctx, dp.organization_id)

    if request.method == "DELETE":
        if not ctx.can_publish_in_org(dp.organization_id):
            raise AppError("FORBIDDEN", "Apenas administradores podem excluir cursos.", 403)
        force = request.args.get("force", "").lower() in {"1", "true", "yes"}
        linked_subjects = db.session.scalars(
            select(Subject).where(Subject.degree_program_id == dp.id)
        ).all()
        linked_count = len(linked_subjects)
        if linked_count > 0 and not force:
            raise AppError(
                "COURSE_HAS_SUBJECTS",
                f"Este curso possui {linked_count} disciplina(s) vinculada(s). "
                "Remova ou mova as disciplinas antes de excluir, arquive o curso "
                "ou confirme a exclusão definitiva em cascata.",
                409,
            )
        if linked_subjects:
            subj_ids = [s.id for s in linked_subjects]
            lesson_ids = list(
                db.session.scalars(
                    select(Lesson.id)
                    .join(Module, Module.id == Lesson.module_id)
                    .where(Module.subject_id.in_(subj_ids))
                ).all()
            )
            purge_lessons_runtime_refs(lesson_ids)
            for s in linked_subjects:
                db.session.delete(s)
            db.session.flush()
        course_trails = db.session.scalars(
            select(LearningPath).where(LearningPath.degree_program_id == dp.id)
        ).all()
        for tr in course_trails:
            db.session.delete(tr)
        db.session.flush()
        record_audit_log(
            "builder.degree_program_deleted",
            "degree_program",
            dp.id,
            organization_id=dp.organization_id,
            metadata={"force": force, "deleted_subject_count": linked_count},
        )
        db.session.delete(dp)
        db.session.commit()
        return jsonify({"message": "Curso removido."}), 200

    payload = DegreeUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        dp.title = payload.title.strip()
    if payload.code is not None:
        dp.code = payload.code.strip().upper()
    if payload.description is not None:
        dp.description = payload.description.strip()
    if payload.image_url is not None:
        dp.image_url = payload.image_url.strip()
    if "organization_id" in payload.model_fields_set:
        new_org = (
            parse_uuid(payload.organization_id, "organization_id")
            if payload.organization_id
            else None
        )
        ensure_author_for_org(ctx, new_org)
        dp.organization_id = new_org
    if payload.status is not None:
        if payload.status != dp.status and not ctx.can_publish_in_org(dp.organization_id):
            raise AppError("FORBIDDEN", "Apenas administradores alteram o status do curso.", 403)
        dp.status = payload.status
    record_audit_log(
        "builder.degree_program_updated",
        "degree_program",
        dp.id,
        organization_id=dp.organization_id,
    )
    db.session.commit()
    return jsonify(_serialize_degree(dp)), 200


@studio_blp.route("/degree-programs/<degree_id>/teachers", methods=["GET", "PUT"])
@require_roles("platform_admin", "org_admin", "teacher")
def degree_program_teachers(degree_id: str):
    ctx = get_current_access()
    dp = db.session.get(DegreeProgram, parse_uuid(degree_id, "degree_id"))
    if dp is None:
        raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
    ensure_author_for_org(ctx, dp.organization_id)

    if request.method == "PUT":
        if not ctx.can_publish_in_org(dp.organization_id):
            raise AppError(
                "FORBIDDEN", "Apenas administradores definem os professores do curso.", 403
            )
        payload = TeachersPayload.model_validate(request.get_json(silent=True) or {})
        wanted = {parse_uuid(i, "user_ids[]") for i in payload.user_ids}
        allowed = {u.id for u in _teacher_candidates(ctx, dp.organization_id)}
        if not wanted.issubset(allowed):
            raise AppError(
                "INVALID_TEACHER",
                "Os professores devem pertencer ao escopo organizacional do curso.",
                422,
            )
        existing = db.session.scalars(
            select(DegreeProgramTeacher).where(DegreeProgramTeacher.degree_program_id == dp.id)
        ).all()
        for row in existing:
            db.session.delete(row)
        db.session.flush()
        for uid in sorted(wanted):
            db.session.add(DegreeProgramTeacher(degree_program_id=dp.id, user_id=uid))
        record_audit_log(
            "builder.degree_teachers_updated",
            "degree_program",
            dp.id,
            organization_id=dp.organization_id,
            metadata={"count": len(wanted)},
        )
        db.session.commit()

    users = db.session.scalars(
        select(User)
        .join(DegreeProgramTeacher, DegreeProgramTeacher.user_id == User.id)
        .where(DegreeProgramTeacher.degree_program_id == dp.id)
        .order_by(User.full_name.asc())
    ).all()
    return jsonify({"items": [_serialize_teacher(u) for u in users]}), 200


@studio_blp.route("/degree-programs/<degree_id>/content-options", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def degree_program_content_options(degree_id: str):
    """Returns subjects -> modules -> lessons of a course for multi-discipline trail composition."""
    ctx = get_current_access()
    dp = db.session.get(DegreeProgram, parse_uuid(degree_id, "degree_id"))
    if dp is None:
        raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
    ensure_author_for_org(ctx, dp.organization_id)

    subjs = db.session.scalars(
        select(Subject)
        .options(
            selectinload(Subject.units).selectinload(Unit.modules).selectinload(Module.lessons),
            selectinload(Subject.modules).selectinload(Module.lessons),
        )
        .where(Subject.degree_program_id == dp.id, Subject.status != "archived")
        .order_by(Subject.title.asc())
    ).all()

    items_out = []
    for subj in subjs:
        unit_title_map = {u.id: u.title for u in subj.units}
        mods_out = []
        for mod in sorted(subj.modules, key=lambda m: (m.unit_id is None, m.position)):
            mods_out.append(
                {
                    "id": str(mod.id),
                    "title": mod.title,
                    "unit_title": unit_title_map.get(mod.unit_id) if mod.unit_id else None,
                    "lessons": [
                        {
                            "id": str(ls.id),
                            "title": ls.title,
                            "status": ls.status,
                            "estimated_minutes": ls.estimated_minutes,
                        }
                        for ls in sorted(mod.lessons, key=lambda x: x.position)
                    ],
                }
            )
        items_out.append(
            {
                "subject_id": str(subj.id),
                "subject_title": subj.title,
                "subject_code": subj.code,
                "modules": mods_out,
            }
        )
    return jsonify({"degree_program_id": str(dp.id), "subjects": items_out}), 200


@studio_blp.route("/subjects/<subject_id>/restore", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def restore_subject(subject_id: str):
    ctx = get_current_access()
    subject, org_id = resolve_subject_org_id(parse_uuid(subject_id, "subject_id"))
    if not ctx.can_publish_in_org(org_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para restaurar disciplina.", 403)
    subject.status = "draft"
    record_audit_log("builder.subject_restored", "subject", subject.id, organization_id=org_id)
    db.session.commit()
    from app.modules.content.service import serialize_subject_summary

    return jsonify(serialize_subject_summary(subject)), 200


# ---------------------------------------------------------------------------
# Subject teachers
# ---------------------------------------------------------------------------


def _teacher_candidates(ctx: UserAccessContext, org_id: uuid.UUID | None) -> list[User]:
    if org_id is not None:
        rows = db.session.scalars(
            select(User)
            .join(OrganizationMembership, OrganizationMembership.user_id == User.id)
            .where(
                OrganizationMembership.organization_id == org_id,
                OrganizationMembership.status == "active",
                OrganizationMembership.role.in_([ROLE_TEACHER, ROLE_ORG_ADMIN]),
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        ).all()
        return list(rows)
    if ctx.is_platform_admin:
        return list(
            db.session.scalars(
                select(User)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(
                    Role.slug.in_(AUTHOR_ROLE_SLUGS),
                    User.is_active.is_(True),
                    User.deleted_at.is_(None),
                )
                .distinct()
            ).all()
        )
    return [ctx.user]


def _serialize_teacher(u: User) -> dict[str, Any]:
    return {"id": str(u.id), "full_name": u.full_name, "email": u.email}


@studio_blp.route("/teachers", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def list_teacher_candidates():
    ctx = get_current_access()
    org_raw = request.args.get("organization_id")
    org_id = parse_uuid(org_raw, "organization_id") if org_raw else None
    ensure_author_for_org(ctx, org_id)
    users = sorted(_teacher_candidates(ctx, org_id), key=lambda u: u.full_name.lower())
    return jsonify({"items": [_serialize_teacher(u) for u in users]}), 200


class TeachersPayload(BaseModel):
    user_ids: list[str] = Field(default_factory=list, max_length=50)


@studio_blp.route("/subjects/<subject_id>/teachers", methods=["GET", "PUT"])
@require_roles("platform_admin", "org_admin", "teacher")
def subject_teachers(subject_id: str):
    ctx = get_current_access()
    subject, org_id = resolve_subject_org_id(parse_uuid(subject_id, "subject_id"))
    ensure_author_for_org(ctx, org_id)

    if request.method == "PUT":
        if not ctx.can_publish_in_org(org_id):
            raise AppError(
                "FORBIDDEN", "Apenas administradores definem os professores responsáveis.", 403
            )
        payload = TeachersPayload.model_validate(request.get_json(silent=True) or {})
        wanted = {parse_uuid(i, "user_ids[]") for i in payload.user_ids}
        allowed = {u.id for u in _teacher_candidates(ctx, org_id)}
        if not wanted.issubset(allowed):
            raise AppError(
                "INVALID_TEACHER",
                "Os responsáveis devem ser professores ou administradores do escopo da disciplina.",
                422,
            )
        existing = db.session.scalars(
            select(SubjectTeacher).where(SubjectTeacher.subject_id == subject.id)
        ).all()
        for row in existing:
            db.session.delete(row)
        db.session.flush()
        for uid in sorted(wanted):
            db.session.add(SubjectTeacher(subject_id=subject.id, user_id=uid))
        record_audit_log(
            "builder.subject_teachers_updated",
            "subject",
            subject.id,
            organization_id=org_id,
            metadata={"count": len(wanted)},
        )
        db.session.commit()

    users = db.session.scalars(
        select(User)
        .join(SubjectTeacher, SubjectTeacher.user_id == User.id)
        .where(SubjectTeacher.subject_id == subject.id)
        .order_by(User.full_name.asc())
    ).all()
    return jsonify({"items": [_serialize_teacher(u) for u in users]}), 200


# ---------------------------------------------------------------------------
# Move between parents (same subject)
# ---------------------------------------------------------------------------


class MovePayload(BaseModel):
    entity_type: Literal["learning_path", "module", "lesson"]
    id: str
    new_parent_id: str | None = None
    target_type: Literal["subject", "unit", "learning_path", "module"] | None = None


def _resequence(model, *filters) -> None:
    siblings = db.session.scalars(
        select(model).where(*filters).order_by(model.position.asc())
    ).all()
    for idx, item in enumerate(siblings):
        item.position = idx


@studio_blp.route("/move", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def move_entity():
    ctx = get_current_access()
    payload = MovePayload.model_validate(request.get_json(silent=True) or {})
    entity_id = parse_uuid(payload.id, "id")
    new_parent_id = (
        parse_uuid(payload.new_parent_id, "new_parent_id") if payload.new_parent_id else None
    )

    if payload.entity_type == "learning_path":
        if new_parent_id is None:
            raise AppError("VALIDATION_ERROR", "new_parent_id é obrigatório.", 422)
        item = db.session.get(LearningPath, entity_id)
        parent = db.session.get(Unit, new_parent_id)
        if item is None or parent is None:
            raise AppError("NOT_FOUND", "Trilha ou unidade de destino não encontrada.", 404)
        if parent.subject_id != item.subject_id:
            raise AppError("INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422)
        subject_id = item.subject_id
        _, org_id = resolve_subject_org_id(subject_id)
        ensure_author_for_org(ctx, org_id)
        if item.unit_id == parent.id:
            raise AppError("INVALID_MOVE", "O elemento já está neste destino.", 422)
        old_unit_id = item.unit_id
        item.unit_id = parent.id
        db.session.flush()
        new_pos = (
            db.session.scalar(
                select(func.coalesce(func.max(LearningPath.position), -1)).where(
                    LearningPath.unit_id == parent.id, LearningPath.id != item.id
                )
            )
            + 1
        )
        item.position = new_pos
        db.session.flush()
        if old_unit_id is not None:
            _resequence(LearningPath, LearningPath.unit_id == old_unit_id)
        dest_id_str = str(parent.id)
    elif payload.entity_type == "module":
        item = db.session.get(Module, entity_id)
        if item is None:
            raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
        subject_id = item.subject_id
        _, org_id = resolve_subject_org_id(subject_id)
        ensure_author_for_org(ctx, org_id)

        old_unit_id = item.unit_id
        old_lp_id = item.learning_path_id

        # Resolve target: subject root (unit_id=None), unit, or legacy learning_path
        target_unit = db.session.get(Unit, new_parent_id) if new_parent_id else None
        target_lp = (
            db.session.get(LearningPath, new_parent_id)
            if (new_parent_id and target_unit is None)
            else None
        )
        moving_to_root = payload.target_type == "subject" or (
            new_parent_id is None or new_parent_id == subject_id
        )

        if moving_to_root:
            if old_unit_id is None:
                raise AppError("INVALID_MOVE", "O módulo já está na raiz da disciplina.", 422)
            item.unit_id = None
            db.session.flush()
            new_pos = (
                db.session.scalar(
                    select(func.coalesce(func.max(Module.position), -1)).where(
                        Module.subject_id == subject_id,
                        Module.unit_id.is_(None),
                        Module.id != item.id,
                    )
                )
                + 1
            )
            item.position = new_pos
            db.session.flush()
            _resequence(Module, Module.unit_id == old_unit_id)
            dest_id_str = str(subject_id)
        elif target_unit is not None:
            if target_unit.subject_id != subject_id:
                raise AppError(
                    "INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422
                )
            if old_unit_id == target_unit.id:
                raise AppError("INVALID_MOVE", "O módulo já está nesta unidade.", 422)
            item.unit_id = target_unit.id
            db.session.flush()
            new_pos = (
                db.session.scalar(
                    select(func.coalesce(func.max(Module.position), -1)).where(
                        Module.unit_id == target_unit.id, Module.id != item.id
                    )
                )
                + 1
            )
            item.position = new_pos
            db.session.flush()
            if old_unit_id is not None:
                _resequence(Module, Module.unit_id == old_unit_id)
            else:
                _resequence(Module, Module.subject_id == subject_id, Module.unit_id.is_(None))
            dest_id_str = str(target_unit.id)
        elif target_lp is not None:
            if target_lp.subject_id != subject_id:
                raise AppError(
                    "INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422
                )
            if old_lp_id == target_lp.id:
                raise AppError("INVALID_MOVE", "O módulo já está nesta trilha.", 422)
            item.learning_path_id = target_lp.id
            item.unit_id = target_lp.unit_id
            db.session.flush()
            new_pos = (
                db.session.scalar(
                    select(func.coalesce(func.max(Module.position), -1)).where(
                        Module.learning_path_id == target_lp.id, Module.id != item.id
                    )
                )
                + 1
            )
            item.position = new_pos
            db.session.flush()
            if old_lp_id is not None:
                _resequence(Module, Module.learning_path_id == old_lp_id)
            dest_id_str = str(target_lp.id)
        else:
            raise AppError("NOT_FOUND", "Destino do módulo não encontrado.", 404)
    else:
        if new_parent_id is None:
            raise AppError("VALIDATION_ERROR", "new_parent_id é obrigatório.", 422)
        item = db.session.get(Lesson, entity_id)
        parent = db.session.get(Module, new_parent_id)
        if item is None or parent is None:
            raise AppError("NOT_FOUND", "Lição ou módulo de destino não encontrado.", 404)
        subject_id = parent.subject_id
        if subject_id != lesson_subject_id(item):
            raise AppError("INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422)
        _, org_id = resolve_subject_org_id(subject_id)
        ensure_author_for_org(ctx, org_id)
        if item.module_id == parent.id:
            raise AppError("INVALID_MOVE", "O elemento já está neste destino.", 422)
        old_module_id = item.module_id
        item.module_id = parent.id
        db.session.flush()
        new_pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Lesson.position), -1)).where(
                    Lesson.module_id == parent.id, Lesson.id != item.id
                )
            )
            + 1
        )
        item.position = new_pos
        db.session.flush()
        _resequence(Lesson, Lesson.module_id == old_module_id)
        dest_id_str = str(parent.id)

    record_audit_log(
        "builder.moved",
        payload.entity_type,
        item.id,
        organization_id=org_id,
        metadata={"to": dest_id_str},
    )
    db.session.commit()
    return jsonify({"id": str(item.id), "new_parent_id": dest_id_str, "position": new_pos}), 200


# ---------------------------------------------------------------------------
# Deep duplicate
# ---------------------------------------------------------------------------


def _copy_title(title: str, limit: int) -> str:
    suffix = " (Cópia)"
    return f"{title[: limit - len(suffix)]}{suffix}"


def _clone_activity(act: Activity, lesson_id: uuid.UUID, position: int, ctx: UserAccessContext):
    clone = Activity(
        lesson_id=lesson_id,
        competency_id=act.competency_id,
        activity_type=act.activity_type,
        difficulty=act.difficulty,
        bloom_level=act.bloom_level,
        prompt=act.prompt,
        instruction=act.instruction,
        content_payload=dict(act.content_payload),
        answer_key=dict(act.answer_key),
        explanation=act.explanation,
        position=position,
        xp_reward=act.xp_reward,
        ai_generated=act.ai_generated,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    return clone


def _clone_lesson(
    lesson: Lesson,
    module_id: uuid.UUID,
    position: int,
    ctx: UserAccessContext,
    *,
    title: str,
    include_content: bool = True,
) -> Lesson:
    clone = Lesson(
        module_id=module_id,
        title=title,
        summary=lesson.summary if include_content else "",
        objective=lesson.objective if include_content else "",
        content_html=lesson.content_html if include_content else "",
        estimated_minutes=lesson.estimated_minutes,
        difficulty=lesson.difficulty,
        xp_reward=lesson.xp_reward if include_content else None,
        availability=lesson.availability,
        available_from=lesson.available_from,
        learning_objectives=list(lesson.learning_objectives or []) if include_content else [],
        position=position,
        status="draft",
        ai_generated=lesson.ai_generated if include_content else False,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    if include_content:
        for cid in lesson.competency_ids:
            db.session.add(LessonCompetency(lesson_id=clone.id, competency_id=cid))
        for idx, act in enumerate(sorted(lesson.activities, key=lambda a: a.position)):
            _clone_activity(act, clone.id, idx, ctx)
    return clone


def _clone_module(
    mod: Module,
    *,
    subject_id: uuid.UUID,
    unit_id: uuid.UUID | None,
    path_id: uuid.UUID | None,
    position: int,
    ctx,
    title: str,
    include_content: bool = True,
) -> Module:
    clone = Module(
        subject_id=subject_id,
        unit_id=unit_id,
        learning_path_id=path_id,
        title=title,
        description=mod.description if include_content else "",
        emoji=mod.emoji if include_content else "",
        illustration_key=mod.illustration_key if include_content else "",
        image_url=mod.image_url if include_content else "",
        position=position,
        status="draft",
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for idx, ls in enumerate(sorted(mod.lessons, key=lambda x: x.position)):
        _clone_lesson(ls, clone.id, idx, ctx, title=ls.title, include_content=include_content)
    return clone


def _clone_path(path: LearningPath, position: int, ctx, *, title: str) -> LearningPath:
    """Duplicates an independent trail and its item references WITHOUT duplicating content."""
    clone = LearningPath(
        organization_id=path.organization_id,
        unit_id=path.unit_id,
        subject_id=path.subject_id,
        title=title,
        description=path.description,
        image_url=path.image_url,
        objective=path.objective,
        target_audience=path.target_audience,
        difficulty=path.difficulty,
        position=position,
        status="draft",
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for idx, item in enumerate(sorted(path.items, key=lambda x: x.position)):
        db.session.add(
            LearningPathItem(
                learning_path_id=clone.id,
                item_type=item.item_type,
                module_id=item.module_id,
                lesson_id=item.lesson_id,
                position=idx,
            )
        )
    return clone


def _clone_unit(unit: Unit, position: int, ctx, *, title: str) -> Unit:
    clone = Unit(
        subject_id=unit.subject_id,
        title=title,
        description=unit.description,
        position=position,
        status=unit.status,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for idx, mod in enumerate(sorted(unit.modules, key=lambda x: x.position)):
        _clone_module(
            mod,
            subject_id=unit.subject_id,
            unit_id=clone.id,
            path_id=None,
            position=idx,
            ctx=ctx,
            title=mod.title,
        )
    return clone


def duplicate_any(
    entity_type: str,
    entity_id: uuid.UUID,
    ctx: UserAccessContext,
    *,
    include_content: bool = True,
) -> dict[str, Any]:
    """Deep-duplicates course/subject/unit/learning_path/module/lesson/activity."""
    if entity_type == "degree_program":
        dp = db.session.get(DegreeProgram, entity_id)
        if dp is None:
            raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
        ensure_author_for_org(ctx, dp.organization_id)
        clone_dp = DegreeProgram(
            organization_id=dp.organization_id,
            title=_copy_title(dp.title, 180),
            code=f"{dp.code[:52]}-COPY" if dp.code else "",
            description=dp.description,
            image_url=dp.image_url,
            status="draft",
            created_by_id=ctx.user_id,
        )
        db.session.add(clone_dp)
        db.session.flush()
        orig_subjects = db.session.scalars(
            select(Subject).where(Subject.degree_program_id == dp.id)
        ).all()
        for subj in orig_subjects:
            bundle = export_subject_bundle(subj.id, ctx)
            imported = import_subject_bundle(bundle, ctx, organization_id=dp.organization_id)
            imported.degree_program_id = clone_dp.id
            imported.accent_color = subj.accent_color
            imported.icon = subj.icon
            imported.image_url = subj.image_url
        record_audit_log(
            "builder.degree_program_duplicated",
            "degree_program",
            dp.id,
            organization_id=dp.organization_id,
            metadata={"clone_id": str(clone_dp.id)},
        )
        db.session.commit()
        return _serialize_degree(clone_dp)

    if entity_type == "subject":
        subj, org_id = resolve_subject_org_id(entity_id)
        bundle = export_subject_bundle(entity_id, ctx)
        bundle["subject"]["title"] = _copy_title(bundle["subject"]["title"], 180)
        imported = import_subject_bundle(bundle, ctx, organization_id=org_id)
        imported.degree_program_id = subj.degree_program_id
        imported.accent_color = subj.accent_color
        imported.icon = subj.icon
        db.session.commit()
        return build_subject_tree(imported.id, ctx, author_view=True, light=True)

    if entity_type == "unit":
        unit = db.session.get(Unit, entity_id)
        if unit is None:
            raise AppError("NOT_FOUND", "Unidade não encontrada.", 404)
        _, org_id = resolve_subject_org_id(unit.subject_id)
        ensure_author_for_org(ctx, org_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Unit.position), -1)).where(
                    Unit.subject_id == unit.subject_id
                )
            )
            + 1
        )
        clone = _clone_unit(unit, pos, ctx, title=_copy_title(unit.title, 180))
        new_id = clone.id
    elif entity_type == "learning_path":
        path = db.session.get(LearningPath, entity_id)
        if path is None:
            raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
        _, org_id = (
            resolve_subject_org_id(path.subject_id)
            if path.subject_id
            else (None, path.organization_id)
        )
        ensure_author_for_org(ctx, org_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(LearningPath.position), -1)).where(
                    LearningPath.subject_id == path.subject_id
                )
            )
            + 1
        )
        clone = _clone_path(path, pos, ctx, title=_copy_title(path.title, 180))
        new_id = clone.id
    elif entity_type == "module":
        mod = db.session.get(Module, entity_id)
        if mod is None:
            raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
        _, org_id = resolve_subject_org_id(mod.subject_id)
        ensure_author_for_org(ctx, org_id)
        if mod.unit_id is not None:
            pos_filter = Module.unit_id == mod.unit_id
        else:
            pos_filter = Module.unit_id.is_(None)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Module.position), -1)).where(
                    Module.subject_id == mod.subject_id, pos_filter
                )
            )
            + 1
        )
        clone = _clone_module(
            mod,
            subject_id=mod.subject_id,
            unit_id=mod.unit_id,
            path_id=None,
            position=pos,
            ctx=ctx,
            title=_copy_title(mod.title, 180),
            include_content=include_content,
        )
        new_id = clone.id
    elif entity_type == "lesson":
        lesson = db.session.get(Lesson, entity_id)
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        ensure_author_for_org(ctx, subj.organization_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Lesson.position), -1)).where(
                    Lesson.module_id == lesson.module_id
                )
            )
            + 1
        )
        clone = _clone_lesson(
            lesson, lesson.module_id, pos, ctx, title=_copy_title(lesson.title, 200)
        )
        db.session.commit()
        fresh = db.session.get(Lesson, clone.id)
        return serialize_lesson_author(fresh, include_activities=True)
    elif entity_type == "activity":
        act = db.session.get(Activity, entity_id)
        if act is None:
            raise AppError("NOT_FOUND", "Atividade não encontrada.", 404)
        lesson = db.session.get(Lesson, act.lesson_id)
        subj = resolve_lesson_subject(lesson)
        ensure_author_for_org(ctx, subj.organization_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Activity.position), -1)).where(
                    Activity.lesson_id == act.lesson_id
                )
            )
            + 1
        )
        clone_act = _clone_activity(act, act.lesson_id, pos, ctx)
        touch_lesson_content(lesson)
        db.session.commit()
        return serialize_activity_author(clone_act)
    else:
        raise AppError(
            "INVALID_ENTITY_TYPE", "Tipo de elemento não suportado para duplicação.", 422
        )

    record_audit_log(
        "builder.duplicated",
        entity_type,
        entity_id,
        organization_id=org_id,
        metadata={"clone_id": str(new_id)},
    )
    db.session.commit()
    return {"id": str(new_id), "entity_type": entity_type}


# ---------------------------------------------------------------------------
# Independent Learning Trails (non-duplicating curated paths)
# ---------------------------------------------------------------------------


class TrailCreate(BaseModel):
    subject_id: str | None = None
    degree_program_id: str | None = None
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    image_url: str = Field(default="", max_length=500)
    objective: str = Field(default="", max_length=2000)
    target_audience: str = Field(default="", max_length=180)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    status: Literal["draft", "published", "archived"] = "draft"


class TrailUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    objective: str | None = Field(default=None, max_length=2000)
    target_audience: str | None = Field(default=None, max_length=180)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    status: Literal["draft", "published", "archived"] | None = None
    position: int | None = Field(default=None, ge=0)


class TrailItemAdd(BaseModel):
    item_type: Literal["module", "lesson"]
    target_id: str


class TrailItemsReorder(BaseModel):
    ordered_ids: list[str] = Field(min_length=1)


def _serialize_trail_item(item: LearningPathItem) -> dict[str, Any]:
    if item.item_type == "module" and item.module is not None:
        unit_title = item.module.unit.title if item.module.unit else None
        subj_title = item.module.subject.title if item.module.subject else None
        est_mins = sum(ls.estimated_minutes for ls in item.module.lessons)
        return {
            "id": str(item.id),
            "item_type": "module",
            "target_id": str(item.module.id),
            "subject_id": str(item.module.subject_id),
            "subject_title": subj_title,
            "title": item.module.title,
            "description": item.module.description,
            "status": item.module.status,
            "position": item.position,
            "unit_title": unit_title,
            "lesson_count": len(item.module.lessons),
            "published_lesson_count": sum(
                1 for ls in item.module.lessons if ls.status == "published"
            ),
            "estimated_minutes": est_mins,
        }
    if item.item_type == "lesson" and item.lesson is not None:
        mod = item.lesson.module
        mod_title = mod.title if mod else None
        unit_title = mod.unit.title if (mod and mod.unit) else None
        subj_title = mod.subject.title if (mod and mod.subject) else None
        return {
            "id": str(item.id),
            "item_type": "lesson",
            "target_id": str(item.lesson.id),
            "subject_id": str(mod.subject_id) if mod else None,
            "subject_title": subj_title,
            "title": item.lesson.title,
            "description": item.lesson.summary,
            "status": item.lesson.status,
            "position": item.position,
            "module_title": mod_title,
            "unit_title": unit_title,
            "estimated_minutes": item.lesson.estimated_minutes,
            "activity_count": len(item.lesson.activities),
        }
    return {
        "id": str(item.id),
        "item_type": item.item_type,
        "target_id": str(item.module_id or item.lesson_id or ""),
        "title": "Conteúdo removido",
        "description": "",
        "status": "archived",
        "position": item.position,
    }


def _serialize_trail(lp: LearningPath, *, include_items: bool = False) -> dict[str, Any]:
    total_lessons = 0
    total_minutes = 0
    subject_ids_seen: set[uuid.UUID] = set()
    module_ids_seen: set[uuid.UUID] = set()

    for item in lp.items:
        if item.item_type == "module" and item.module is not None:
            module_ids_seen.add(item.module.id)
            subject_ids_seen.add(item.module.subject_id)
            total_lessons += len(item.module.lessons)
            total_minutes += sum(ls.estimated_minutes for ls in item.module.lessons)
        elif item.item_type == "lesson" and item.lesson is not None:
            total_lessons += 1
            total_minutes += item.lesson.estimated_minutes
            module_ids_seen.add(item.lesson.module_id)
            if item.lesson.module is not None:
                subject_ids_seen.add(item.lesson.module.subject_id)

    data: dict[str, Any] = {
        "id": str(lp.id),
        "degree_program_id": str(lp.degree_program_id) if lp.degree_program_id else None,
        "subject_id": str(lp.subject_id) if lp.subject_id else None,
        "title": lp.title,
        "description": lp.description,
        "image_url": lp.image_url,
        "objective": lp.objective,
        "target_audience": lp.target_audience,
        "difficulty": lp.difficulty,
        "status": lp.status,
        "position": lp.position,
        "item_count": len(lp.items),
        "subject_count": len(subject_ids_seen),
        "module_count": len(module_ids_seen),
        "lesson_count": total_lessons,
        "estimated_minutes": total_minutes,
        "created_at": isoformat_utc(lp.created_at),
        "updated_at": isoformat_utc(lp.updated_at),
    }
    if include_items:
        data["items"] = [
            _serialize_trail_item(i) for i in sorted(lp.items, key=lambda x: x.position)
        ]
    return data


def _load_trail_with_items(trail_id: uuid.UUID) -> LearningPath | None:
    return db.session.scalar(
        select(LearningPath)
        .options(
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.module)
            .selectinload(Module.lessons),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.module)
            .selectinload(Module.unit),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.module)
            .selectinload(Module.subject),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.lesson)
            .selectinload(Lesson.activities),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.lesson)
            .selectinload(Lesson.module)
            .selectinload(Module.unit),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.lesson)
            .selectinload(Lesson.module)
            .selectinload(Module.subject),
        )
        .where(LearningPath.id == trail_id)
    )


@studio_blp.route("/trails", methods=["GET", "POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_trails():
    ctx = get_current_access()
    if request.method == "GET":
        subject_raw = request.args.get("subject_id")
        degree_raw = request.args.get("degree_program_id")
        query = (
            select(LearningPath)
            .options(
                selectinload(LearningPath.items)
                .selectinload(LearningPathItem.module)
                .selectinload(Module.lessons),
                selectinload(LearningPath.items)
                .selectinload(LearningPathItem.lesson)
                .selectinload(Lesson.module),
            )
            .outerjoin(Subject, Subject.id == LearningPath.subject_id)
        )
        if subject_raw:
            sid = parse_uuid(subject_raw, "subject_id")
            _, org_id = resolve_subject_org_id(sid)
            ensure_author_for_org(ctx, org_id)
            query = query.where(LearningPath.subject_id == sid)
        elif degree_raw:
            did = parse_uuid(degree_raw, "degree_program_id")
            dp = db.session.get(DegreeProgram, did)
            if dp is None:
                raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
            ensure_author_for_org(ctx, dp.organization_id)
            query = query.where(
                or_(
                    LearningPath.degree_program_id == did,
                    Subject.degree_program_id == did,
                )
            )
        else:
            if not ctx.is_platform_admin:
                if ctx.allowed_org_ids:
                    query = query.where(
                        or_(
                            LearningPath.organization_id.is_(None),
                            LearningPath.organization_id.in_(ctx.allowed_org_ids),
                        )
                    )
                else:
                    query = query.where(LearningPath.organization_id.is_(None))
        trails = db.session.scalars(
            query.order_by(LearningPath.position.asc(), LearningPath.created_at.asc())
        ).all()
        return jsonify({"items": [_serialize_trail(t) for t in trails]}), 200

    payload = TrailCreate.model_validate(request.get_json(silent=True) or {})
    if not payload.subject_id and not payload.degree_program_id:
        raise AppError(
            "VALIDATION_ERROR", "Informe subject_id ou degree_program_id para criar a trilha.", 422
        )
    sid: uuid.UUID | None = None
    did: uuid.UUID | None = None
    org_id: uuid.UUID | None = None
    if payload.subject_id:
        sid = parse_uuid(payload.subject_id, "subject_id")
        subj, org_id = resolve_subject_org_id(sid)
        did = subj.degree_program_id
    if payload.degree_program_id:
        did = parse_uuid(payload.degree_program_id, "degree_program_id")
        dp = db.session.get(DegreeProgram, did)
        if dp is None:
            raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
        org_id = dp.organization_id
    ensure_author_for_org(ctx, org_id)
    if payload.status == "published" and not ctx.can_publish_in_org(org_id):
        raise AppError("FORBIDDEN", "Apenas administradores podem publicar trilhas.", 403)

    pos_filter = (
        LearningPath.subject_id == sid if sid is not None else LearningPath.degree_program_id == did
    )
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(LearningPath.position), -1)).where(pos_filter)
        )
        + 1
    )
    lp = LearningPath(
        organization_id=org_id,
        degree_program_id=did,
        subject_id=sid,
        unit_id=None,
        title=payload.title.strip(),
        description=payload.description.strip(),
        image_url=payload.image_url.strip(),
        objective=payload.objective.strip(),
        target_audience=payload.target_audience.strip(),
        difficulty=payload.difficulty,
        position=next_pos,
        status=payload.status,
        created_by_id=ctx.user_id,
    )
    db.session.add(lp)
    db.session.flush()
    record_audit_log("builder.trail_created", "learning_path", lp.id, organization_id=org_id)
    db.session.commit()
    fresh = _load_trail_with_items(lp.id) or lp
    return jsonify(_serialize_trail(fresh, include_items=True)), 201


@studio_blp.route("/trails/<trail_id>", methods=["GET", "PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_trail_detail(trail_id: str):
    ctx = get_current_access()
    tid = parse_uuid(trail_id, "trail_id")
    lp = _load_trail_with_items(tid)
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    _, org_id = (
        resolve_subject_org_id(lp.subject_id) if lp.subject_id else (None, lp.organization_id)
    )
    ensure_author_for_org(ctx, org_id)

    if request.method == "GET":
        return jsonify(_serialize_trail(lp, include_items=True)), 200

    if request.method == "DELETE":
        # Detach any legacy modules.learning_path_id explicitly; never delete modules/lessons.
        for mod in list(lp.modules):
            mod.learning_path_id = None
        record_audit_log("builder.trail_deleted", "learning_path", lp.id, organization_id=org_id)
        db.session.delete(lp)
        db.session.commit()
        return jsonify({"message": "Trilha removida sem afetar módulos ou lições."}), 200

    payload = TrailUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        lp.title = payload.title.strip()
    if payload.description is not None:
        lp.description = payload.description.strip()
    if payload.image_url is not None:
        lp.image_url = payload.image_url.strip()
    if payload.objective is not None:
        lp.objective = payload.objective.strip()
    if payload.target_audience is not None:
        lp.target_audience = payload.target_audience.strip()
    if payload.difficulty is not None:
        lp.difficulty = payload.difficulty
    if payload.position is not None:
        lp.position = payload.position
    if payload.status is not None:
        if payload.status == "published" and not ctx.can_publish_in_org(org_id):
            raise AppError("FORBIDDEN", "Apenas administradores podem publicar trilhas.", 403)
        lp.status = payload.status
    record_audit_log("builder.trail_updated", "learning_path", lp.id, organization_id=org_id)
    db.session.commit()
    fresh = _load_trail_with_items(lp.id) or lp
    return jsonify(_serialize_trail(fresh, include_items=True)), 200


@studio_blp.route("/trails/<trail_id>/items", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_trail_add_item(trail_id: str):
    ctx = get_current_access()
    tid = parse_uuid(trail_id, "trail_id")
    lp = db.session.get(LearningPath, tid)
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    _, org_id = (
        resolve_subject_org_id(lp.subject_id) if lp.subject_id else (None, lp.organization_id)
    )
    ensure_author_for_org(ctx, org_id)

    payload = TrailItemAdd.model_validate(request.get_json(silent=True) or {})
    target_uuid = parse_uuid(payload.target_id, "target_id")

    if payload.item_type == "module":
        mod = db.session.get(Module, target_uuid)
        if mod is None:
            raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
        mod_subj, mod_org = resolve_subject_org_id(mod.subject_id)
        ensure_author_for_org(ctx, mod_org)
        if lp.subject_id and mod.subject_id != lp.subject_id:
            raise AppError("INVALID_ITEM", "O módulo deve pertencer à disciplina da trilha.", 422)
        if (
            not lp.subject_id
            and lp.degree_program_id
            and mod_subj.degree_program_id != lp.degree_program_id
        ):
            raise AppError(
                "INVALID_ITEM", "O módulo deve pertencer a uma disciplina deste curso.", 422
            )
        exists = db.session.scalar(
            select(LearningPathItem.id).where(
                LearningPathItem.learning_path_id == tid,
                LearningPathItem.module_id == mod.id,
            )
        )
        if exists:
            raise AppError("DUPLICATE_ITEM", "Este módulo já faz parte da trilha.", 409)
        mod_id, les_id = mod.id, None
    else:
        lesson = db.session.get(Lesson, target_uuid)
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        ls_subj = resolve_lesson_subject(lesson)
        ensure_author_for_org(ctx, ls_subj.organization_id)
        if lp.subject_id and ls_subj.id != lp.subject_id:
            raise AppError("INVALID_ITEM", "A lição deve pertencer à disciplina da trilha.", 422)
        if (
            not lp.subject_id
            and lp.degree_program_id
            and ls_subj.degree_program_id != lp.degree_program_id
        ):
            raise AppError(
                "INVALID_ITEM", "A lição deve pertencer a uma disciplina deste curso.", 422
            )
        exists = db.session.scalar(
            select(LearningPathItem.id).where(
                LearningPathItem.learning_path_id == tid,
                LearningPathItem.lesson_id == lesson.id,
            )
        )
        if exists:
            raise AppError("DUPLICATE_ITEM", "Esta lição já faz parte da trilha.", 409)
        mod_id, les_id = None, lesson.id

    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(LearningPathItem.position), -1)).where(
                LearningPathItem.learning_path_id == tid
            )
        )
        + 1
    )
    item = LearningPathItem(
        learning_path_id=tid,
        item_type=payload.item_type,
        module_id=mod_id,
        lesson_id=les_id,
        position=next_pos,
    )
    db.session.add(item)
    db.session.commit()
    fresh = _load_trail_with_items(tid) or lp
    return jsonify(_serialize_trail(fresh, include_items=True)), 201


@studio_blp.route("/trails/<trail_id>/items/<item_id>", methods=["DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_trail_remove_item(trail_id: str, item_id: str):
    ctx = get_current_access()
    tid = parse_uuid(trail_id, "trail_id")
    iid = parse_uuid(item_id, "item_id")
    lp = db.session.get(LearningPath, tid)
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    _, org_id = (
        resolve_subject_org_id(lp.subject_id) if lp.subject_id else (None, lp.organization_id)
    )
    ensure_author_for_org(ctx, org_id)

    item = db.session.scalar(
        select(LearningPathItem).where(
            LearningPathItem.id == iid, LearningPathItem.learning_path_id == tid
        )
    )
    if item is None:
        raise AppError("NOT_FOUND", "Item da trilha não encontrado.", 404)
    db.session.delete(item)
    db.session.flush()
    _resequence(LearningPathItem, LearningPathItem.learning_path_id == tid)
    db.session.commit()
    fresh = _load_trail_with_items(tid) or lp
    return jsonify(_serialize_trail(fresh, include_items=True)), 200


@studio_blp.route("/trails/<trail_id>/items/reorder", methods=["PUT"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_trail_reorder_items(trail_id: str):
    ctx = get_current_access()
    tid = parse_uuid(trail_id, "trail_id")
    lp = db.session.get(LearningPath, tid)
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    _, org_id = (
        resolve_subject_org_id(lp.subject_id) if lp.subject_id else (None, lp.organization_id)
    )
    ensure_author_for_org(ctx, org_id)

    payload = TrailItemsReorder.model_validate(request.get_json(silent=True) or {})
    ordered_uuids = [parse_uuid(i, "ordered_ids[]") for i in payload.ordered_ids]
    existing = db.session.scalars(
        select(LearningPathItem).where(LearningPathItem.learning_path_id == tid)
    ).all()
    by_id = {x.id: x for x in existing}
    if set(ordered_uuids) != set(by_id.keys()) or len(ordered_uuids) != len(by_id):
        raise AppError("REORDER_MISMATCH", "ordered_ids deve conter todos os itens da trilha.", 422)
    for idx, item_uuid in enumerate(ordered_uuids):
        by_id[item_uuid].position = idx
    db.session.commit()
    fresh = _load_trail_with_items(tid) or lp
    return jsonify(_serialize_trail(fresh, include_items=True)), 200


@studio_blp.route("/subjects/<subject_id>/referenced-trails", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_subject_referenced_trails(subject_id: str):
    """Informative read-only list of course trails referencing any module/lesson of this subject."""
    ctx = get_current_access()
    sid = parse_uuid(subject_id, "subject_id")
    _, org_id = resolve_subject_org_id(sid)
    ensure_author_for_org(ctx, org_id)

    mod_ids = list(db.session.scalars(select(Module.id).where(Module.subject_id == sid)).all())
    les_ids = (
        list(db.session.scalars(select(Lesson.id).where(Lesson.module_id.in_(mod_ids))).all())
        if mod_ids
        else []
    )
    filters = [LearningPath.subject_id == sid]
    if mod_ids:
        filters.append(LearningPathItem.module_id.in_(mod_ids))
    if les_ids:
        filters.append(LearningPathItem.lesson_id.in_(les_ids))

    trails = db.session.scalars(
        select(LearningPath)
        .options(
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.module)
            .selectinload(Module.lessons),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.lesson)
            .selectinload(Lesson.module),
        )
        .outerjoin(LearningPathItem, LearningPathItem.learning_path_id == LearningPath.id)
        .where(or_(*filters))
        .distinct()
        .order_by(LearningPath.position.asc(), LearningPath.title.asc())
    ).all()
    return jsonify({"subject_id": str(sid), "items": [_serialize_trail(t) for t in trails]}), 200


@studio_blp.route("/lessons/<lesson_id>/references", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_lesson_references(lesson_id: str):
    """Returns independent trails referencing this lesson directly or via its module."""
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.get(Lesson, lid)
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subj = resolve_lesson_subject(lesson)
    ensure_author_for_org(ctx, subj.organization_id)

    trails = db.session.scalars(
        select(LearningPath)
        .join(LearningPathItem, LearningPathItem.learning_path_id == LearningPath.id)
        .where(
            or_(
                LearningPathItem.lesson_id == lesson.id,
                LearningPathItem.module_id == lesson.module_id,
            )
        )
        .distinct()
    ).all()
    return jsonify(
        {
            "lesson_id": str(lesson.id),
            "trails": [{"id": str(t.id), "title": t.title, "status": t.status} for t in trails],
        }
    ), 200


@studio_blp.route("/lessons/<lesson_id>/validation", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_lesson_validation(lesson_id: str):
    """Returns pre-publish validation issues and editorial warnings for a lesson."""
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.scalar(
        select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == lid)
    )
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subj = resolve_lesson_subject(lesson)
    ensure_author_for_org(ctx, subj.organization_id)
    issues, warnings = validate_lesson_for_publish(lesson)
    return jsonify(
        {
            "lesson_id": str(lesson.id),
            "valid": len(issues) == 0,
            "issues": issues,
            "warnings": warnings,
        }
    ), 200


@studio_blp.route("/lessons/<lesson_id>/versions", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_lesson_versions(lesson_id: str):
    """Returns the immutable published snapshot history of a lesson."""
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.get(Lesson, lid)
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subj = resolve_lesson_subject(lesson)
    ensure_author_for_org(ctx, subj.organization_id)

    versions = db.session.scalars(
        select(LessonVersion)
        .options(selectinload(LessonVersion.activity_versions))
        .where(LessonVersion.lesson_id == lesson.id)
        .order_by(LessonVersion.version_number.desc())
    ).all()
    pub_ids = {v.published_by_id for v in versions if v.published_by_id}
    users_by_id: dict[uuid.UUID, str] = {}
    if pub_ids:
        for u in db.session.scalars(select(User).where(User.id.in_(pub_ids))).all():
            users_by_id[u.id] = u.full_name

    items = [
        {
            "id": str(v.id),
            "version_number": v.version_number,
            "title": v.title,
            "summary": v.summary,
            "estimated_minutes": v.estimated_minutes,
            "activity_count": len(v.activity_versions),
            "published_at": isoformat_utc(v.published_at),
            "published_by_name": users_by_id.get(v.published_by_id, "Sistema")
            if v.published_by_id
            else "Sistema",
            "is_current": lesson.published_version_id == v.id,
        }
        for v in versions
    ]
    return jsonify(
        {
            "lesson_id": str(lesson.id),
            "current_version": lesson.version_number,
            "status": lesson.status,
            "has_unpublished_changes": has_unpublished_changes(lesson),
            "versions": items,
        }
    ), 200


@studio_blp.route("/modules/<module_id>/publish", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def studio_publish_module(module_id: str):
    """Explicitly publishes all valid lessons inside a module and reports any skipped lessons."""
    ctx = get_current_access()
    mid = parse_uuid(module_id, "module_id")
    mod = db.session.scalar(
        select(Module)
        .options(selectinload(Module.lessons).selectinload(Lesson.activities))
        .where(Module.id == mid)
    )
    if mod is None:
        raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
    _, org_id = resolve_subject_org_id(mod.subject_id)
    if not ctx.can_publish_in_org(org_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para publicar módulo.", 403)

    published_ids: list[str] = []
    skipped: list[dict[str, Any]] = []

    for ls in sorted(mod.lessons, key=lambda x: x.position):
        issues, _warnings = validate_lesson_for_publish(ls)
        if issues:
            skipped.append({"lesson_id": str(ls.id), "title": ls.title, "issues": issues})
            continue
        if ls.status not in {"approved", "published"} and not ctx.is_platform_admin:
            ls.status = "approved"
            ls.reviewed_by_id = ctx.user_id
        try:
            publish_lesson_snapshot(ls, ctx)
            published_ids.append(str(ls.id))
        except AppError as err:
            skipped.append({"lesson_id": str(ls.id), "title": ls.title, "issues": [err.message]})

    if published_ids:
        mod.status = "published"
        db.session.commit()

    return jsonify(
        {
            "module_id": str(mod.id),
            "published_count": len(published_ids),
            "skipped_count": len(skipped),
            "published_lesson_ids": published_ids,
            "skipped": skipped,
        }
    ), 200


# Re-exported for lesson-level relations and filters used by routes/tests.
__all__ = [
    "apply_lesson_relations",
    "duplicate_any",
    "or_",
    "studio_blp",
    "touch_lesson_content",
]
