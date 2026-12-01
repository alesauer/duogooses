from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from flask import current_app, jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, update

from app.core.errors import AppError
from app.core.pagination import paginated_payload, parse_pagination
from app.core.security import (
    SYSTEM_ROLES,
    ensure_system_roles,
    get_current_access,
    hash_password,
    hash_token,
    load_access_context,
    parse_uuid,
    record_audit_log,
    require_auth,
    require_roles,
    verify_password,
)
from app.core.time import isoformat_utc, safe_zoneinfo, utcnow
from app.extensions import db
from app.modules.auth.models import AuditLog, Organization, RefreshToken, User, UserRole
from app.modules.auth.service import DEFAULT_PREFERENCES, serialize_user

users_blp = Blueprint(
    "users",
    __name__,
    url_prefix="/api/v1",
    description="User profile, preferences, LGPD controls and admin role governance",
)


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    avatar_url: str | None = Field(default=None, max_length=512)
    timezone: str | None = Field(default=None, max_length=64)
    daily_goal_xp: int | None = Field(default=None, ge=10, le=500)

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        clean = value.strip()
        if not clean:
            return ""
        if not (clean.startswith("https://") or clean.startswith("http://")):
            raise ValueError("URL do avatar deve começar com http:// ou https://.")
        return clean


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str | None = Field(default=None, max_length=128)
    confirmation_text: str | None = Field(default=None, max_length=64)


class UpdatePreferencesRequest(BaseModel):
    reduced_motion: bool | None = None
    sound_effects: bool | None = None
    email_reminders: bool | None = None
    show_leaderboard: bool | None = None
    offline_wifi_only: bool | None = None


class UpdateUserRolesRequest(BaseModel):
    roles: list[str] = Field(min_length=1)


@users_blp.route("/users/me", methods=["GET"])
@require_auth
def get_me():
    ctx = get_current_access()
    return jsonify(serialize_user(ctx)), 200


@users_blp.route("/users/me", methods=["PATCH"])
@require_auth
def update_me():
    ctx = get_current_access()
    payload = UpdateProfileRequest.model_validate(request.get_json(silent=True) or {})
    user = ctx.user

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.avatar_url is not None:
        user.avatar_url = payload.avatar_url.strip() or None
    if payload.timezone is not None:
        user.timezone = safe_zoneinfo(payload.timezone).key
    if payload.daily_goal_xp is not None:
        user.daily_goal_xp = payload.daily_goal_xp

    record_audit_log("user.profile_updated", "user", user.id, actor_user_id=user.id)
    db.session.commit()
    refreshed = load_access_context(user.id)
    return jsonify(serialize_user(refreshed)), 200


@users_blp.route("/users/me/preferences", methods=["GET"])
@require_auth
def get_preferences():
    ctx = get_current_access()
    prefs = {**DEFAULT_PREFERENCES, **(ctx.user.preferences or {})}
    return jsonify(
        {
            "timezone": ctx.user.timezone,
            "daily_goal_xp": ctx.user.daily_goal_xp,
            "preferences": prefs,
        }
    ), 200


@users_blp.route("/users/me/preferences", methods=["PATCH"])
@require_auth
def update_preferences():
    ctx = get_current_access()
    payload = UpdatePreferencesRequest.model_validate(request.get_json(silent=True) or {})
    current_prefs = {**DEFAULT_PREFERENCES, **(ctx.user.preferences or {})}
    updates = payload.model_dump(exclude_none=True)
    current_prefs.update(updates)
    ctx.user.preferences = current_prefs
    db.session.commit()
    return jsonify({"preferences": current_prefs}), 200


@users_blp.route("/users/me/export", methods=["GET"])
@require_auth
def export_my_data():
    """LGPD portability export of personal profile and preferences."""
    ctx = get_current_access()
    audit_rows = db.session.scalars(
        select(AuditLog)
        .where(AuditLog.actor_user_id == ctx.user.id)
        .order_by(AuditLog.created_at.desc())
        .limit(100)
    ).all()
    return jsonify(
        {
            "exported_at": isoformat_utc(utcnow()),
            "profile": serialize_user(ctx),
            "recent_audit_events": [
                {
                    "action": a.action,
                    "resource_type": a.resource_type,
                    "created_at": isoformat_utc(a.created_at),
                }
                for a in audit_rows
            ],
        }
    ), 200


