from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.pagination import paginated_payload, parse_pagination
from app.core.security import (
    get_current_access,
    parse_uuid,
    record_audit_log,
    require_auth,
    require_roles,
)
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.content.models import (
    Activity,
    Competency,
    DegreeProgram,
    LearningPath,
    LearningPathItem,
    Lesson,
    LessonVersion,
    Module,
    Subject,
    Unit,
)
from app.modules.content.schemas import CreateActivityPayload, validate_activity_contract
from app.modules.content.service import (
    build_subject_tree,
    ensure_author_for_org,
    ensure_teacher_can_edit_subject,
    export_subject_bundle,
    import_subject_bundle,
    publish_lesson_snapshot,
    purge_activities_runtime_refs,
    purge_lessons_runtime_refs,
    reorder_children,
    resolve_lesson_subject,
    resolve_subject_org_id,
    sanitize_activity_for_student,
    serialize_activity_author,
    serialize_lesson_author,
    serialize_student_lesson,
    serialize_subject_summary,
    slugify,
    subject_visibility_filter,
)
from app.modules.content.studio import apply_lesson_relations, duplicate_any, touch_lesson_content

content_blp = Blueprint(
    "content",
    __name__,
    url_prefix="/api/v1",
    description="Student catalog and Content Builder authoring/editorial endpoints",
)


class DegreeProgramCreate(BaseModel):
    organization_id: str | None = None
    title: str = Field(min_length=2, max_length=180)
    code: str = Field(default="", max_length=60)
    description: str = Field(default="", max_length=2000)
    image_url: str = Field(default="", max_length=500)
    status: Literal["draft", "published", "archived"] = "draft"


class SubjectCreate(BaseModel):
    organization_id: str | None = None
    degree_program_id: str | None = None
    title: str = Field(min_length=2, max_length=180)
    code: str = Field(default="", max_length=60)
    description: str = Field(default="", max_length=2000)
    icon: str = Field(default="book-open", max_length=60)
    accent_color: str = Field(default="#58CC02", max_length=20)
    image_url: str = Field(default="", max_length=500)
    license_type: str = Field(default="institutional", max_length=40)
    is_reusable: bool = False


class SubjectUpdate(BaseModel):
    degree_program_id: str | None = None
    title: str | None = Field(default=None, min_length=2, max_length=180)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=2000)
    icon: str | None = Field(default=None, max_length=60)
    accent_color: str | None = Field(default=None, max_length=20)
    image_url: str | None = Field(default=None, max_length=500)
    license_type: str | None = Field(default=None, max_length=40)
    is_reusable: bool | None = None


class CompetencyCreate(BaseModel):
    subject_id: str
    code: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=1000)
    bloom_level: Literal["remember", "understand", "apply", "analyze", "evaluate", "create"] = (
        "understand"
    )


class ContainerCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)


class ContainerUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=2000)


class ModuleUpdate(ContainerUpdate):
    emoji: str | None = Field(default=None, max_length=16)
    illustration_key: str | None = Field(default=None, max_length=60)
    image_url: str | None = Field(default=None, max_length=500)


class LessonCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    summary: str = Field(default="", max_length=1000)
    objective: str = Field(default="", max_length=2000)
    content_html: str = Field(default="", max_length=50000)
    estimated_minutes: int = Field(default=5, ge=1, le=180)


class LessonUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    summary: str | None = Field(default=None, max_length=1000)
    objective: str | None = Field(default=None, max_length=2000)
    content_html: str | None = Field(default=None, max_length=50000)
    estimated_minutes: int | None = Field(default=None, ge=1, le=180)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    xp_reward: int | None = Field(default=None, ge=0, le=500)
    availability: Literal["available", "scheduled", "hidden"] | None = None
    available_from: datetime | None = None
    learning_objectives: list[str] | None = Field(default=None, max_length=20)
    prerequisite_ids: list[str] | None = Field(default=None, max_length=30)
    competency_ids: list[str] | None = Field(default=None, max_length=30)
    expected_updated_at: datetime | None = None


class ActivityUpdate(BaseModel):
    competency_id: str | None = None
    activity_type: (
        Literal["multiple_choice", "true_false", "matching", "ordering", "flashcard", "fill_blank"]
        | None
    ) = None
    difficulty: Literal["easy", "medium", "hard"] | None = None
    bloom_level: (
        Literal["remember", "understand", "apply", "analyze", "evaluate", "create"] | None
    ) = None
    prompt: str | None = Field(default=None, min_length=2, max_length=4000)
    instruction: str | None = Field(default=None, max_length=1000)
    content_payload: dict[str, Any] | None = None
    answer_key: dict[str, Any] | None = None
    explanation: str | None = Field(default=None, max_length=4000)
    xp_reward: int | None = Field(default=None, ge=0, le=500)


class ReorderPayload(BaseModel):
    entity_type: Literal["unit", "learning_path", "module", "lesson", "activity"]
    parent_id: str
    ordered_ids: list[str] = Field(min_length=1)


class DuplicatePayload(BaseModel):
    entity_type: Literal[
        "degree_program", "subject", "unit", "learning_path", "module", "lesson", "activity"
    ]
    id: str
    include_content: bool = True


class EditorialNotePayload(BaseModel):
    note: str = Field(default="", max_length=2000)


# =============================================================================
# Student Catalog Endpoints (Published only, NEVER exposes answer_key!)
# =============================================================================


