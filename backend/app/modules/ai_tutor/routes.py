from __future__ import annotations

from datetime import timedelta
from typing import Literal

from flask import current_app, jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.crypto import decrypt_secret, encrypt_secret, mask_api_key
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
from app.modules.ai_tutor.models import AIInteraction, AIProviderSetting
from app.modules.ai_tutor.providers import (
    PROVIDER_ORDER,
    SUPPORTED_AI_PROVIDERS,
    get_ai_provider,
    resolve_provider_model,
    validate_provider_api_key,
)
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


class AISettingsUpdateRequest(BaseModel):
    provider: Literal["openai", "gemini", "deepseek", "local"]
    model: str = Field(default="", max_length=100)
    api_key: str | None = Field(default=None, max_length=512)
    clear_api_key: bool = False


class AIValidateKeyRequest(BaseModel):
    provider: Literal["openai", "gemini", "deepseek"]
    model: str = Field(default="", max_length=100)
    api_key: str | None = Field(default=None, max_length=512)
    save_if_valid: bool = False


def _get_or_create_platform_ai_settings() -> AIProviderSetting:
    setting = db.session.scalar(
        select(AIProviderSetting).where(AIProviderSetting.scope == "platform")
    )
    if setting is None:
        setting = AIProviderSetting(
            scope="platform",
            active_provider="local",
            active_model="",
            provider_configs_json={},
        )
        db.session.add(setting)
        db.session.flush()
    return setting


def _serialize_ai_settings(setting: AIProviderSetting | None) -> dict:
    configs = (setting.provider_configs_json or {}) if setting is not None else {}
    active_provider = setting.active_provider if setting is not None else "local"
    active_model = setting.active_model if setting is not None else ""

    providers_payload = []
    for pid in PROVIDER_ORDER:
        spec = SUPPORTED_AI_PROVIDERS[pid]
        stored = configs.get(pid) if isinstance(configs, dict) else None
        stored = stored if isinstance(stored, dict) else {}
        has_key = bool(stored.get("encrypted_api_key"))
        selected_model = resolve_provider_model(pid, stored.get("selected_model"))
        providers_payload.append(
            {
                "id": pid,
                "label": spec["label"],
                "default_model": spec["default_model"],
                "models": spec["models"],
                "key_placeholder": spec["key_placeholder"],
                "docs_url": spec["docs_url"],
                "has_api_key": has_key,
                "api_key_masked": str(stored.get("api_key_masked") or "") if has_key else "",
                "selected_model": selected_model,
                "last_check_status": str(stored.get("last_check_status") or "unchecked"),
                "last_check_message": str(stored.get("last_check_message") or ""),
                "last_checked_at": stored.get("last_checked_at"),
            }
        )

    return {
        "active_provider": active_provider,
        "active_model": active_model,
        "providers": providers_payload,
        "updated_at": setting.updated_at.isoformat() if setting and setting.updated_at else None,
    }


@ai_blp.route("/settings", methods=["GET"])
@require_roles("platform_admin")
def ai_get_settings():
    """Ganso IA: Returns platform AI provider settings (masked keys only) for platform_admin."""
    setting = db.session.scalar(
        select(AIProviderSetting).where(AIProviderSetting.scope == "platform")
    )
    return jsonify(_serialize_ai_settings(setting)), 200