@users_blp.route("/users/me/change-password", methods=["POST"])
@require_auth
def change_my_password():
    """Allows an authenticated user to change their own password after verifying the current one."""
    ctx = get_current_access()
    payload = ChangePasswordRequest.model_validate(request.get_json(silent=True) or {})
    user = ctx.user

    if not verify_password(user.password_hash, payload.current_password):
        raise AppError("INVALID_CURRENT_PASSWORD", "Senha atual incorreta.", 403)
    if payload.current_password == payload.new_password:
        raise AppError(
            "SAME_PASSWORD",
            "A nova senha deve ser diferente da senha atual.",
            422,
        )

    user.password_hash = hash_password(payload.new_password)

    # Revoke other active refresh sessions (keep current cookie session if present)
    cookie_name = current_app.config.get("REFRESH_COOKIE_NAME", "dg_refresh_token")
    current_raw = request.cookies.get(cookie_name, "")
    current_hash = hash_token(current_raw) if current_raw else None
    now = utcnow()
    revoke_stmt = update(RefreshToken).where(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked_at.is_(None),
    )
    if current_hash:
        revoke_stmt = revoke_stmt.where(RefreshToken.token_hash != current_hash)
    db.session.execute(revoke_stmt.values(revoked_at=now))

    record_audit_log("user.password_changed", "user", user.id, actor_user_id=user.id)
    db.session.commit()
    return jsonify({"message": "Senha atualizada com sucesso."}), 200


@users_blp.route("/users/me/sessions", methods=["GET"])
@require_auth
def list_my_sessions():
    """Lists active (non-revoked, non-expired) refresh sessions for the authenticated user."""
    ctx = get_current_access()
    now = utcnow()
    cookie_name = current_app.config.get("REFRESH_COOKIE_NAME", "dg_refresh_token")
    current_raw = request.cookies.get(cookie_name, "")
    current_hash = hash_token(current_raw) if current_raw else None

    rows = db.session.scalars(
        select(RefreshToken)
        .where(
            RefreshToken.user_id == ctx.user.id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > now,
        )
        .order_by(RefreshToken.created_at.desc())
        .limit(20)
    ).all()

    return jsonify(
        {
            "items": [
                {
                    "id": str(r.id),
                    "user_agent": r.user_agent or "Navegador / Dispositivo",
                    "ip_address": r.ip_address or "",
                    "created_at": isoformat_utc(r.created_at),
                    "expires_at": isoformat_utc(r.expires_at),
                    "is_current": bool(current_hash and r.token_hash == current_hash),
                }
                for r in rows
            ]
        }
    ), 200


@users_blp.route("/users/me/sessions/<session_id>", methods=["DELETE"])
@require_auth
def revoke_my_session(session_id: str):
    """Revokes a specific active session belonging to the authenticated user."""
    ctx = get_current_access()
    sid = parse_uuid(session_id, "session_id")
    token = db.session.scalar(
        select(RefreshToken).where(
            RefreshToken.id == sid,
            RefreshToken.user_id == ctx.user.id,
        )
    )
    if token is None:
        raise AppError("NOT_FOUND", "Sessão não encontrada.", 404)
    if token.revoked_at is None:
        token.revoked_at = utcnow()
        record_audit_log(
            "user.session_revoked",
            "refresh_token",
            token.id,
            actor_user_id=ctx.user.id,
        )
        db.session.commit()
    return jsonify({"message": "Sessão encerrada."}), 200


@users_blp.route("/users/me", methods=["DELETE"])
@require_auth
def delete_my_account():
    """LGPD account deactivation and PII anonymization with optional identity verification."""
    ctx = get_current_access()
    user = ctx.user
    raw_body = request.get_json(silent=True)
    if isinstance(raw_body, dict) and raw_body:
        payload = DeleteAccountRequest.model_validate(raw_body)
        if payload.password is not None and not verify_password(
            user.password_hash, payload.password
        ):
            raise AppError(
                "INVALID_PASSWORD",
                "Senha atual incorreta. Não foi possível encerrar a conta.",
                403,
            )
    now = utcnow()
    user.email = f"deleted+{uuid.uuid4().hex}@anonymized.invalid"
    user.full_name = "Usuário Removido"
    user.avatar_url = None
    user.is_active = False
    user.deleted_at = now
    db.session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    record_audit_log("user.lgpd_anonymized", "user", user.id, actor_user_id=user.id)
    db.session.commit()
    return jsonify({"message": "Conta desativada e dados pessoais anonimizados."}), 200