@content_blp.route("/subjects", methods=["GET"])
@require_auth
def list_student_subjects():
    ctx = get_current_access()
    page, per_page = parse_pagination()
    vis = subject_visibility_filter(ctx)

    total = (
        db.session.scalar(select(func.count(Subject.id)).where(Subject.status == "published", vis))
        or 0
    )
    rows = db.session.scalars(
        select(Subject)
        .where(Subject.status == "published", vis)
        .order_by(Subject.title.asc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    ).all()
    return jsonify(
        paginated_payload([serialize_subject_summary(s) for s in rows], total, page, per_page)
    ), 200


@content_blp.route("/subjects/<subject_id>", methods=["GET"])
@require_auth
def get_student_subject(subject_id: str):
    ctx = get_current_access()
    sid = parse_uuid(subject_id, "subject_id")
    return jsonify(build_subject_tree(sid, ctx, author_view=False)), 200


@content_blp.route("/learning-paths", methods=["GET"])
@content_blp.route("/trails", methods=["GET"])
@require_auth
def list_student_learning_paths():
    ctx = get_current_access()
    vis = subject_visibility_filter(ctx)
    subject_id_raw = request.args.get("subject_id")

    query = (
        select(LearningPath)
        .options(selectinload(LearningPath.items))
        .join(Subject, Subject.id == LearningPath.subject_id)
        .where(Subject.status == "published", LearningPath.status == "published", vis)
    )
    if subject_id_raw:
        query = query.where(LearningPath.subject_id == parse_uuid(subject_id_raw, "subject_id"))

    paths = db.session.scalars(query.order_by(LearningPath.position.asc())).all()
    return jsonify(
        {
            "items": [
                {
                    "id": str(p.id),
                    "unit_id": str(p.unit_id) if p.unit_id else None,
                    "subject_id": str(p.subject_id) if p.subject_id else None,
                    "title": p.title,
                    "description": p.description,
                    "image_url": p.image_url,
                    "objective": p.objective,
                    "target_audience": p.target_audience,
                    "difficulty": p.difficulty,
                    "status": p.status,
                    "position": p.position,
                    "item_count": len(p.items),
                }
                for p in paths
            ]
        }
    ), 200


@content_blp.route("/learning-paths/<path_id>", methods=["GET"])
@content_blp.route("/trails/<path_id>", methods=["GET"])
@require_auth
def get_student_learning_path(path_id: str):
    ctx = get_current_access()
    pid = parse_uuid(path_id, "path_id")
    path = db.session.scalar(
        select(LearningPath)
        .options(
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.module)
            .selectinload(Module.lessons)
            .selectinload(Lesson.activities),
            selectinload(LearningPath.items)
            .selectinload(LearningPathItem.lesson)
            .selectinload(Lesson.activities),
            selectinload(LearningPath.modules)
            .selectinload(Module.lessons)
            .selectinload(Lesson.activities),
        )
        .where(LearningPath.id == pid)
    )
    if path is None or path.status != "published":
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    if path.subject_id:
        subj, org_id = resolve_subject_org_id(path.subject_id)
        if not ctx.can_view_org(org_id):
            raise AppError("FORBIDDEN", "Acesso negado a esta trilha.", 403)
        if subj.status != "published":
            raise AppError("NOT_FOUND", "Disciplina não publicada.", 404)
    elif not ctx.can_view_org(path.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta trilha.", 403)

    from app.modules.content.service import completed_lesson_ids, lesson_lock_state

    completed_ids = completed_lesson_ids(ctx.user_id)

    def _student_lesson_dict(ls: Lesson) -> dict[str, Any]:
        return {
            "id": str(ls.id),
            "module_id": str(ls.module_id),
            "title": ls.title,
            "summary": ls.summary,
            "objective": ls.objective,
            "estimated_minutes": ls.estimated_minutes,
            "position": ls.position,
            "version_number": ls.version_number,
            "published_version_id": (
                str(ls.published_version_id) if ls.published_version_id else None
            ),
            "activity_count": len(ls.activities),
            "difficulty": ls.difficulty,
            **lesson_lock_state(ls, ctx, completed_ids),
        }

    items_out = []
    modules_compat = []
    for item in sorted(path.items, key=lambda x: x.position):
        if item.item_type == "module" and item.module is not None:
            pub_lessons = [
                _student_lesson_dict(ls)
                for ls in sorted(item.module.lessons, key=lambda x: x.position)
                if ls.status == "published"
            ]
            if not pub_lessons:
                continue
            mod_payload = {
                "id": str(item.module.id),
                "title": item.module.title,
                "description": item.module.description,
                "position": item.position,
                "lessons": pub_lessons,
            }
            modules_compat.append(mod_payload)
            items_out.append(
                {
                    "id": str(item.id),
                    "item_type": "module",
                    "position": item.position,
                    "module": mod_payload,
                }
            )
        elif (
            item.item_type == "lesson"
            and item.lesson is not None
            and item.lesson.status == "published"
        ):
            items_out.append(
                {
                    "id": str(item.id),
                    "item_type": "lesson",
                    "position": item.position,
                    "lesson": _student_lesson_dict(item.lesson),
                }
            )

    return jsonify(
        {
            "id": str(path.id),
            "unit_id": str(path.unit_id) if path.unit_id else None,
            "subject_id": str(path.subject_id) if path.subject_id else None,
            "title": path.title,
            "description": path.description,
            "image_url": path.image_url,
            "objective": path.objective,
            "target_audience": path.target_audience,
            "difficulty": path.difficulty,
            "status": path.status,
            "items": items_out,
            "modules": modules_compat,
        }
    ), 200


@content_blp.route("/lessons/<lesson_id>", methods=["GET"])
@require_auth
def get_student_lesson(lesson_id: str):
    """Returns student-safe lesson (NO answer_key). Supports ?preview=true for authors."""
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    preview = request.args.get("preview", "").lower() in {"1", "true", "yes"}

    lesson = db.session.scalar(
        select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == lid)
    )
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subject = resolve_lesson_subject(lesson)

    if preview:
        ensure_author_for_org(ctx, subject.organization_id)
        return jsonify(
            {
                "id": str(lesson.id),
                "module_id": str(lesson.module_id),
                "lesson_version_id": None,
                "version_number": lesson.version_number,
                "title": lesson.title,
                "summary": lesson.summary,
                "objective": lesson.objective,
                "content_html": lesson.content_html,
                "estimated_minutes": lesson.estimated_minutes,
                "preview": True,
                "activities": [
                    sanitize_activity_for_student(
                        activity_id=str(a.id),
                        activity_version_id=None,
                        activity_type=a.activity_type,
                        difficulty=a.difficulty,
                        bloom_level=a.bloom_level,
                        prompt=a.prompt,
                        instruction=a.instruction,
                        content_payload=a.content_payload,
                        competency_id=str(a.competency_id) if a.competency_id else None,
                        position=a.position,
                    )
                    for a in sorted(lesson.activities, key=lambda x: x.position)
                ],
            }
        ), 200

    if not ctx.can_view_org(subject.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta lição.", 403)
    if lesson.status != "published" or lesson.published_version_id is None:
        raise AppError("NOT_FOUND", "Lição publicada não encontrada.", 404)

    version = db.session.scalar(
        select(LessonVersion)
        .options(selectinload(LessonVersion.activity_versions))
        .where(LessonVersion.id == lesson.published_version_id)
    )
    if version is None:
        raise AppError("NOT_FOUND", "Versão publicada não encontrada.", 404)

    return jsonify(serialize_student_lesson(lesson, version)), 200


# =============================================================================
# Content Builder Endpoints (Admins & Teachers)
# =============================================================================


@content_blp.route("/builder/degree-programs", methods=["GET", "POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_degree_programs():
    ctx = get_current_access()
    if request.method == "GET":
        query = select(DegreeProgram)
        if not ctx.is_platform_admin:
            if ctx.allowed_org_ids:
                query = query.where(
                    (DegreeProgram.organization_id.is_(None))
                    | (DegreeProgram.organization_id.in_(ctx.allowed_org_ids))
                )
            else:
                query = query.where(DegreeProgram.organization_id.is_(None))
        rows = db.session.scalars(query.order_by(DegreeProgram.title.asc())).all()
        return jsonify(
            {
                "items": [
                    {
                        "id": str(dp.id),
                        "organization_id": (
                            str(dp.organization_id) if dp.organization_id else None
                        ),
                        "title": dp.title,
                        "code": dp.code,
                        "description": dp.description,
                        "image_url": dp.image_url,
                        "status": dp.status,
                        "created_at": isoformat_utc(dp.created_at),
                    }
                    for dp in rows
                ]
            }
        ), 200

    payload = DegreeProgramCreate.model_validate(request.get_json(silent=True) or {})
    org_id = (
        parse_uuid(payload.organization_id, "organization_id") if payload.organization_id else None
    )
    if org_id is None and not ctx.is_platform_admin:
        author_orgs = [
            oid for oid, role in ctx.org_roles.items() if role in {"org_admin", "teacher"}
        ]
        if len(author_orgs) == 1:
            org_id = author_orgs[0]
    ensure_author_for_org(ctx, org_id)
    if payload.status == "published" and not ctx.can_publish_in_org(org_id):
        raise AppError("FORBIDDEN", "Apenas administradores podem publicar cursos.", 403)

    dp = DegreeProgram(
        organization_id=org_id,
        title=payload.title.strip(),
        code=payload.code.strip().upper(),
        description=payload.description.strip(),
        image_url=payload.image_url.strip(),
        status=payload.status,
        created_by_id=ctx.user_id,
    )
    db.session.add(dp)
    db.session.flush()
    record_audit_log(
        "builder.degree_program_created", "degree_program", dp.id, organization_id=org_id
    )
    db.session.commit()
    return jsonify(
        {
            "id": str(dp.id),
            "organization_id": str(dp.organization_id) if dp.organization_id else None,
            "title": dp.title,
            "code": dp.code,
            "description": dp.description,
            "image_url": dp.image_url,
            "status": dp.status,
        }
    ), 201


@content_blp.route("/builder/subjects", methods=["GET", "POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_subjects():
    ctx = get_current_access()
    if request.method == "GET":
        page, per_page = parse_pagination(default_per_page=50)
        vis = subject_visibility_filter(ctx)
        total = db.session.scalar(select(func.count(Subject.id)).where(vis)) or 0
        rows = db.session.scalars(
            select(Subject)
            .where(vis)
            .order_by(Subject.updated_at.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        ).all()
        return jsonify(
            paginated_payload([serialize_subject_summary(s) for s in rows], total, page, per_page)
        ), 200

    payload = SubjectCreate.model_validate(request.get_json(silent=True) or {})
    org_id = (
        parse_uuid(payload.organization_id, "organization_id") if payload.organization_id else None
    )
    dp_id = (
        parse_uuid(payload.degree_program_id, "degree_program_id")
        if payload.degree_program_id
        else None
    )
    if dp_id is not None:
        dp = db.session.get(DegreeProgram, dp_id)
        if dp is None:
            raise AppError("NOT_FOUND", "Curso associado não encontrado.", 404)
        if org_id is None:
            org_id = dp.organization_id
        elif dp.organization_id != org_id:
            raise AppError(
                "INVALID_COURSE_SCOPE",
                "A disciplina deve pertencer à mesma instituição do curso.",
                422,
            )
    if org_id is None and not ctx.is_platform_admin:
        author_orgs = [
            oid for oid, role in ctx.org_roles.items() if role in {"org_admin", "teacher"}
        ]
        if len(author_orgs) == 1:
            org_id = author_orgs[0]
    ensure_author_for_org(ctx, org_id)

    subject = Subject(
        organization_id=org_id,
        degree_program_id=dp_id,
        title=payload.title.strip(),
        slug=f"{slugify(payload.title, 'subject')}-{uuid.uuid4().hex[:6]}",
        code=payload.code.strip().upper(),
        description=payload.description.strip(),
        icon=payload.icon,
        accent_color=payload.accent_color,
        image_url=payload.image_url.strip(),
        license_type=payload.license_type,
        is_reusable=payload.is_reusable,
        status="draft",
        created_by_id=ctx.user_id,
    )
    db.session.add(subject)
    db.session.flush()
    record_audit_log("builder.subject_created", "subject", subject.id, organization_id=org_id)
    db.session.commit()
    return jsonify(serialize_subject_summary(subject)), 201


@content_blp.route("/builder/subjects/<subject_id>", methods=["GET", "PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_subject_detail(subject_id: str):
    ctx = get_current_access()
    sid = parse_uuid(subject_id, "subject_id")

    if request.method == "GET":
        light = request.args.get("light", "").lower() in {"1", "true", "yes"}
        return jsonify(build_subject_tree(sid, ctx, author_view=True, light=light)), 200

    subject = db.session.get(Subject, sid)
    if subject is None:
        raise AppError("NOT_FOUND", "Disciplina não encontrada.", 404)
    ensure_teacher_can_edit_subject(ctx, subject)

    if request.method == "DELETE":
        if not ctx.can_publish_in_org(subject.organization_id):
            raise AppError("FORBIDDEN", "Apenas administradores podem remover disciplinas.", 403)
        lesson_ids = list(
            db.session.scalars(
                select(Lesson.id)
                .join(Module, Module.id == Lesson.module_id)
                .where(Module.subject_id == subject.id)
            ).all()
        )
        purge_lessons_runtime_refs(lesson_ids)
        record_audit_log(
            "builder.subject_deleted",
            "subject",
            subject.id,
            organization_id=subject.organization_id,
        )
        db.session.delete(subject)
        db.session.commit()
        return jsonify({"message": "Disciplina removida."}), 200

    payload = SubjectUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        subject.title = payload.title.strip()
    if payload.code is not None:
        subject.code = payload.code.strip().upper()
    if payload.description is not None:
        subject.description = payload.description.strip()
    if payload.degree_program_id is not None:
        if payload.degree_program_id:
            new_dp_id = parse_uuid(payload.degree_program_id, "degree_program_id")
            dp = db.session.get(DegreeProgram, new_dp_id)
            if dp is None:
                raise AppError("NOT_FOUND", "Curso associado não encontrado.", 404)
            ensure_author_for_org(ctx, dp.organization_id)
            if dp.organization_id != subject.organization_id:
                raise AppError(
                    "INVALID_COURSE_SCOPE",
                    "Não é possível associar a disciplina a um curso de outra instituição.",
                    422,
                )
            subject.degree_program_id = new_dp_id
        else:
            subject.degree_program_id = None
    if payload.icon is not None:
        subject.icon = payload.icon
    if payload.accent_color is not None:
        subject.accent_color = payload.accent_color
    if payload.image_url is not None:
        subject.image_url = payload.image_url.strip()
    if payload.license_type is not None:
        subject.license_type = payload.license_type
    if payload.is_reusable is not None:
        subject.is_reusable = payload.is_reusable

    db.session.commit()
    return jsonify(serialize_subject_summary(subject)), 200


@content_blp.route("/builder/competencies", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_competency():
    ctx = get_current_access()
    payload = CompetencyCreate.model_validate(request.get_json(silent=True) or {})
    sid = parse_uuid(payload.subject_id, "subject_id")
    subject, org_id = resolve_subject_org_id(sid)
    ensure_teacher_can_edit_subject(ctx, subject)

    comp = Competency(
        organization_id=org_id,
        subject_id=subject.id,
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        description=payload.description.strip(),
        bloom_level=payload.bloom_level,
    )
    db.session.add(comp)
    db.session.commit()
    return jsonify(
        {
            "id": str(comp.id),
            "subject_id": str(comp.subject_id),
            "code": comp.code,
            "name": comp.name,
            "description": comp.description,
            "bloom_level": comp.bloom_level,
        }
    ), 201


@content_blp.route("/builder/subjects/<subject_id>/units", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_unit(subject_id: str):
    ctx = get_current_access()
    sid = parse_uuid(subject_id, "subject_id")
    subject, _ = resolve_subject_org_id(sid)
    ensure_teacher_can_edit_subject(ctx, subject)

    payload = ContainerCreate.model_validate(request.get_json(silent=True) or {})
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Unit.position), -1)).where(Unit.subject_id == subject.id)
        )
        + 1
    )
    unit = Unit(
        subject_id=subject.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
        status="published",
        created_by_id=ctx.user_id,
    )
    db.session.add(unit)
    db.session.commit()
    return jsonify(
        {
            "id": str(unit.id),
            "subject_id": str(unit.subject_id),
            "title": unit.title,
            "description": unit.description,
            "position": unit.position,
            "status": unit.status,
        }
    ), 201


@content_blp.route("/builder/units/<unit_id>", methods=["PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_manage_unit(unit_id: str):
    ctx = get_current_access()
    uid = parse_uuid(unit_id, "unit_id")
    unit = db.session.get(Unit, uid)
    if unit is None:
        raise AppError("NOT_FOUND", "Unidade não encontrada.", 404)
    subj, _ = resolve_subject_org_id(unit.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    if request.method == "DELETE":
        db.session.delete(unit)
        db.session.commit()
        return jsonify({"message": "Unidade removida."}), 200

    payload = ContainerUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        unit.title = payload.title.strip()
    if payload.description is not None:
        unit.description = payload.description.strip()
    db.session.commit()
    return jsonify(
        {
            "id": str(unit.id),
            "title": unit.title,
            "description": unit.description,
            "position": unit.position,
        }
    ), 200


@content_blp.route("/builder/units/<unit_id>/learning-paths", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_learning_path(unit_id: str):
    ctx = get_current_access()
    uid = parse_uuid(unit_id, "unit_id")
    unit = db.session.get(Unit, uid)
    if unit is None:
        raise AppError("NOT_FOUND", "Unidade não encontrada.", 404)
    subj, _ = resolve_subject_org_id(unit.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    payload = ContainerCreate.model_validate(request.get_json(silent=True) or {})
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(LearningPath.position), -1)).where(
                LearningPath.unit_id == uid
            )
        )
        + 1
    )
    lp = LearningPath(
        unit_id=uid,
        subject_id=unit.subject_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
        status="published",
        created_by_id=ctx.user_id,
    )
    db.session.add(lp)
    db.session.commit()
    return jsonify(
        {
            "id": str(lp.id),
            "unit_id": str(lp.unit_id),
            "subject_id": str(lp.subject_id),
            "title": lp.title,
            "description": lp.description,
            "position": lp.position,
            "status": lp.status,
        }
    ), 201


@content_blp.route("/builder/learning-paths/<path_id>", methods=["PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_manage_learning_path(path_id: str):
    ctx = get_current_access()
    pid = parse_uuid(path_id, "path_id")
    lp = db.session.get(LearningPath, pid)
    if lp is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    subj, _ = resolve_subject_org_id(lp.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    if request.method == "DELETE":
        db.session.delete(lp)
        db.session.commit()
        return jsonify({"message": "Trilha removida."}), 200

    payload = ContainerUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        lp.title = payload.title.strip()
    if payload.description is not None:
        lp.description = payload.description.strip()
    db.session.commit()
    return jsonify({"id": str(lp.id), "title": lp.title, "description": lp.description}), 200


@content_blp.route("/builder/subjects/<subject_id>/modules", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_subject_module(subject_id: str):
    """Create a module directly under a subject (unit optional)."""
    ctx = get_current_access()
    sid = parse_uuid(subject_id, "subject_id")
    subj, _ = resolve_subject_org_id(sid)
    ensure_teacher_can_edit_subject(ctx, subj)

    raw = request.get_json(silent=True) or {}
    payload = ContainerCreate.model_validate(raw)
    unit_id_raw = raw.get("unit_id")
    uid: uuid.UUID | None = None
    if unit_id_raw:
        uid = parse_uuid(str(unit_id_raw), "unit_id")
        unit = db.session.get(Unit, uid)
        if unit is None or unit.subject_id != sid:
            raise AppError("NOT_FOUND", "Unidade não encontrada nesta disciplina.", 404)

    pos_filter = Module.unit_id == uid if uid is not None else Module.unit_id.is_(None)
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Module.position), -1)).where(
                Module.subject_id == sid, pos_filter
            )
        )
        + 1
    )
    mod = Module(
        subject_id=sid,
        unit_id=uid,
        learning_path_id=None,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
        status="published",
        created_by_id=ctx.user_id,
    )
    db.session.add(mod)
    db.session.commit()
    return jsonify(
        {
            "id": str(mod.id),
            "subject_id": str(mod.subject_id),
            "unit_id": str(mod.unit_id) if mod.unit_id else None,
            "learning_path_id": None,
            "title": mod.title,
            "description": mod.description,
            "position": mod.position,
            "status": mod.status,
        }
    ), 201


@content_blp.route("/builder/units/<unit_id>/modules", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_unit_module(unit_id: str):
    """Create a module directly inside an optional unit."""
    ctx = get_current_access()
    uid = parse_uuid(unit_id, "unit_id")
    unit = db.session.get(Unit, uid)
    if unit is None:
        raise AppError("NOT_FOUND", "Unidade não encontrada.", 404)
    subj, _ = resolve_subject_org_id(unit.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    payload = ContainerCreate.model_validate(request.get_json(silent=True) or {})
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Module.position), -1)).where(Module.unit_id == uid)
        )
        + 1
    )
    mod = Module(
        subject_id=unit.subject_id,
        unit_id=uid,
        learning_path_id=None,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
        status="published",
        created_by_id=ctx.user_id,
    )
    db.session.add(mod)
    db.session.commit()
    return jsonify(
        {
            "id": str(mod.id),
            "subject_id": str(mod.subject_id),
            "unit_id": str(mod.unit_id),
            "learning_path_id": None,
            "title": mod.title,
            "description": mod.description,
            "position": mod.position,
            "status": mod.status,
        }
    ), 201


@content_blp.route("/builder/learning-paths/<path_id>/modules", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_module(path_id: str):
    ctx = get_current_access()
    pid = parse_uuid(path_id, "path_id")
    lp = db.session.get(LearningPath, pid)
    if lp is None or lp.subject_id is None:
        raise AppError("NOT_FOUND", "Trilha não encontrada.", 404)
    subj, _ = resolve_subject_org_id(lp.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    payload = ContainerCreate.model_validate(request.get_json(silent=True) or {})
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Module.position), -1)).where(
                Module.learning_path_id == pid
            )
        )
        + 1
    )
    mod = Module(
        subject_id=lp.subject_id,
        unit_id=lp.unit_id,
        learning_path_id=pid,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
        status="published",
        created_by_id=ctx.user_id,
    )
    db.session.add(mod)
    db.session.flush()
    next_item_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(LearningPathItem.position), -1)).where(
                LearningPathItem.learning_path_id == pid
            )
        )
        + 1
    )
    db.session.add(
        LearningPathItem(
            learning_path_id=pid,
            item_type="module",
            module_id=mod.id,
            position=next_item_pos,
        )
    )
    db.session.commit()
    return jsonify(
        {
            "id": str(mod.id),
            "subject_id": str(mod.subject_id),
            "unit_id": str(mod.unit_id) if mod.unit_id else None,
            "learning_path_id": str(mod.learning_path_id),
            "title": mod.title,
            "description": mod.description,
            "position": mod.position,
            "status": mod.status,
        }
    ), 201


