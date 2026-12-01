from __future__ import annotations

import re
import uuid
from typing import Any

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import UserAccessContext, record_audit_log
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.content.models import (
    Activity,
    ActivityVersion,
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
from app.modules.content.schemas import validate_activity_contract


def slugify(value: str, prefix: str = "item") -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return cleaned[:110] or f"{prefix}-{uuid.uuid4().hex[:8]}"


def tenant_degree_filter(ctx: UserAccessContext):
    if ctx.is_platform_admin:
        return True
    if ctx.allowed_org_ids:
        return or_(
            DegreeProgram.organization_id.is_(None),
            DegreeProgram.organization_id.in_(ctx.allowed_org_ids),
        )
    return DegreeProgram.organization_id.is_(None)


def subject_visibility_filter(ctx: UserAccessContext):
    if ctx.is_platform_admin:
        return True
    if ctx.allowed_org_ids:
        return or_(
            Subject.organization_id.is_(None),
            Subject.organization_id.in_(ctx.allowed_org_ids),
        )
    return Subject.organization_id.is_(None)


def ensure_author_for_org(ctx: UserAccessContext, org_id: uuid.UUID | None) -> None:
    if not ctx.can_author_in_org(org_id):
        raise AppError(
            "FORBIDDEN",
            "Permissão insuficiente para editar conteúdo neste escopo organizacional.",
            403,
        )


def ensure_teacher_can_edit_subject(ctx: UserAccessContext, subject: Subject) -> None:
    """Enforces org scope AND explicit teacher binding (SubjectTeacher / DegreeProgramTeacher)."""
    ensure_author_for_org(ctx, subject.organization_id)
    if ctx.can_publish_in_org(subject.organization_id):
        return
    if subject.created_by_id == ctx.user_id:
        return
    from app.modules.content.models import DegreeProgramTeacher, SubjectTeacher

    subj_teachers = set(
        db.session.scalars(
            select(SubjectTeacher.user_id).where(SubjectTeacher.subject_id == subject.id)
        ).all()
    )
    course_teachers: set[uuid.UUID] = set()
    if subject.degree_program_id is not None:
        course_teachers = set(
            db.session.scalars(
                select(DegreeProgramTeacher.user_id).where(
                    DegreeProgramTeacher.degree_program_id == subject.degree_program_id
                )
            ).all()
        )
    explicitly_assigned = subj_teachers | course_teachers
    if explicitly_assigned and ctx.user_id not in explicitly_assigned:
        raise AppError(
            "FORBIDDEN",
            "Apenas professores vinculados a este curso/disciplina ou admins podem editá-lo.",
            403,
        )


def purge_activities_runtime_refs(activity_ids: list[uuid.UUID]) -> None:
    """Remove dependent runtime rows referencing Activity/ActivityVersion before deletion."""
    if not activity_ids:
        return
    from app.modules.adaptive.models import ReviewItem
    from app.modules.learning.models import Attempt

    av_ids = list(
        db.session.scalars(
            select(ActivityVersion.id).where(ActivityVersion.activity_id.in_(activity_ids))
        ).all()
    )
    if av_ids:
        db.session.execute(delete(ReviewItem).where(ReviewItem.activity_version_id.in_(av_ids)))
        db.session.execute(delete(Attempt).where(Attempt.activity_version_id.in_(av_ids)))
    db.session.execute(delete(ReviewItem).where(ReviewItem.activity_id.in_(activity_ids)))
    db.session.execute(delete(Attempt).where(Attempt.activity_id.in_(activity_ids)))
    if av_ids:
        db.session.execute(delete(ActivityVersion).where(ActivityVersion.id.in_(av_ids)))
    db.session.flush()


def purge_lessons_runtime_refs(lesson_ids: list[uuid.UUID]) -> None:
    """Remove dependent runtime rows referencing Lesson/LessonVersion before deletion."""
    if not lesson_ids:
        return
    from app.modules.learning.models import LessonSession, ProgressRecord

    act_ids = list(
        db.session.scalars(select(Activity.id).where(Activity.lesson_id.in_(lesson_ids))).all()
    )
    purge_activities_runtime_refs(act_ids)

    lv_ids = list(
        db.session.scalars(
            select(LessonVersion.id).where(LessonVersion.lesson_id.in_(lesson_ids))
        ).all()
    )
    db.session.execute(delete(ProgressRecord).where(ProgressRecord.lesson_id.in_(lesson_ids)))
    if lv_ids:
        db.session.execute(delete(LessonSession).where(LessonSession.lesson_version_id.in_(lv_ids)))
    db.session.execute(delete(LessonSession).where(LessonSession.lesson_id.in_(lesson_ids)))
    if lv_ids:
        db.session.execute(
            delete(ActivityVersion).where(ActivityVersion.lesson_version_id.in_(lv_ids))
        )
        db.session.execute(delete(LessonVersion).where(LessonVersion.id.in_(lv_ids)))
    db.session.flush()


def resolve_subject_org_id(subject_id: uuid.UUID) -> tuple[Subject, uuid.UUID | None]:
    subject = db.session.get(Subject, subject_id)
    if subject is None:
        raise AppError("NOT_FOUND", "Disciplina não encontrada.", 404)
    return subject, subject.organization_id


def resolve_lesson_subject(lesson: Lesson) -> Subject:
    mod = db.session.get(Module, lesson.module_id)
    subj = db.session.get(Subject, mod.subject_id) if mod else None
    if subj is None:
        raise AppError("NOT_FOUND", "Disciplina da lição não encontrada.", 404)
    return subj


def sanitize_activity_for_student(
    *,
    activity_id: str,
    activity_version_id: str | None,
    activity_type: str,
    difficulty: str,
    bloom_level: str,
    prompt: str,
    instruction: str,
    content_payload: dict[str, Any],
    competency_id: str | None,
    position: int,
) -> dict[str, Any]:
    """Strictly omits answer_key and spoiler explanation for student consumption."""
    payload = dict(content_payload)
    if activity_type == "ordering" and "items" in payload:
        items = list(payload["items"])
        items.sort(key=lambda item: f"{activity_id}:{item['id']}"[::-1])
        payload["items"] = items
    elif activity_type == "matching" and "right_items" in payload:
        right = list(payload["right_items"])
        right.sort(key=lambda item: f"{activity_id}:{item['id']}"[::-1])
        payload["right_items"] = right

    return {
        "id": activity_id,
        "activity_version_id": activity_version_id,
        "activity_type": activity_type,
        "difficulty": difficulty,
        "bloom_level": bloom_level,
        "prompt": prompt,
        "instruction": instruction,
        "content_payload": payload,
        "competency_id": competency_id,
        "position": position,
    }


def serialize_subject_summary(subject: Subject) -> dict[str, Any]:
    return {
        "id": str(subject.id),
        "organization_id": str(subject.organization_id) if subject.organization_id else None,
        "degree_program_id": (
            str(subject.degree_program_id) if subject.degree_program_id else None
        ),
        "title": subject.title,
        "slug": subject.slug,
        "code": subject.code,
        "description": subject.description,
        "icon": subject.icon,
        "accent_color": subject.accent_color,
        "image_url": subject.image_url,
        "license_type": subject.license_type,
        "is_reusable": subject.is_reusable,
        "status": subject.status,
        "review_note": subject.review_note,
        "published_at": isoformat_utc(subject.published_at),
        "created_at": isoformat_utc(subject.created_at),
        "updated_at": isoformat_utc(subject.updated_at),
    }


def serialize_activity_author(act: Activity) -> dict[str, Any]:
    return {
        "id": str(act.id),
        "lesson_id": str(act.lesson_id),
        "competency_id": str(act.competency_id) if act.competency_id else None,
        "activity_type": act.activity_type,
        "difficulty": act.difficulty,
        "bloom_level": act.bloom_level,
        "prompt": act.prompt,
        "instruction": act.instruction,
        "content_payload": act.content_payload,
        "answer_key": act.answer_key,
        "explanation": act.explanation,
        "position": act.position,
        "xp_reward": act.xp_reward,
        "ai_generated": act.ai_generated,
        "updated_at": isoformat_utc(act.updated_at),
    }


def serialize_lesson_author(lesson: Lesson, include_activities: bool = True) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": str(lesson.id),
        "module_id": str(lesson.module_id),
        "title": lesson.title,
        "summary": lesson.summary,
        "objective": lesson.objective,
        "content_html": lesson.content_html,
        "estimated_minutes": lesson.estimated_minutes,
        "position": lesson.position,
        "status": lesson.status,
        "review_note": lesson.review_note,
        "version_number": lesson.version_number,
        "published_version_id": (
            str(lesson.published_version_id) if lesson.published_version_id else None
        ),
        "ai_generated": lesson.ai_generated,
        "difficulty": lesson.difficulty,
        "xp_reward": lesson.xp_reward,
        "availability": lesson.availability,
        "available_from": isoformat_utc(lesson.available_from),
        "learning_objectives": list(lesson.learning_objectives or []),
        "prerequisite_ids": [str(i) for i in lesson.prerequisite_ids],
        "competency_ids": [str(i) for i in lesson.competency_ids],
        "has_unpublished_changes": has_unpublished_changes(lesson),
        "published_at": isoformat_utc(lesson.published_at),
        "updated_at": isoformat_utc(lesson.updated_at),
    }
    if include_activities:
        data["activities"] = [
            serialize_activity_author(a)
            for a in sorted(lesson.activities, key=lambda x: x.position)
        ]
    return data