@users_blp.route("/admin/users/<user_id>/roles", methods=["PATCH"])
@require_roles("platform_admin")
def admin_update_user_roles(user_id: str):
    ctx = get_current_access()
    target_id = parse_uuid(user_id, "user_id")
    payload = UpdateUserRolesRequest.model_validate(request.get_json(silent=True) or {})

    invalid = [r for r in payload.roles if r not in SYSTEM_ROLES]
    if invalid:
        raise AppError("INVALID_ROLE", f"Papéis inválidos: {', '.join(invalid)}.", 422)

    target = db.session.get(User, target_id)
    if target is None or target.deleted_at is not None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)

    roles_map = ensure_system_roles()
    existing_links = db.session.scalars(select(UserRole).where(UserRole.user_id == target.id)).all()
    for link in existing_links:
        db.session.delete(link)
    db.session.flush()

    for role_name in sorted(set(payload.roles)):
        db.session.add(UserRole(user_id=target.id, role_id=roles_map[role_name].id))

    record_audit_log(
        "admin.user_roles_updated",
        "user",
        target.id,
        actor_user_id=ctx.user.id,
        metadata={"roles": sorted(set(payload.roles))},
    )
    db.session.commit()
    return jsonify(serialize_user(load_access_context(target.id))), 200


@users_blp.route("/audit-logs", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def list_audit_logs():
    ctx = get_current_access()
    page, per_page = parse_pagination()
    org_filter_raw = request.args.get("organization_id", "").strip()
    actor_filter_raw = request.args.get("actor_user_id", "").strip()
    category_filter = request.args.get("category", "").strip().lower()
    action_filter = request.args.get("action", "").strip()
    days = request.args.get("days", default=0, type=int) or 0

    query = select(AuditLog)

    if ctx.is_platform_admin:
        if org_filter_raw:
            org_id = parse_uuid(org_filter_raw, "organization_id")
            query = query.where(AuditLog.organization_id == org_id)
    else:
        admin_org_ids = [oid for oid, role in ctx.org_roles.items() if role == "org_admin"]
        if not admin_org_ids:
            raise AppError("FORBIDDEN", "Acesso restrito a administradores.", 403)
        if org_filter_raw:
            org_id = parse_uuid(org_filter_raw, "organization_id")
            if org_id not in admin_org_ids:
                raise AppError("FORBIDDEN", "Acesso negado aos logs desta organização.", 403)
            query = query.where(AuditLog.organization_id == org_id)
        else:
            query = query.where(AuditLog.organization_id.in_(admin_org_ids))

    if actor_filter_raw:
        actor_id = parse_uuid(actor_filter_raw, "actor_user_id")
        query = query.where(AuditLog.actor_user_id == actor_id)

    if category_filter:
        query = query.where(AuditLog.action.ilike(f"{category_filter}.%"))

    if action_filter:
        query = query.where(AuditLog.action.ilike(f"%{action_filter}%"))

    if days > 0:
        query = query.where(AuditLog.created_at >= utcnow() - timedelta(days=min(days, 365)))

    total = int(db.session.scalar(select(func.count()).select_from(query.subquery())) or 0)
    rows = db.session.scalars(
        query.order_by(AuditLog.created_at.desc()).offset((page - 1) * per_page).limit(per_page)
    ).all()

    actor_ids = {r.actor_user_id for r in rows if r.actor_user_id}
    org_ids = {r.organization_id for r in rows if r.organization_id}
    actor_map = (
        {
            u.id: (u.full_name, u.email)
            for u in db.session.scalars(select(User).where(User.id.in_(actor_ids))).all()
        }
        if actor_ids
        else {}
    )
    org_map = (
        {
            o.id: o.name
            for o in db.session.scalars(
                select(Organization).where(Organization.id.in_(org_ids))
            ).all()
        }
        if org_ids
        else {}
    )

    items: list[dict[str, Any]] = [
        {
            "id": str(r.id),
            "actor_user_id": str(r.actor_user_id) if r.actor_user_id else None,
            "actor_name": actor_map.get(r.actor_user_id, ("Sistema", ""))[0]
            if r.actor_user_id
            else "Sistema",
            "actor_email": actor_map.get(r.actor_user_id, ("Sistema", ""))[1]
            if r.actor_user_id
            else "",
            "organization_id": str(r.organization_id) if r.organization_id else None,
            "organization_name": org_map.get(r.organization_id, "") if r.organization_id else "",
            "action": r.action,
            "category": r.action.split(".", 1)[0] if "." in r.action else "system",
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "metadata": r.metadata_json,
            "ip_address": r.ip_address or "",
            "created_at": isoformat_utc(r.created_at),
        }
        for r in rows
    ]
    return jsonify(paginated_payload(items, total, page, per_page)), 200