@content_blp.route("/builder/modules/<module_id>", methods=["PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_manage_module(module_id: str):
    ctx = get_current_access()
    mid = parse_uuid(module_id, "module_id")
    mod = db.session.get(Module, mid)
    if mod is None:
        raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
    subj, _ = resolve_subject_org_id(mod.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    if request.method == "DELETE":
        lesson_ids = list(
            db.session.scalars(select(Lesson.id).where(Lesson.module_id == mod.id)).all()
        )
        purge_lessons_runtime_refs(lesson_ids)
        db.session.delete(mod)
        db.session.commit()
        return jsonify({"message": "Módulo removido."}), 200

    payload = ModuleUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        mod.title = payload.title.strip()
    if payload.description is not None:
        mod.description = payload.description.strip()
    if payload.emoji is not None:
        mod.emoji = payload.emoji.strip()
    if payload.illustration_key is not None:
        mod.illustration_key = payload.illustration_key.strip()
    if payload.image_url is not None:
        url_clean = payload.image_url.strip()
        if url_clean and not url_clean.lower().startswith(("http://", "https://")):
            raise AppError(
                "VALIDATION_ERROR",
                "URL da imagem do módulo deve iniciar com http:// ou https://.",
                422,
            )
        mod.image_url = url_clean
    db.session.commit()
    return jsonify(
        {
            "id": str(mod.id),
            "title": mod.title,
            "description": mod.description,
            "emoji": mod.emoji,
            "illustration_key": mod.illustration_key,
            "image_url": mod.image_url,
        }
    ), 200


@content_blp.route("/builder/modules/<module_id>/lessons", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_lesson(module_id: str):
    ctx = get_current_access()
    mid = parse_uuid(module_id, "module_id")
    mod = db.session.get(Module, mid)
    if mod is None:
        raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
    subj, org_id = resolve_subject_org_id(mod.subject_id)
    ensure_teacher_can_edit_subject(ctx, subj)

    payload = LessonCreate.model_validate(request.get_json(silent=True) or {})
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Lesson.position), -1)).where(Lesson.module_id == mid)
        )
        + 1
    )
    lesson = Lesson(
        module_id=mid,
        title=payload.title.strip(),
        summary=payload.summary.strip(),
        objective=payload.objective.strip(),
        content_html=payload.content_html,
        estimated_minutes=payload.estimated_minutes,
        position=next_pos,
        status="draft",
        created_by_id=ctx.user_id,
    )
    db.session.add(lesson)
    db.session.flush()
    record_audit_log("builder.lesson_created", "lesson", lesson.id, organization_id=org_id)
    db.session.commit()
    return jsonify(serialize_lesson_author(lesson, include_activities=True)), 201


