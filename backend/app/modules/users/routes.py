from __future__ import annotations

import uuid
from typing import Any

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update

from app.core.errors import AppError
from app.core.pagination import paginated_payload, parse_pagination
from app.core.security import (
    SYSTEM_ROLES,
    ensure_system_roles,
    get_current_access,
    load_access_context,
    parse_uuid,
    record_audit_log,
    require_auth,
    require_roles,
)
from app.core.time import isoformat_utc, safe_zoneinfo, utcnow
from app.extensions import db
from app.modules.auth.models import AuditLog, RefreshToken, User, UserRole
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


@users_blp.route("/users/me", methods=["DELETE"])
@require_auth
def delete_my_account():
    """LGPD account deactivation and PII anonymization."""
    ctx = get_current_access()
    user = ctx.user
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


@users_blp.route("/admin/users", methods=["GET"])
@require_roles("platform_admin")
def admin_list_users():
    page, per_page = parse_pagination()
    total = db.session.scalar(
        select(func.count(User.id)).where(User.deleted_at.is_(None))
    ) or 0
    rows = db.session.scalars(
        select(User)
        .where(User.deleted_at.is_(None))
        .order_by(User.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    ).all()
    items = [serialize_user(load_access_context(u.id)) for u in rows]
    return jsonify(paginated_payload(items, total, page, per_page)), 200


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
    existing_links = db.session.scalars(
        select(UserRole).where(UserRole.user_id == target.id)
    ).all()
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
    org_filter_raw = request.args.get("organization_id")

    query = select(AuditLog)
    count_query = select(func.count(AuditLog.id))

    if ctx.is_platform_admin:
        if org_filter_raw:
            org_id = parse_uuid(org_filter_raw, "organization_id")
            query = query.where(AuditLog.organization_id == org_id)
            count_query = count_query.where(AuditLog.organization_id == org_id)
    else:
        admin_org_ids = [oid for oid, role in ctx.org_roles.items() if role == "org_admin"]
        if not admin_org_ids:
            raise AppError("FORBIDDEN", "Acesso restrito a administradores.", 403)
        if org_filter_raw:
            org_id = parse_uuid(org_filter_raw, "organization_id")
            if org_id not in admin_org_ids:
                raise AppError("FORBIDDEN", "Acesso negado aos logs desta organização.", 403)
            query = query.where(AuditLog.organization_id == org_id)
            count_query = count_query.where(AuditLog.organization_id == org_id)
        else:
            query = query.where(AuditLog.organization_id.in_(admin_org_ids))
            count_query = count_query.where(AuditLog.organization_id.in_(admin_org_ids))

    total = db.session.scalar(count_query) or 0
    rows = db.session.scalars(
        query.order_by(AuditLog.created_at.desc()).offset((page - 1) * per_page).limit(per_page)
    ).all()

    items: list[dict[str, Any]] = [
        {
            "id": str(r.id),
            "actor_user_id": str(r.actor_user_id) if r.actor_user_id else None,
            "organization_id": str(r.organization_id) if r.organization_id else None,
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "metadata": r.metadata_json,
            "created_at": isoformat_utc(r.created_at),
        }
        for r in rows
    ]
    return jsonify(paginated_payload(items, total, page, per_page)), 200
