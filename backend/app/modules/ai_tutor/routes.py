from __future__ import annotations

from datetime import timedelta
from typing import Literal

from flask import current_app, jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.errors import AppError
from app.core.security import (
    get_current_access,
    parse_uuid,
    record_audit_log,
    require_auth,
    require_roles,
)
from app.core.time import utcnow
from app.extensions import db, limiter
from app.modules.ai_tutor.models import AIInteraction
from app.modules.ai_tutor.providers import get_ai_provider
from app.modules.content.models import Activity, ActivityVersion, Lesson, LessonVersion
from app.modules.content.schemas import validate_activity_contract
from app.modules.content.service import (
    ensure_author_for_org,
    resolve_lesson_subject,
    serialize_activity_author,
)
from app.modules.learning.models import Attempt

ai_blp = Blueprint(
    "ai_tutor",
    __name__,
    url_prefix="/api/v1/ai",
    description="Supervised AI Tutor & Author Draft Assistance with usage accounting",
)


class ExplainErrorRequest(BaseModel):
    attempt_id: str
    student_question: str = Field(default="", max_length=500)


class SuggestActivitiesRequest(BaseModel):
    lesson_id: str
    topic: str = Field(default="", max_length=300)
    activity_type: Literal["multiple_choice", "true_false", "flashcard"] = "multiple_choice"
    count: int = Field(default=2, ge=1, le=3)
    save_as_drafts: bool = False


def _enforce_daily_quota(user_id) -> None:
    limit = int(current_app.config.get("AI_DAILY_USER_LIMIT", 50))
    since = utcnow() - timedelta(hours=24)
    used = (
        db.session.scalar(
            select(func.count(AIInteraction.id)).where(
                AIInteraction.user_id == user_id,
                AIInteraction.created_at >= since,
            )
        )
        or 0
    )
    if used >= limit:
        raise AppError(
            "AI_QUOTA_EXCEEDED",
            "Limite diário de uso do assistente de IA atingido.",
            429,
        )


@ai_blp.route("/explain-error", methods=["POST"])
@require_auth
@limiter.limit("20 per minute")
def ai_explain_error():
    """RF-070/073/074: Context-grounded error explanation scoped to user's own attempt."""
    ctx = get_current_access()
    _enforce_daily_quota(ctx.user_id)

    payload = ExplainErrorRequest.model_validate(request.get_json(silent=True) or {})
    aid = parse_uuid(payload.attempt_id, "attempt_id")

    # Strict isolation: student can ONLY request AI explanation for their OWN attempt!
    attempt = db.session.scalar(
        select(Attempt).where(Attempt.id == aid, Attempt.user_id == ctx.user_id)
    )
    if attempt is None:
        raise AppError("NOT_FOUND", "Tentativa não encontrada.", 404)

    av = db.session.get(ActivityVersion, attempt.activity_version_id)
    lv = db.session.get(LessonVersion, av.lesson_version_id) if av else None
    lesson = db.session.get(Lesson, lv.lesson_id) if lv else None
    subj = resolve_lesson_subject(lesson) if lesson else None

    provider = get_ai_provider()
    ai_res = provider.explain_error(
        lesson_title=lv.title if lv else "Lição",
        lesson_objective=lv.objective if lv else "",
        activity_prompt=av.prompt if av else "",
        activity_explanation=av.explanation if av else "",
        student_question=payload.student_question,
    )

    db.session.add(
        AIInteraction(
            user_id=ctx.user_id,
            organization_id=subj.organization_id if subj else None,
            feature_type="explain_error",
            provider_mode=ai_res.provider_mode,
            model_name=ai_res.model_name,
            prompt_tokens=ai_res.prompt_tokens,
            completion_tokens=ai_res.completion_tokens,
            estimated_cost_usd=ai_res.estimated_cost_usd,
        )
    )
    db.session.commit()

    return jsonify(
        {
            "provider_mode": ai_res.provider_mode,
            "model": ai_res.model_name,
            "explanation": ai_res.content,
        }
    ), 200