def has_unpublished_changes(lesson: Lesson) -> bool:
    if lesson.published_at is None or lesson.status != "published":
        return False
    changed = lesson.content_changed_at
    published = lesson.published_at
    if changed is None:
        return False
    return changed > published


def _html_has_text(html: str) -> bool:
    import re as _re

    if not html:
        return False
    if _re.search(r"<(img|iframe|table|pre|hr)\b", html, flags=_re.IGNORECASE):
        return True
    return bool(_re.sub(r"<[^>]+>", "", html).strip())


def serialize_lesson_summary(lesson: Lesson) -> dict[str, Any]:
    """Lightweight lesson payload for the Studio tree (no HTML body, no answer keys)."""
    return {
        "id": str(lesson.id),
        "module_id": str(lesson.module_id),
        "title": lesson.title,
        "summary": lesson.summary,
        "estimated_minutes": lesson.estimated_minutes,
        "position": lesson.position,
        "status": lesson.status,
        "version_number": lesson.version_number,
        "ai_generated": lesson.ai_generated,
        "difficulty": lesson.difficulty,
        "availability": lesson.availability,
        "activity_count": len(lesson.activities),
        "has_content": _html_has_text(lesson.content_html),
        "has_objective": bool((lesson.objective or "").strip()),
        "has_unpublished_changes": has_unpublished_changes(lesson),
        "updated_at": isoformat_utc(lesson.updated_at),
    }


