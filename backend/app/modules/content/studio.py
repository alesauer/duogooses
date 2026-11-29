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
    LearningPath,
    Lesson,
    LessonCompetency,
    LessonPrerequisite,
    Module,
    Subject,
    SubjectTeacher,
    Unit,
)
from app.modules.content.service import (
    build_subject_tree,
    ensure_author_for_org,
    export_subject_bundle,
    import_subject_bundle,
    resolve_lesson_subject,
    resolve_subject_org_id,
    serialize_activity_author,
    serialize_lesson_author,
    subject_visibility_filter,
    tenant_degree_filter,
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
    lp = db.session.get(LearningPath, mod.learning_path_id) if mod else None
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha da lição não encontrada.", 404)
    return lp.subject_id


def _lessons_of_subject(subject_id: uuid.UUID, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not ids:
        return set()
    rows = db.session.scalars(
        select(Lesson.id)
        .join(Module, Module.id == Lesson.module_id)
        .join(LearningPath, LearningPath.id == Module.learning_path_id)
        .where(LearningPath.subject_id == subject_id, Lesson.id.in_(ids))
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
        "status": dp.status,
        "created_at": isoformat_utc(dp.created_at),
        "updated_at": isoformat_utc(dp.updated_at),
    }


@studio_blp.route("/catalog", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def studio_catalog():
    """Courses + subjects with aggregate counters (single round-trip for the Studio selectors)."""
    ctx = get_current_access()
    degrees = db.session.scalars(
        select(DegreeProgram).where(tenant_degree_filter(ctx)).order_by(DegreeProgram.title.asc())
    ).all()
    subjects = db.session.scalars(
        select(Subject).where(subject_visibility_filter(ctx)).order_by(Subject.title.asc())
    ).all()

    subject_ids = [s.id for s in subjects]
    lesson_rows: dict[uuid.UUID, tuple[int, int]] = {}
    activity_rows: dict[uuid.UUID, int] = {}
    if subject_ids:
        for sid, total, published in db.session.execute(
            select(
                LearningPath.subject_id,
                func.count(Lesson.id),
                func.count(Lesson.id).filter(Lesson.status == "published"),
            )
            .join(Module, Module.learning_path_id == LearningPath.id)
            .join(Lesson, Lesson.module_id == Module.id)
            .where(LearningPath.subject_id.in_(subject_ids))
            .group_by(LearningPath.subject_id)
        ).all():
            lesson_rows[sid] = (int(total), int(published))
        for sid, total in db.session.execute(
            select(LearningPath.subject_id, func.count(Activity.id))
            .join(Module, Module.learning_path_id == LearningPath.id)
            .join(Lesson, Lesson.module_id == Module.id)
            .join(Activity, Activity.lesson_id == Lesson.id)
            .where(LearningPath.subject_id.in_(subject_ids))
            .group_by(LearningPath.subject_id)
        ).all():
            activity_rows[sid] = int(total)

    from app.modules.content.service import serialize_subject_summary

    return jsonify(
        {
            "degree_programs": [_serialize_degree(d) for d in degrees],
            "subjects": [
                {
                    **serialize_subject_summary(s),
                    "lesson_count": lesson_rows.get(s.id, (0, 0))[0],
                    "published_lesson_count": lesson_rows.get(s.id, (0, 0))[1],
                    "activity_count": activity_rows.get(s.id, 0),
                }
                for s in subjects
            ],
        }
    ), 200


class DegreeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=2000)
    status: Literal["draft", "published", "archived"] | None = None


@studio_blp.route("/degree-programs/<degree_id>", methods=["PATCH"])
@require_roles("platform_admin", "org_admin", "teacher")
def update_degree_program(degree_id: str):
    ctx = get_current_access()
    dp = db.session.get(DegreeProgram, parse_uuid(degree_id, "degree_id"))
    if dp is None:
        raise AppError("NOT_FOUND", "Curso não encontrado.", 404)
    ensure_author_for_org(ctx, dp.organization_id)
    payload = DegreeUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        dp.title = payload.title.strip()
    if payload.code is not None:
        dp.code = payload.code.strip().upper()
    if payload.description is not None:
        dp.description = payload.description.strip()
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
    new_parent_id: str


def _resequence(model, parent_col, parent_id: uuid.UUID) -> None:
    siblings = db.session.scalars(
        select(model).where(parent_col == parent_id).order_by(model.position.asc())
    ).all()
    for idx, item in enumerate(siblings):
        item.position = idx


@studio_blp.route("/move", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def move_entity():
    ctx = get_current_access()
    payload = MovePayload.model_validate(request.get_json(silent=True) or {})
    entity_id = parse_uuid(payload.id, "id")
    new_parent_id = parse_uuid(payload.new_parent_id, "new_parent_id")

    if payload.entity_type == "learning_path":
        item = db.session.get(LearningPath, entity_id)
        parent = db.session.get(Unit, new_parent_id)
        if item is None or parent is None:
            raise AppError("NOT_FOUND", "Trilha ou unidade de destino não encontrada.", 404)
        if parent.subject_id != item.subject_id:
            raise AppError("INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422)
        subject_id = item.subject_id
        old_parent = item.unit_id
        model, col = LearningPath, LearningPath.unit_id
        item.unit_id = parent.id
    elif payload.entity_type == "module":
        item = db.session.get(Module, entity_id)
        parent = db.session.get(LearningPath, new_parent_id)
        if item is None or parent is None:
            raise AppError("NOT_FOUND", "Módulo ou trilha de destino não encontrada.", 404)
        old_path = db.session.get(LearningPath, item.learning_path_id)
        if old_path is None or old_path.subject_id != parent.subject_id:
            raise AppError("INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422)
        subject_id = parent.subject_id
        old_parent = item.learning_path_id
        model, col = Module, Module.learning_path_id
        item.learning_path_id = parent.id
    else:
        item = db.session.get(Lesson, entity_id)
        parent = db.session.get(Module, new_parent_id)
        if item is None or parent is None:
            raise AppError("NOT_FOUND", "Lição ou módulo de destino não encontrado.", 404)
        dest_path = db.session.get(LearningPath, parent.learning_path_id)
        if dest_path is None or dest_path.subject_id != lesson_subject_id(item):
            raise AppError("INVALID_MOVE", "Só é possível mover dentro da mesma disciplina.", 422)
        subject_id = dest_path.subject_id
        old_parent = item.module_id
        model, col = Lesson, Lesson.module_id
        item.module_id = parent.id

    _, org_id = resolve_subject_org_id(subject_id)
    ensure_author_for_org(ctx, org_id)

    if old_parent == new_parent_id:
        db.session.rollback()
        raise AppError("INVALID_MOVE", "O elemento já está neste destino.", 422)

    db.session.flush()
    new_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(model.position), -1)).where(
                col == new_parent_id, model.id != item.id
            )
        )
        + 1
    )
    item.position = new_pos
    db.session.flush()
    _resequence(model, col, old_parent)
    record_audit_log(
        "builder.moved",
        payload.entity_type,
        item.id,
        organization_id=org_id,
        metadata={"to": str(new_parent_id)},
    )
    db.session.commit()
    return jsonify(
        {"id": str(item.id), "new_parent_id": str(new_parent_id), "position": new_pos}
    ), 200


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
    lesson: Lesson, module_id: uuid.UUID, position: int, ctx: UserAccessContext, *, title: str
) -> Lesson:
    clone = Lesson(
        module_id=module_id,
        title=title,
        summary=lesson.summary,
        objective=lesson.objective,
        content_html=lesson.content_html,
        estimated_minutes=lesson.estimated_minutes,
        difficulty=lesson.difficulty,
        xp_reward=lesson.xp_reward,
        availability=lesson.availability,
        available_from=lesson.available_from,
        learning_objectives=list(lesson.learning_objectives or []),
        position=position,
        status="draft",
        ai_generated=lesson.ai_generated,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for cid in lesson.competency_ids:
        db.session.add(LessonCompetency(lesson_id=clone.id, competency_id=cid))
    for idx, act in enumerate(sorted(lesson.activities, key=lambda a: a.position)):
        _clone_activity(act, clone.id, idx, ctx)
    return clone


def _clone_module(mod: Module, path_id: uuid.UUID, position: int, ctx, *, title: str) -> Module:
    clone = Module(
        learning_path_id=path_id,
        title=title,
        description=mod.description,
        position=position,
        status=mod.status,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for idx, ls in enumerate(sorted(mod.lessons, key=lambda x: x.position)):
        _clone_lesson(ls, clone.id, idx, ctx, title=ls.title)
    return clone


def _clone_path(path: LearningPath, unit_id: uuid.UUID, position: int, ctx, *, title: str):
    clone = LearningPath(
        unit_id=unit_id,
        subject_id=path.subject_id,
        title=title,
        description=path.description,
        position=position,
        status=path.status,
        created_by_id=ctx.user_id,
    )
    db.session.add(clone)
    db.session.flush()
    for idx, mod in enumerate(sorted(path.modules, key=lambda x: x.position)):
        _clone_module(mod, clone.id, idx, ctx, title=mod.title)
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
    for idx, path in enumerate(sorted(unit.learning_paths, key=lambda x: x.position)):
        _clone_path(path, clone.id, idx, ctx, title=path.title)
    return clone


def duplicate_any(entity_type: str, entity_id: uuid.UUID, ctx: UserAccessContext) -> dict[str, Any]:
    """Deep-duplicates unit/learning_path/module/lesson/activity (subject keeps bundle copy)."""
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
        _, org_id = resolve_subject_org_id(path.subject_id)
        ensure_author_for_org(ctx, org_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(LearningPath.position), -1)).where(
                    LearningPath.unit_id == path.unit_id
                )
            )
            + 1
        )
        clone = _clone_path(path, path.unit_id, pos, ctx, title=_copy_title(path.title, 180))
        new_id = clone.id
    elif entity_type == "module":
        mod = db.session.get(Module, entity_id)
        if mod is None:
            raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
        lp = db.session.get(LearningPath, mod.learning_path_id)
        _, org_id = resolve_subject_org_id(lp.subject_id)
        ensure_author_for_org(ctx, org_id)
        pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Module.position), -1)).where(
                    Module.learning_path_id == mod.learning_path_id
                )
            )
            + 1
        )
        clone = _clone_module(
            mod, mod.learning_path_id, pos, ctx, title=_copy_title(mod.title, 180)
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


# Re-exported for lesson-level relations and filters used by routes/tests.
__all__ = [
    "apply_lesson_relations",
    "duplicate_any",
    "or_",
    "studio_blp",
    "touch_lesson_content",
]