@ai_blp.route("/settings", methods=["PUT"])
@require_roles("platform_admin")
def ai_update_settings():
    """Ganso IA: Persists active AI provider/model and encrypted API key (platform_admin only)."""
    ctx = get_current_access()
    payload = AISettingsUpdateRequest.model_validate(request.get_json(silent=True) or {})
    setting = _get_or_create_platform_ai_settings()

    configs = {
        k: dict(v) if isinstance(v, dict) else {}
        for k, v in (setting.provider_configs_json or {}).items()
    }
    key_updated = False
    key_cleared = False

    if payload.provider == "local":
        setting.active_provider = "local"
        setting.active_model = ""
    else:
        resolved_model = resolve_provider_model(payload.provider, payload.model)
        provider_cfg = dict(configs.get(payload.provider) or {})
        provider_cfg["selected_model"] = resolved_model

        if payload.clear_api_key:
            provider_cfg.pop("encrypted_api_key", None)
            provider_cfg["api_key_masked"] = ""
            provider_cfg["last_check_status"] = "unchecked"
            provider_cfg["last_check_message"] = ""
            provider_cfg["last_checked_at"] = None
            key_cleared = True
        elif payload.api_key is not None and payload.api_key.strip():
            clean_key = payload.api_key.strip()
            if len(clean_key) < 8 or any(ch.isspace() for ch in clean_key):
                raise AppError(
                    "INVALID_API_KEY_FORMAT",
                    "A chave de API deve ter ao menos 8 caracteres e não conter espaços.",
                    422,
                )
            provider_cfg["encrypted_api_key"] = encrypt_secret(clean_key)
            provider_cfg["api_key_masked"] = mask_api_key(clean_key)
            provider_cfg["last_check_status"] = "unchecked"
            provider_cfg["last_check_message"] = ""
            provider_cfg["last_checked_at"] = None
            key_updated = True

        configs[payload.provider] = provider_cfg
        setting.provider_configs_json = configs

        if payload.clear_api_key and not provider_cfg.get("encrypted_api_key"):
            if setting.active_provider == payload.provider:
                setting.active_provider = "local"
                setting.active_model = ""
        else:
            setting.active_provider = payload.provider
            setting.active_model = resolved_model

    setting.updated_by_id = ctx.user_id
    setting.updated_at = utcnow()
    record_audit_log(
        "ai.settings_updated",
        "ai_provider_setting",
        setting.id,
        metadata={
            "active_provider": setting.active_provider,
            "active_model": setting.active_model,
            "target_provider": payload.provider,
            "key_updated": key_updated,
            "key_cleared": key_cleared,
        },
    )
    db.session.commit()
    return jsonify(_serialize_ai_settings(setting)), 200


@ai_blp.route("/settings/validate", methods=["POST"])
@require_roles("platform_admin")
@limiter.limit("12 per minute")
def ai_validate_settings():
    """Ganso IA: Tests connectivity & credentials for OpenAI, Gemini, or DeepSeek API keys."""
    ctx = get_current_access()
    payload = AIValidateKeyRequest.model_validate(request.get_json(silent=True) or {})
    setting = _get_or_create_platform_ai_settings()

    configs = {
        k: dict(v) if isinstance(v, dict) else {}
        for k, v in (setting.provider_configs_json or {}).items()
    }
    provider_cfg = dict(configs.get(payload.provider) or {})

    supplied_key = (payload.api_key or "").strip()
    using_saved_key = not bool(supplied_key)
    key_to_test = supplied_key or decrypt_secret(str(provider_cfg.get("encrypted_api_key", "")))

    if not key_to_test:
        raise AppError(
            "API_KEY_REQUIRED",
            "Informe uma chave de API no campo ou salve uma chave antes de validar.",
            422,
        )

    resolved_model = resolve_provider_model(
        payload.provider, payload.model or provider_cfg.get("selected_model")
    )
    result = validate_provider_api_key(payload.provider, key_to_test, resolved_model)
    checked_at_iso = utcnow().isoformat()

    should_persist_status = using_saved_key or (payload.save_if_valid and result.valid)
    if should_persist_status:
        provider_cfg["selected_model"] = result.model or resolved_model
        if payload.save_if_valid and result.valid:
            if supplied_key:
                provider_cfg["encrypted_api_key"] = encrypt_secret(supplied_key)
                provider_cfg["api_key_masked"] = mask_api_key(supplied_key)
            setting.active_provider = payload.provider
            setting.active_model = result.model or resolved_model
        provider_cfg["last_check_status"] = "valid" if result.valid else "invalid"
        provider_cfg["last_check_message"] = result.message
        provider_cfg["last_checked_at"] = checked_at_iso
        configs[payload.provider] = provider_cfg
        setting.provider_configs_json = configs
        setting.updated_by_id = ctx.user_id
        setting.updated_at = utcnow()

    record_audit_log(
        "ai.key_validated",
        "ai_provider_setting",
        setting.id,
        metadata={
            "provider": payload.provider,
            "model": result.model or resolved_model,
            "valid": result.valid,
            "error_code": result.error_code,
            "latency_ms": result.latency_ms,
            "saved_if_valid": bool(payload.save_if_valid and result.valid),
        },
    )
    db.session.commit()

    return jsonify(
        {
            "validation": {
                "valid": result.valid,
                "provider": result.provider,
                "model": result.model,
                "status_code": result.status_code,
                "latency_ms": result.latency_ms,
                "message": result.message,
                "error_code": result.error_code,
                "checked_at": checked_at_iso,
            },
            "settings": _serialize_ai_settings(setting),
        }
    ), 200