def _serialize_module_for_tree(
    mod: Module,
    ctx: UserAccessContext,
    *,
    author_view: bool,
    light: bool,
    completed_ids: set[uuid.UUID],
    trail_ref_counts: dict[uuid.UUID, int],
) -> dict[str, Any] | None:
    lessons_out = []
    for ls in sorted(mod.lessons, key=lambda x: x.position):
        if not author_view and ls.status != "published":
            continue
        if author_view and light:
            item = serialize_lesson_summary(ls)
            item["trail_count"] = trail_ref_counts.get(ls.id, 0)
            lessons_out.append(item)
        elif author_view:
            item = serialize_lesson_author(ls, include_activities=True)
            item["trail_count"] = trail_ref_counts.get(ls.id, 0)
            lessons_out.append(item)
        else:
            lessons_out.append(
                {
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
            )
    if not author_view and not lessons_out:
        return None
    return {
        "id": str(mod.id),
        "subject_id": str(mod.subject_id),
        "unit_id": str(mod.unit_id) if mod.unit_id else None,
        "learning_path_id": str(mod.learning_path_id) if mod.learning_path_id else None,
        "title": mod.title,
        "description": mod.description,
        "emoji": mod.emoji,
        "illustration_key": mod.illustration_key,
        "image_url": mod.image_url,
        "position": mod.position,
        "status": mod.status,
        "lessons": lessons_out,
    }


def build_subject_tree(
    subject_id: uuid.UUID,
    ctx: UserAccessContext,
    *,
    author_view: bool,
    light: bool = False,
) -> dict[str, Any]:
    subject = db.session.scalar(
        select(Subject)
        .options(
            selectinload(Subject.competencies),
            selectinload(Subject.units)
            .selectinload(Unit.modules)
            .selectinload(Module.lessons)
            .selectinload(Lesson.activities),
            selectinload(Subject.units)
            .selectinload(Unit.learning_paths)
            .selectinload(LearningPath.modules)
            .selectinload(Module.lessons)
            .selectinload(Lesson.activities),
            selectinload(Subject.modules)
            .selectinload(Module.lessons)
            .selectinload(Lesson.activities),
            selectinload(Subject.learning_paths).selectinload(LearningPath.items),
        )
        .where(Subject.id == subject_id)
    )
    if subject is None:
        raise AppError("NOT_FOUND", "Disciplina não encontrada.", 404)

    if author_view:
        ensure_author_for_org(ctx, subject.organization_id)
    else:
        if not ctx.can_view_org(subject.organization_id):
            raise AppError("FORBIDDEN", "Acesso negado a esta disciplina.", 403)
        if subject.status != "published":
            raise AppError("NOT_FOUND", "Disciplina não publicada.", 404)

    completed_ids: set[uuid.UUID] = set()
    if not author_view:
        completed_ids = completed_lesson_ids(ctx.user_id)

    trail_ref_counts: dict[uuid.UUID, int] = {}
    if author_view:
        for lid, cnt in db.session.execute(
            select(LearningPathItem.lesson_id, func.count(LearningPathItem.id))
            .where(LearningPathItem.lesson_id.is_not(None))
            .group_by(LearningPathItem.lesson_id)
        ).all():
            if lid is not None:
                trail_ref_counts[lid] = int(cnt)

    units_out = []
    for unit in sorted(subject.units, key=lambda u: u.position):
        # Canonical modules directly under this optional unit
        unit_modules_out = []
        for mod in sorted(unit.modules, key=lambda m: m.position):
            m_ser = _serialize_module_for_tree(
                mod,
                ctx,
                author_view=author_view,
                light=light,
                completed_ids=completed_ids,
                trail_ref_counts=trail_ref_counts,
            )
            if m_ser is not None:
                unit_modules_out.append(m_ser)

        # Legacy learning_paths under unit kept for backward compatibility
        paths_out = []
        for path in sorted(unit.learning_paths, key=lambda p: p.position):
            if not author_view and path.status == "archived":
                continue
            path_mods_out = []
            for mod in sorted(path.modules, key=lambda m: m.position):
                m_ser = _serialize_module_for_tree(
                    mod,
                    ctx,
                    author_view=author_view,
                    light=light,
                    completed_ids=completed_ids,
                    trail_ref_counts=trail_ref_counts,
                )
                if m_ser is not None:
                    path_mods_out.append(m_ser)
            if not author_view and not path_mods_out:
                continue
            paths_out.append(
                {
                    "id": str(path.id),
                    "unit_id": str(path.unit_id) if path.unit_id else None,
                    "subject_id": str(path.subject_id) if path.subject_id else None,
                    "title": path.title,
                    "description": path.description,
                    "position": path.position,
                    "status": path.status,
                    "modules": path_mods_out,
                }
            )

        if not author_view and not unit_modules_out and not paths_out:
            continue

        units_out.append(
            {
                "id": str(unit.id),
                "subject_id": str(unit.subject_id),
                "title": unit.title,
                "description": unit.description,
                "position": unit.position,
                "status": unit.status,
                "modules": unit_modules_out,
                "learning_paths": paths_out,
            }
        )

    # Direct root modules (unit_id IS NULL)
    root_modules_out = []
    for mod in sorted((m for m in subject.modules if m.unit_id is None), key=lambda m: m.position):
        m_ser = _serialize_module_for_tree(
            mod,
            ctx,
            author_view=author_view,
            light=light,
            completed_ids=completed_ids,
            trail_ref_counts=trail_ref_counts,
        )
        if m_ser is not None:
            root_modules_out.append(m_ser)

    # Independent learning trails scoped to this subject
    trails_out = []
    for lp in sorted(subject.learning_paths, key=lambda p: p.position):
        if not author_view and lp.status != "published":
            continue
        trails_out.append(
            {
                "id": str(lp.id),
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
            }
        )

    return {
        **serialize_subject_summary(subject),
        "competencies": [
            {
                "id": str(c.id),
                "code": c.code,
                "name": c.name,
                "description": c.description,
                "bloom_level": c.bloom_level,
            }
            for c in subject.competencies
        ],
        "units": units_out,
        "modules": root_modules_out,
        "trails": trails_out,
    }


def completed_lesson_ids(user_id: uuid.UUID) -> set[uuid.UUID]:
    from app.modules.learning.models import ProgressRecord

    rows = db.session.scalars(
        select(ProgressRecord.lesson_id).where(
            ProgressRecord.user_id == user_id, ProgressRecord.status == "completed"
        )
    ).all()
    return set(rows)


def lesson_lock_state(
    lesson: Lesson, ctx: UserAccessContext, completed_ids: set[uuid.UUID]
) -> dict[str, Any]:
    """Returns {locked, lock_reason} for a student; authors are never locked."""
    if lesson.availability == "hidden":
        return {"locked": True, "lock_reason": "unavailable"}
    if (
        lesson.availability == "scheduled"
        and lesson.available_from is not None
        and lesson.available_from > utcnow()
    ):
        return {"locked": True, "lock_reason": "scheduled"}
    missing = [pid for pid in lesson.prerequisite_ids if pid not in completed_ids]
    if missing:
        return {"locked": True, "lock_reason": "prerequisites"}
    return {"locked": False, "lock_reason": None}


def assert_lesson_unlocked(lesson: Lesson, ctx: UserAccessContext) -> None:
    if ctx.can_author_in_org(resolve_lesson_subject(lesson).organization_id):
        return
    state = lesson_lock_state(lesson, ctx, completed_lesson_ids(ctx.user_id))
    if state["locked"]:
        messages = {
            "unavailable": "Esta lição não está disponível no momento.",
            "scheduled": "Esta lição será liberada em breve.",
            "prerequisites": "Conclua os pré-requisitos desta lição para liberá-la.",
        }
        raise AppError("LESSON_LOCKED", messages.get(state["lock_reason"], "Lição bloqueada."), 403)


def serialize_student_lesson(lesson: Lesson, version: LessonVersion) -> dict[str, Any]:
    return {
        "id": str(lesson.id),
        "module_id": str(lesson.module_id),
        "lesson_version_id": str(version.id),
        "version_number": version.version_number,
        "title": version.title,
        "summary": version.summary,
        "objective": version.objective,
        "content_html": version.content_html,
        "estimated_minutes": version.estimated_minutes,
        "difficulty": lesson.difficulty,
        "preview": False,
        "activities": [
            sanitize_activity_for_student(
                activity_id=str(av.activity_id),
                activity_version_id=str(av.id),
                activity_type=av.activity_type,
                difficulty=av.difficulty,
                bloom_level=av.bloom_level,
                prompt=av.prompt,
                instruction=av.instruction,
                content_payload=av.content_payload,
                competency_id=str(av.competency_id) if av.competency_id else None,
                position=av.position,
            )
            for av in sorted(version.activity_versions, key=lambda x: x.position)
        ],
    }


def validate_lesson_for_publish(lesson: Lesson) -> tuple[list[str], list[str]]:
    """Return (blocking_issues, editorial_warnings) for a lesson before publishing."""
    issues: list[str] = []
    warnings: list[str] = []

    if len((lesson.title or "").strip()) < 2:
        issues.append("Informe um título válido para a lição (mínimo de 2 caracteres).")
    if (lesson.estimated_minutes or 0) <= 0:
        issues.append("Defina um tempo estimado maior que 0 minutos.")
    if not lesson.activities:
        issues.append("Adicione pelo menos 1 atividade interativa antes de publicar.")
    else:
        for idx, act in enumerate(sorted(lesson.activities, key=lambda x: x.position), start=1):
            if not (act.prompt or "").strip():
                issues.append(f"Atividade {idx}: informe o enunciado da questão.")
            try:
                validate_activity_contract(act.activity_type, act.content_payload, act.answer_key)
            except AppError as err:
                issues.append(f"Atividade {idx}: {err.message}")

    if not _html_has_text(lesson.content_html):
        warnings.append("A lição ainda não possui conteúdo teórico/blocos no editor.")
    if not (lesson.objective or "").strip():
        warnings.append("Defina um objetivo pedagógico principal para orientar o estudante.")

    return issues, warnings


def publish_lesson_snapshot(lesson: Lesson, ctx: UserAccessContext) -> tuple[Lesson, LessonVersion]:
    subject = resolve_lesson_subject(lesson)
    if not ctx.can_publish_in_org(subject.organization_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para publicar lições.", 403)

    issues, warnings = validate_lesson_for_publish(lesson)
    if issues:
        raise AppError(
            "VALIDATION_ERROR",
            issues[0],
            422,
            details={"issues": issues, "warnings": warnings},
        )

    has_ai = lesson.ai_generated or any(a.ai_generated for a in lesson.activities)
    if has_ai and lesson.status != "approved" and not ctx.is_platform_admin:
        raise AppError(
            "AI_REVIEW_REQUIRED",
            "Conteúdo gerado por IA requer aprovação editorial antes da publicação.",
            409,
        )
    if lesson.status not in {"approved", "published"} and not ctx.is_platform_admin:
        raise AppError(
            "REVIEW_REQUIRED",
            "Envie a lição para revisão e aprovação antes de publicar.",
            409,
        )

    next_ver = (
        db.session.scalar(
            select(func.coalesce(func.max(LessonVersion.version_number), 0)).where(
                LessonVersion.lesson_id == lesson.id
            )
        )
        or 0
    ) + 1

    lv = LessonVersion(
        lesson_id=lesson.id,
        version_number=next_ver,
        title=lesson.title,
        summary=lesson.summary,
        objective=lesson.objective,
        content_html=lesson.content_html,
        estimated_minutes=lesson.estimated_minutes,
        published_by_id=ctx.user_id,
    )
    db.session.add(lv)
    db.session.flush()

    for pos, act in enumerate(sorted(lesson.activities, key=lambda x: x.position)):
        db.session.add(
            ActivityVersion(
                activity_id=act.id,
                lesson_version_id=lv.id,
                competency_id=act.competency_id,
                version_number=next_ver,
                activity_type=act.activity_type,
                difficulty=act.difficulty,
                bloom_level=act.bloom_level,
                prompt=act.prompt,
                instruction=act.instruction,
                content_payload=dict(act.content_payload),
                answer_key=dict(act.answer_key),
                explanation=act.explanation,
                position=pos,
                xp_reward=act.xp_reward,
            )
        )

    lesson.status = "published"
    lesson.version_number = next_ver
    lesson.published_version_id = lv.id
    lesson.published_at = utcnow()
    lesson.reviewed_by_id = lesson.reviewed_by_id or ctx.user_id

    record_audit_log(
        "content.lesson_published",
        "lesson",
        lesson.id,
        actor_user_id=ctx.user_id,
        organization_id=subject.organization_id,
        metadata={"version_number": next_ver, "lesson_version_id": str(lv.id)},
    )
    db.session.commit()
    return lesson, lv


def reorder_children(
    *,
    entity_type: str,
    parent_id: uuid.UUID,
    ordered_ids: list[uuid.UUID],
    ctx: UserAccessContext,
) -> list[dict[str, Any]]:
    org_id: uuid.UUID | None = None
    extra_filters: list[Any] = []
    if entity_type == "unit":
        parent = db.session.get(Subject, parent_id)
        if parent is None:
            raise AppError("NOT_FOUND", "Disciplina não encontrada.", 404)
        org_id = parent.organization_id
        model, col = Unit, Unit.subject_id
    elif entity_type == "learning_path":
        parent = db.session.get(Subject, parent_id)
        if parent is not None:
            org_id = parent.organization_id
            model, col = LearningPath, LearningPath.subject_id
        else:
            unit_parent = db.session.get(Unit, parent_id)
            if unit_parent is None:
                raise AppError("NOT_FOUND", "Container de trilhas não encontrado.", 404)
            _, org_id = resolve_subject_org_id(unit_parent.subject_id)
            model, col = LearningPath, LearningPath.unit_id
    elif entity_type == "module":
        unit_parent = db.session.get(Unit, parent_id)
        if unit_parent is not None:
            _, org_id = resolve_subject_org_id(unit_parent.subject_id)
            model, col = Module, Module.unit_id
        else:
            subj_parent = db.session.get(Subject, parent_id)
            if subj_parent is not None:
                org_id = subj_parent.organization_id
                model, col = Module, Module.subject_id
                extra_filters.append(Module.unit_id.is_(None))
            else:
                lp_parent = db.session.get(LearningPath, parent_id)
                if lp_parent is None:
                    raise AppError("NOT_FOUND", "Container de módulos não encontrado.", 404)
                _, org_id = (
                    resolve_subject_org_id(lp_parent.subject_id)
                    if lp_parent.subject_id
                    else (None, lp_parent.organization_id)
                )
                model, col = Module, Module.learning_path_id
    elif entity_type == "lesson":
        parent = db.session.get(Module, parent_id)
        if parent is None:
            raise AppError("NOT_FOUND", "Módulo não encontrado.", 404)
        _, org_id = resolve_subject_org_id(parent.subject_id)
        model, col = Lesson, Lesson.module_id
    elif entity_type == "activity":
        parent = db.session.get(Lesson, parent_id)
        if parent is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        org_id = resolve_lesson_subject(parent).organization_id
        model, col = Activity, Activity.lesson_id
    else:
        raise AppError("INVALID_ENTITY_TYPE", "Tipo inválido para reordenação.", 422)

    ensure_author_for_org(ctx, org_id)

    children = db.session.scalars(select(model).where(col == parent_id, *extra_filters)).all()
    by_id = {c.id: c for c in children}
    if set(ordered_ids) != set(by_id.keys()) or len(ordered_ids) != len(by_id):
        raise AppError(
            "REORDER_MISMATCH",
            "ordered_ids deve conter exatamente todos os itens filhos do container.",
            422,
        )

    out = []
    for idx, item_id in enumerate(ordered_ids):
        by_id[item_id].position = idx
        out.append({"id": str(item_id), "position": idx})

    record_audit_log(
        "content.reordered",
        entity_type,
        parent_id,
        actor_user_id=ctx.user_id,
        organization_id=org_id,
        metadata={"count": len(ordered_ids)},
    )
    db.session.commit()
    return out


def duplicate_entity(
    entity_type: str, entity_id: uuid.UUID, ctx: UserAccessContext
) -> dict[str, Any]:
    if entity_type == "lesson":
        lesson = db.session.scalar(
            select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == entity_id)
        )
        if lesson is None:
            raise AppError("NOT_FOUND", "Lição não encontrada.", 404)
        subj = resolve_lesson_subject(lesson)
        ensure_author_for_org(ctx, subj.organization_id)
        max_pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Lesson.position), -1)).where(
                    Lesson.module_id == lesson.module_id
                )
            )
            + 1
        )
        clone = Lesson(
            module_id=lesson.module_id,
            title=f"{lesson.title} (Cópia)",
            summary=lesson.summary,
            objective=lesson.objective,
            content_html=lesson.content_html,
            estimated_minutes=lesson.estimated_minutes,
            position=max_pos,
            status="draft",
            created_by_id=ctx.user_id,
        )
        db.session.add(clone)
        db.session.flush()
        for act in sorted(lesson.activities, key=lambda x: x.position):
            db.session.add(
                Activity(
                    lesson_id=clone.id,
                    competency_id=act.competency_id,
                    activity_type=act.activity_type,
                    difficulty=act.difficulty,
                    bloom_level=act.bloom_level,
                    prompt=act.prompt,
                    instruction=act.instruction,
                    content_payload=dict(act.content_payload),
                    answer_key=dict(act.answer_key),
                    explanation=act.explanation,
                    position=act.position,
                    ai_generated=act.ai_generated,
                    created_by_id=ctx.user_id,
                )
            )
        db.session.commit()
        refreshed = db.session.scalar(
            select(Lesson).options(selectinload(Lesson.activities)).where(Lesson.id == clone.id)
        )
        return serialize_lesson_author(refreshed or clone, include_activities=True)

    if entity_type == "subject":
        bundle = export_subject_bundle(entity_id, ctx)
        bundle["subject"]["title"] = f"{bundle['subject']['title']} (Cópia)"
        subj = db.session.get(Subject, entity_id)
        org_id = subj.organization_id if subj else None
        imported = import_subject_bundle(bundle, ctx, organization_id=org_id)
        return build_subject_tree(imported.id, ctx, author_view=True)

    raise AppError("INVALID_ENTITY_TYPE", "Duplicação suportada para 'subject' e 'lesson'.", 422)