@ai_blp.route("/suggest-activities", methods=["POST"])
@require_roles("platform_admin", "org_admin", "teacher")
@limiter.limit("15 per minute")
def ai_suggest_activities():
    """RF-071 / RF-075: Suggests draft activities for authors; NEVER auto-publishes."""
    ctx = get_current_access()
    _enforce_daily_quota(ctx.user_id)

    payload = SuggestActivitiesRequest.model_validate(request.get_json(silent=True) or {})
    lid = parse_uuid(payload.lesson_id, "lesson_id")
    lesson = db.session.get(Lesson, lid)
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição não encontrada.", 404)

    subj = resolve_lesson_subject(lesson)
    ensure_author_for_org(ctx, subj.organization_id)

    provider = get_ai_provider()
    ai_res = provider.suggest_activities(
        lesson_title=lesson.title,
        lesson_objective=lesson.objective,
        topic=payload.topic,
        activity_type=payload.activity_type,
        count=payload.count,
    )

    suggestions = ai_res.content.get("suggestions", [])
    saved_drafts = []
    if payload.save_as_drafts:
        next_pos = (
            db.session.scalar(
                select(func.coalesce(func.max(Activity.position), -1)).where(
                    Activity.lesson_id == lesson.id
                )
            )
            + 1
        )
        for item in suggestions:
            v_content, v_key = validate_activity_contract(
                item["activity_type"], item["content_payload"], item["answer_key"]
            )
            act = Activity(
                lesson_id=lesson.id,
                activity_type=item["activity_type"],
                difficulty=item.get("difficulty", "medium"),
                bloom_level=item.get("bloom_level", "understand"),
                prompt=item["prompt"],
                instruction=item.get("instruction", ""),
                content_payload=v_content,
                answer_key=v_key,
                explanation=item.get("explanation", ""),
                position=next_pos,
                ai_generated=True,
                created_by_id=ctx.user_id,
            )
            db.session.add(act)
            db.session.flush()
            saved_drafts.append(serialize_activity_author(act))
            next_pos += 1
        # Reset lesson to draft if it had been approved so editorial review is required (RF-075)
        if lesson.status == "approved":
            lesson.status = "draft"

    db.session.add(
        AIInteraction(
            user_id=ctx.user_id,
            organization_id=subj.organization_id,
            feature_type="suggest_activities",
            provider_mode=ai_res.provider_mode,
            model_name=ai_res.model_name,
            prompt_tokens=ai_res.prompt_tokens,
            completion_tokens=ai_res.completion_tokens,
            estimated_cost_usd=ai_res.estimated_cost_usd,
        )
    )
    record_audit_log(
        "ai.suggest_activities",
        "lesson",
        lesson.id,
        organization_id=subj.organization_id,
        metadata={"count": len(suggestions), "saved_as_drafts": payload.save_as_drafts},
    )
    db.session.commit()

    return jsonify(
        {
            "provider_mode": ai_res.provider_mode,
            "model": ai_res.model_name,
            "requires_human_review": True,
            "suggestions": suggestions,
            "saved_drafts": saved_drafts,
        }
    ), 200


@ai_blp.route("/usage/me", methods=["GET"])
@require_auth
def ai_my_usage():
    ctx = get_current_access()
    since = utcnow() - timedelta(hours=24)
    used_24h = (
        db.session.scalar(
            select(func.count(AIInteraction.id)).where(
                AIInteraction.user_id == ctx.user_id,
                AIInteraction.created_at >= since,
            )
        )
        or 0
    )
    total_tokens = (
        db.session.scalar(
            select(
                func.coalesce(
                    func.sum(AIInteraction.prompt_tokens + AIInteraction.completion_tokens), 0
                )
            ).where(AIInteraction.user_id == ctx.user_id)
        )
        or 0
    )
    return jsonify(
        {
            "used_last_24h": int(used_24h),
            "daily_limit": int(current_app.config.get("AI_DAILY_USER_LIMIT", 50)),
            "total_tokens": int(total_tokens),
        }
    ), 200