@content_blp.route("/builder/lessons/<lesson_id>", methods=["GET", "PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_manage_lesson(lesson_id: str):
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.scalar(
        select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == lid)
    )
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subj = resolve_lesson_subject(lesson)
    ensure_teacher_can_edit_subject(ctx, subj)

    if request.method == "GET":
        return jsonify(serialize_lesson_author(lesson, include_activities=True)), 200
    if request.method == "DELETE":
        purge_lessons_runtime_refs([lesson.id])
        db.session.delete(lesson)
        db.session.commit()
        return jsonify({"message": "Lição removida."}), 200

    payload = LessonUpdate.model_validate(request.get_json(silent=True) or {})
    if payload.expected_updated_at is not None and lesson.updated_at is not None:
        exp = (
            payload.expected_updated_at.replace(tzinfo=UTC)
            if payload.expected_updated_at.tzinfo is None
            else payload.expected_updated_at.astimezone(UTC)
        )
        cur = (
            lesson.updated_at.replace(tzinfo=UTC)
            if lesson.updated_at.tzinfo is None
            else lesson.updated_at.astimezone(UTC)
        )
        if cur > exp + timedelta(milliseconds=500):
            raise AppError(
                "VERSION_CONFLICT",
                "Esta lição foi modificada por outro usuário ou em outra aba. "
                "Recarregue para revisar as alterações antes de salvar.",
                409,
                details={"server_updated_at": isoformat_utc(lesson.updated_at)},
            )
    if payload.title is not None:
        lesson.title = payload.title.strip()
    if payload.summary is not None:
        lesson.summary = payload.summary.strip()
    if payload.objective is not None:
        lesson.objective = payload.objective.strip()
    if payload.content_html is not None:
        lesson.content_html = payload.content_html
    if payload.estimated_minutes is not None:
        lesson.estimated_minutes = payload.estimated_minutes
    if payload.difficulty is not None:
        lesson.difficulty = payload.difficulty
    if "xp_reward" in payload.model_fields_set:
        lesson.xp_reward = payload.xp_reward
    if payload.availability is not None:
        lesson.availability = payload.availability
    if "available_from" in payload.model_fields_set:
        lesson.available_from = payload.available_from
    if payload.learning_objectives is not None:
        lesson.learning_objectives = [o.strip() for o in payload.learning_objectives if o.strip()]
    apply_lesson_relations(
        lesson,
        prerequisite_ids=payload.prerequisite_ids,
        competency_ids=payload.competency_ids,
    )
    touch_lesson_content(lesson)
    db.session.commit()
    return jsonify(serialize_lesson_author(lesson, include_activities=True)), 200


@content_blp.route("/builder/lessons/<lesson_id>/activities", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_create_activity(lesson_id: str):
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.get(Lesson, lid)
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
    subj = resolve_lesson_subject(lesson)
    ensure_teacher_can_edit_subject(ctx, subj)

    payload = CreateActivityPayload.model_validate(request.get_json(silent=True) or {})
    v_content, v_key = validate_activity_contract(
        payload.activity_type, payload.content_payload, payload.answer_key
    )
    comp_id = parse_uuid(payload.competency_id, "competency_id") if payload.competency_id else None
    next_pos = (
        db.session.scalar(
            select(func.coalesce(func.max(Activity.position), -1)).where(Activity.lesson_id == lid)
        )
        + 1
    )
    act = Activity(
        lesson_id=lid,
        competency_id=comp_id,
        activity_type=payload.activity_type,
        difficulty=payload.difficulty,
        bloom_level=payload.bloom_level,
        prompt=payload.prompt.strip(),
        instruction=payload.instruction.strip(),
        content_payload=v_content,
        answer_key=v_key,
        explanation=payload.explanation.strip(),
        position=next_pos,
        ai_generated=payload.ai_generated,
        created_by_id=ctx.user_id,
    )
    act.xp_reward = payload.xp_reward if hasattr(payload, "xp_reward") else None
    db.session.add(act)
    touch_lesson_content(lesson)
    db.session.commit()
    return jsonify(serialize_activity_author(act)), 201


@content_blp.route("/builder/activities/<activity_id>", methods=["PATCH", "DELETE"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_manage_activity(activity_id: str):
    ctx = get_current_access()
    aid = parse_uuid(activity_id, "activity_id")
    act = db.session.get(Activity, aid)
    if act is None:
        raise AppError("NOT_FOUND", "Atividade não encontrada.", 404)
    lesson = db.session.get(Lesson, act.lesson_id)
    subj = resolve_lesson_subject(lesson) if lesson else None
    if subj is not None:
        ensure_teacher_can_edit_subject(ctx, subj)
    else:
        ensure_author_for_org(ctx, None)

    if request.method == "DELETE":
        purge_activities_runtime_refs([act.id])
        db.session.delete(act)
        db.session.commit()
        return jsonify({"message": "Atividade removida."}), 200

    payload = ActivityUpdate.model_validate(request.get_json(silent=True) or {})
    new_type = payload.activity_type or act.activity_type
    new_content = (
        payload.content_payload if payload.content_payload is not None else act.content_payload
    )
    new_key = payload.answer_key if payload.answer_key is not None else act.answer_key
    v_content, v_key = validate_activity_contract(new_type, new_content, new_key)

    act.activity_type = new_type
    act.content_payload = v_content
    act.answer_key = v_key
    if payload.competency_id is not None:
        act.competency_id = (
            parse_uuid(payload.competency_id, "competency_id") if payload.competency_id else None
        )
    if payload.difficulty is not None:
        act.difficulty = payload.difficulty
    if payload.bloom_level is not None:
        act.bloom_level = payload.bloom_level
    if payload.prompt is not None:
        act.prompt = payload.prompt.strip()
    if payload.instruction is not None:
        act.instruction = payload.instruction.strip()
    if payload.explanation is not None:
        act.explanation = payload.explanation.strip()
    if "xp_reward" in payload.model_fields_set:
        act.xp_reward = payload.xp_reward
    if lesson is not None:
        touch_lesson_content(lesson)

    db.session.commit()
    return jsonify(serialize_activity_author(act)), 200


@content_blp.route("/builder/reorder", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_reorder():
    ctx = get_current_access()
    payload = ReorderPayload.model_validate(request.get_json(silent=True) or {})
    result = reorder_children(
        entity_type=payload.entity_type,
        parent_id=parse_uuid(payload.parent_id, "parent_id"),
        ordered_ids=[parse_uuid(i, "ordered_ids[]") for i in payload.ordered_ids],
        ctx=ctx,
    )
    return jsonify({"reordered": result}), 200


@content_blp.route("/builder/duplicate", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_duplicate():
    ctx = get_current_access()
    payload = DuplicatePayload.model_validate(request.get_json(silent=True) or {})
    result = duplicate_any(
        payload.entity_type,
        parse_uuid(payload.id, "id"),
        ctx,
        include_content=payload.include_content,
    )
    return jsonify(result), 201


@content_blp.route("/builder/subjects/<subject_id>/export", methods=["GET"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_export_subject(subject_id: str):
    ctx = get_current_access()
    return jsonify(export_subject_bundle(parse_uuid(subject_id, "subject_id"), ctx)), 200


@content_blp.route("/builder/subjects/import", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def builder_import_subject():
    ctx = get_current_access()
    body = request.get_json(silent=True) or {}
    org_id_raw = body.get("organization_id")
    org_id = parse_uuid(org_id_raw, "organization_id") if org_id_raw else None
    if org_id is None and not ctx.is_platform_admin:
        author_orgs = [
            oid for oid, role in ctx.org_roles.items() if role in {"org_admin", "teacher"}
        ]
        if len(author_orgs) == 1:
            org_id = author_orgs[0]
    subject = import_subject_bundle(body, ctx, organization_id=org_id)
    return jsonify(build_subject_tree(subject.id, ctx, author_view=True)), 201


# =============================================================================
# Editorial Workflow Routes: draft -> in_review -> approved -> published -> archived
# =============================================================================


@content_blp.route("/content/<entity_type>/<entity_id>/submit-review", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
def editorial_submit_review(entity_type: str, entity_id: str):
    ctx = get_current_access()
    eid = parse_uuid(entity_id, "entity_id")
    if entity_type == "lesson":
        lesson = db.session.scalar(
            select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == eid)
        )
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        ensure_teacher_can_edit_subject(ctx, subj)
        if not lesson.activities:
            raise AppError(
                "VALIDATION_ERROR",
                "Adicione pelo menos uma atividade antes de enviar para revisão.",
                422,
            )
        lesson.status = "in_review"
        lesson.review_note = ""
        record_audit_log(
            "editorial.submit_review", "lesson", lesson.id, organization_id=subj.organization_id
        )
        db.session.commit()
        return jsonify(serialize_lesson_author(lesson, include_activities=False)), 200

    if entity_type == "subject":
        subj, _ = resolve_subject_org_id(eid)
        ensure_teacher_can_edit_subject(ctx, subj)
        subj.status = "in_review"
        subj.review_note = ""
        db.session.commit()
        return jsonify(serialize_subject_summary(subj)), 200

    raise AppError("INVALID_ENTITY_TYPE", "Tipo editorial não suportado.", 422)


@content_blp.route("/content/<entity_type>/<entity_id>/approve", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def editorial_approve(entity_type: str, entity_id: str):
    ctx = get_current_access()
    eid = parse_uuid(entity_id, "entity_id")
    body = EditorialNotePayload.model_validate(request.get_json(silent=True) or {})

    if entity_type == "lesson":
        lesson = db.session.get(Lesson, eid)
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        if not ctx.can_publish_in_org(subj.organization_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para aprovação editorial.", 403)
        lesson.status = "approved"
        lesson.review_note = body.note.strip()
        lesson.reviewed_by_id = ctx.user_id
        record_audit_log(
            "editorial.approve", "lesson", lesson.id, organization_id=subj.organization_id
        )
        db.session.commit()
        return jsonify(serialize_lesson_author(lesson, include_activities=False)), 200

    if entity_type == "subject":
        subj, org_id = resolve_subject_org_id(eid)
        if not ctx.can_publish_in_org(org_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para aprovação editorial.", 403)
        subj.status = "approved"
        subj.review_note = body.note.strip()
        db.session.commit()
        return jsonify(serialize_subject_summary(subj)), 200

    raise AppError("INVALID_ENTITY_TYPE", "Tipo editorial não suportado.", 422)


@content_blp.route("/content/<entity_type>/<entity_id>/reject", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def editorial_reject(entity_type: str, entity_id: str):
    ctx = get_current_access()
    eid = parse_uuid(entity_id, "entity_id")
    body = EditorialNotePayload.model_validate(request.get_json(silent=True) or {})

    if entity_type == "lesson":
        lesson = db.session.get(Lesson, eid)
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        if not ctx.can_publish_in_org(subj.organization_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para rejeição editorial.", 403)
        lesson.status = "draft"
        lesson.review_note = body.note.strip() or "Ajustes solicitados na revisão."
        lesson.reviewed_by_id = ctx.user_id
        db.session.commit()
        return jsonify(serialize_lesson_author(lesson, include_activities=False)), 200

    if entity_type == "subject":
        subj, org_id = resolve_subject_org_id(eid)
        if not ctx.can_publish_in_org(org_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para rejeição editorial.", 403)
        subj.status = "draft"
        subj.review_note = body.note.strip() or "Ajustes solicitados na revisão."
        db.session.commit()
        return jsonify(serialize_subject_summary(subj)), 200

    raise AppError("INVALID_ENTITY_TYPE", "Tipo editorial não suportado.", 422)


@content_blp.route("/content/<entity_type>/<entity_id>/publish", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def editorial_publish(entity_type: str, entity_id: str):
    ctx = get_current_access()
    eid = parse_uuid(entity_id, "entity_id")

    if entity_type == "lesson":
        lesson = db.session.scalar(
            select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == eid)
        )
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        updated, lv = publish_lesson_snapshot(lesson, ctx)
        return jsonify(
            {
                **serialize_lesson_author(updated, include_activities=False),
                "published_version_id": str(lv.id),
                "version_number": lv.version_number,
            }
        ), 200

    if entity_type == "subject":
        subj, org_id = resolve_subject_org_id(eid)
        if not ctx.can_publish_in_org(org_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para publicar disciplina.", 403)
        subj.status = "published"
        subj.published_at = subj.published_at or utcnow()
        record_audit_log("editorial.publish", "subject", subj.id, organization_id=org_id)
        db.session.commit()
        return jsonify(serialize_subject_summary(subj)), 200

    raise AppError("INVALID_ENTITY_TYPE", "Tipo editorial não suportado.", 422)


@content_blp.route("/content/<entity_type>/<entity_id>/archive", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def editorial_archive(entity_type: str, entity_id: str):
    ctx = get_current_access()
    eid = parse_uuid(entity_id, "entity_id")

    if entity_type == "lesson":
        lesson = db.session.get(Lesson, eid)
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        if not ctx.can_publish_in_org(subj.organization_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para arquivar lição.", 403)
        lesson.status = "archived"
        db.session.commit()
        return jsonify(serialize_lesson_author(lesson, include_activities=False)), 200

    if entity_type == "subject":
        subj, org_id = resolve_subject_org_id(eid)
        if not ctx.can_publish_in_org(org_id):
            raise AppError("FORBIDDEN", "Permissão insuficiente para arquivar disciplina.", 403)
        subj.status = "archived"
        db.session.commit()
        return jsonify(serialize_subject_summary(subj)), 200

    raise AppError("INVALID_ENTITY_TYPE", "Tipo editorial não suportado.", 422)