def export_subject_bundle(subject_id: uuid.UUID, ctx: UserAccessContext) -> dict[str, Any]:
    tree = build_subject_tree(subject_id, ctx, author_view=True)
    return {
        "schema_version": "1.0",
        "exported_at": isoformat_utc(utcnow()),
        "subject": tree,
    }


def import_subject_bundle(
    bundle: dict[str, Any],
    ctx: UserAccessContext,
    organization_id: uuid.UUID | None = None,
) -> Subject:
    ensure_author_for_org(ctx, organization_id)
    subj_data = bundle.get("subject") if "subject" in bundle else bundle
    if not isinstance(subj_data, dict) or not subj_data.get("title"):
        raise AppError("INVALID_IMPORT", "Bundle JSON inválido: 'title' obrigatório.", 422)

    title = str(subj_data["title"]).strip()
    subject = Subject(
        organization_id=organization_id,
        title=title[:180],
        slug=f"{slugify(title, 'subject')}-{uuid.uuid4().hex[:6]}",
        code=str(subj_data.get("code", ""))[:60],
        description=str(subj_data.get("description", "")),
        icon=str(subj_data.get("icon", "book-open"))[:60],
        accent_color=str(subj_data.get("accent_color", "#58CC02"))[:20],
        license_type=str(subj_data.get("license_type", "institutional"))[:40],
        is_reusable=bool(subj_data.get("is_reusable", False)),
        status="draft",
        created_by_id=ctx.user_id,
    )
    db.session.add(subject)
    db.session.flush()

    comp_map: dict[str, Competency] = {}
    for c_data in subj_data.get("competencies", []):
        c_code = str(c_data.get("code") or f"C{len(comp_map) + 1}")[:60]
        comp = Competency(
            organization_id=organization_id,
            subject_id=subject.id,
            code=c_code,
            name=str(c_data.get("name", c_code))[:180],
            description=str(c_data.get("description", "")),
            bloom_level=str(c_data.get("bloom_level", "understand"))[:30],
        )
        db.session.add(comp)
        db.session.flush()
        if c_data.get("id"):
            comp_map[str(c_data["id"])] = comp
        comp_map[c_code] = comp

    def _import_module(
        m_data: dict[str, Any],
        *,
        m_idx: int,
        unit_id: uuid.UUID | None,
        lp_id: uuid.UUID | None,
    ) -> Module:
        mod = Module(
            subject_id=subject.id,
            unit_id=unit_id,
            learning_path_id=lp_id,
            title=str(m_data.get("title", f"Módulo {m_idx + 1}"))[:180],
            description=str(m_data.get("description", "")),
            position=m_idx,
            status="draft",
            created_by_id=ctx.user_id,
        )
        db.session.add(mod)
        db.session.flush()

        for l_idx, l_data in enumerate(m_data.get("lessons", [])):
            lesson = Lesson(
                module_id=mod.id,
                title=str(l_data.get("title", f"Lição {l_idx + 1}"))[:200],
                summary=str(l_data.get("summary", "")),
                objective=str(l_data.get("objective", "")),
                content_html=str(l_data.get("content_html", "")),
                estimated_minutes=int(l_data.get("estimated_minutes", 5)),
                position=l_idx,
                status="draft",
                created_by_id=ctx.user_id,
            )
            db.session.add(lesson)
            db.session.flush()

            for a_idx, a_data in enumerate(l_data.get("activities", [])):
                v_content, v_key = validate_activity_contract(
                    a_data["activity_type"],
                    a_data["content_payload"],
                    a_data["answer_key"],
                )
                comp_ref = a_data.get("competency_id") or a_data.get("competency_code")
                comp_obj = comp_map.get(str(comp_ref)) if comp_ref else None
                db.session.add(
                    Activity(
                        lesson_id=lesson.id,
                        competency_id=comp_obj.id if comp_obj else None,
                        activity_type=a_data["activity_type"],
                        difficulty=str(a_data.get("difficulty", "medium")),
                        bloom_level=str(a_data.get("bloom_level", "understand")),
                        prompt=str(a_data["prompt"]),
                        instruction=str(a_data.get("instruction", "")),
                        content_payload=v_content,
                        answer_key=v_key,
                        explanation=str(a_data.get("explanation", "")),
                        position=a_idx,
                        ai_generated=bool(a_data.get("ai_generated", False)),
                        created_by_id=ctx.user_id,
                    )
                )
        return mod

    for u_idx, u_data in enumerate(subj_data.get("units", [])):
        unit = Unit(
            subject_id=subject.id,
            title=str(u_data.get("title", f"Unidade {u_idx + 1}"))[:180],
            description=str(u_data.get("description", "")),
            position=u_idx,
            status="draft",
            created_by_id=ctx.user_id,
        )
        db.session.add(unit)
        db.session.flush()

        # New flexible format: modules directly inside unit
        direct_unit_mods = u_data.get("modules", [])
        if direct_unit_mods:
            for m_idx, m_data in enumerate(direct_unit_mods):
                _import_module(m_data, m_idx=m_idx, unit_id=unit.id, lp_id=None)
        else:
            # Legacy v1.0 format: units -> learning_paths -> modules
            for p_idx, p_data in enumerate(u_data.get("learning_paths", [])):
                lp = LearningPath(
                    organization_id=organization_id,
                    unit_id=unit.id,
                    subject_id=subject.id,
                    title=str(p_data.get("title", f"Trilha {p_idx + 1}"))[:180],
                    description=str(p_data.get("description", "")),
                    position=p_idx,
                    status="draft",
                    created_by_id=ctx.user_id,
                )
                db.session.add(lp)
                db.session.flush()

                for m_idx, m_data in enumerate(p_data.get("modules", [])):
                    mod = _import_module(m_data, m_idx=m_idx, unit_id=unit.id, lp_id=lp.id)
                    db.session.add(
                        LearningPathItem(
                            learning_path_id=lp.id,
                            item_type="module",
                            module_id=mod.id,
                            position=m_idx,
                        )
                    )

    # Root direct modules (no unit)
    for m_idx, m_data in enumerate(subj_data.get("modules", [])):
        _import_module(m_data, m_idx=m_idx, unit_id=None, lp_id=None)

    record_audit_log(
        "content.subject_imported",
        "subject",
        subject.id,
        actor_user_id=ctx.user_id,
        organization_id=organization_id,
        metadata={"title": subject.title},
    )
    db.session.commit()
    return subject
