from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from typing import Any

from flask import current_app, request
from flask_jwt_extended import create_access_token
from sqlalchemy import select, update

from app.core.errors import AppError
from app.core.security import (
    UserAccessContext,
    ensure_system_roles,
    generate_opaque_token,
    hash_password,
    hash_token,
    load_access_context,
    record_audit_log,
    verify_password,
)
from app.core.time import isoformat_utc, safe_zoneinfo, utcnow
from app.extensions import db
from app.modules.auth.models import (
    PasswordResetToken,
    RefreshToken,
    User,
    UserInvite,
    UserRole,
)

logger = logging.getLogger("duogooses.auth")

DEFAULT_PREFERENCES: dict[str, Any] = {
    "reduced_motion": False,
    "sound_effects": True,
    "email_reminders": False,
    "show_leaderboard": False,
    "offline_wifi_only": True,
}


def serialize_user(ctx: UserAccessContext) -> dict[str, Any]:
    user = ctx.user
    prefs = {**DEFAULT_PREFERENCES, **(user.preferences or {})}
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "avatar_url": user.avatar_url,
        "timezone": user.timezone,
        "daily_goal_xp": user.daily_goal_xp,
        "preferences": prefs,
        "roles": sorted(ctx.global_roles),
        "organizations": [
            {
                "organization_id": str(m.organization_id),
                "role": m.role,
                "status": m.status,
            }
            for m in user.memberships
            if m.status == "active"
        ],
        "is_active": user.is_active,
        "status": user.status,
        "last_login_at": isoformat_utc(user.last_login_at),
        "created_at": isoformat_utc(user.created_at),
    }


def register_user(
    *,
    email: str,
    password: str,
    full_name: str,
    timezone: str = "America/Sao_Paulo",
) -> tuple[UserAccessContext, str, str]:
    normalized_email = email.strip().lower()
    if len(password) < 8:
        raise AppError("WEAK_PASSWORD", "A senha deve ter pelo menos 8 caracteres.", 422)

    existing = db.session.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise AppError("EMAIL_TAKEN", "Este e-mail já está cadastrado.", 409)

    tz = safe_zoneinfo(timezone)
    roles_map = ensure_system_roles()

    user = User(
        email=normalized_email,
        password_hash=hash_password(password),
        full_name=full_name.strip(),
        timezone=tz.key,
        daily_goal_xp=50,
        preferences=dict(DEFAULT_PREFERENCES),
    )
    db.session.add(user)
    db.session.flush()

    # Public registration ALWAYS assigns only the least-privilege 'student' role.
    db.session.add(UserRole(user_id=user.id, role_id=roles_map["student"].id))

    raw_refresh = _issue_refresh_token(user.id)
    record_audit_log(
        "auth.register",
        "user",
        user.id,
        actor_user_id=user.id,
        metadata={"role": "student"},
    )
    db.session.commit()

    ctx = load_access_context(user.id)
    access_token = _create_access_jwt(ctx)
    return ctx, access_token, raw_refresh


def authenticate_user(*, email: str, password: str) -> tuple[UserAccessContext, str, str]:
    normalized_email = email.strip().lower()
    user = db.session.scalar(select(User).where(User.email == normalized_email))
    if (
        user is None
        or not user.is_active
        or user.status == "suspended"
        or user.deleted_at is not None
        or not verify_password(user.password_hash, password)
    ):
        raise AppError("INVALID_CREDENTIALS", "E-mail ou senha inválidos.", 401)

    user.last_login_at = utcnow()
    if user.status == "invited":
        user.status = "active"
    raw_refresh = _issue_refresh_token(user.id)
    record_audit_log("auth.login", "user", user.id, actor_user_id=user.id)
    db.session.commit()

    ctx = load_access_context(user.id)
    access_token = _create_access_jwt(ctx)
    return ctx, access_token, raw_refresh


def rotate_refresh_token(raw_refresh_token: str) -> tuple[UserAccessContext, str, str]:
    if not raw_refresh_token:
        raise AppError("REFRESH_MISSING", "Refresh token ausente.", 401)

    token_hash = hash_token(raw_refresh_token)
    stored = db.session.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if stored is None:
        raise AppError("REFRESH_INVALID", "Refresh token inválido.", 401)

    now = utcnow()
    # Reuse detection: revoked or already rotated token compromises the whole family!
    if stored.revoked_at is not None or stored.replaced_by_id is not None:
        db.session.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == stored.family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        record_audit_log(
            "auth.refresh_reuse_detected",
            "refresh_token_family",
            stored.family_id,
            actor_user_id=stored.user_id,
        )
        db.session.commit()
        raise AppError(
            "TOKEN_REUSE_DETECTED",
            "Sessão encerrada por segurança devido a reutilização de token.",
            401,
        )

    expires_at = stored.expires_at
    if expires_at.tzinfo is None:
        from datetime import UTC

        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        stored.revoked_at = now
        db.session.commit()
        raise AppError("REFRESH_EXPIRED", "Refresh token expirado. Faça login novamente.", 401)

    new_raw = generate_opaque_token()
    new_record = RefreshToken(
        user_id=stored.user_id,
        family_id=stored.family_id,
        token_hash=hash_token(new_raw),
        expires_at=now + current_app.config["JWT_REFRESH_TOKEN_EXPIRES"],
        user_agent=(request.headers.get("User-Agent", "")[:255] if request else None),
        ip_address=(request.remote_addr or "")[:64] if request else None,
    )
    db.session.add(new_record)
    db.session.flush()

    stored.revoked_at = now
    stored.replaced_by_id = new_record.id
    db.session.commit()

    ctx = load_access_context(stored.user_id)
    access_token = _create_access_jwt(ctx)
    return ctx, access_token, new_raw


def revoke_refresh_token(raw_refresh_token: str | None, user_id: uuid.UUID | None = None) -> None:
    now = utcnow()
    if raw_refresh_token:
        token_hash = hash_token(raw_refresh_token)
        stored = db.session.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        if stored is not None:
            db.session.execute(
                update(RefreshToken)
                .where(
                    RefreshToken.family_id == stored.family_id,
                    RefreshToken.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            record_audit_log("auth.logout", "user", stored.user_id, actor_user_id=stored.user_id)
            db.session.commit()
            return

    if user_id is not None:
        db.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        record_audit_log("auth.logout_all", "user", user_id, actor_user_id=user_id)
        db.session.commit()


def create_password_reset_request(email: str) -> str | None:
    normalized = email.strip().lower()
    user = db.session.scalar(
        select(User).where(
            User.email == normalized, User.is_active.is_(True), User.deleted_at.is_(None)
        )
    )
    if user is None:
        return None

    raw_token = generate_opaque_token(32)
    record = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=utcnow() + timedelta(hours=1),
    )
    db.session.add(record)
    record_audit_log("auth.password_reset_requested", "user", user.id, actor_user_id=user.id)
    db.session.commit()
    logger.info("password_reset_created", extra={"user_id": str(user.id)})
    return raw_token


def reset_password_with_token(*, raw_token: str, new_password: str) -> None:
    if len(new_password) < 8:
        raise AppError("WEAK_PASSWORD", "A nova senha deve ter pelo menos 8 caracteres.", 422)

    token_hash = hash_token(raw_token)
    record = db.session.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )
    now = utcnow()
    if record is None or record.used_at is not None:
        raise AppError("RESET_TOKEN_INVALID", "Token de recuperação inválido ou já utilizado.", 400)

    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        from datetime import UTC

        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise AppError("RESET_TOKEN_EXPIRED", "Token de recuperação expirado.", 400)

    user = db.session.get(User, record.user_id)
    if user is None or not user.is_active or user.deleted_at is not None:
        raise AppError("USER_NOT_FOUND", "Usuário indisponível.", 404)

    user.password_hash = hash_password(new_password)
    record.used_at = now
    db.session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    record_audit_log("auth.password_reset_completed", "user", user.id, actor_user_id=user.id)
    db.session.commit()


def _issue_refresh_token(user_id: uuid.UUID) -> str:
    raw_refresh = generate_opaque_token()
    now = utcnow()
    record = RefreshToken(
        user_id=user_id,
        family_id=uuid.uuid4(),
        token_hash=hash_token(raw_refresh),
        expires_at=now + current_app.config["JWT_REFRESH_TOKEN_EXPIRES"],
        user_agent=(request.headers.get("User-Agent", "")[:255] if request else None),
        ip_address=(request.remote_addr or "")[:64] if request else None,
    )
    db.session.add(record)
    return raw_refresh


def _create_access_jwt(ctx: UserAccessContext) -> str:
    return create_access_token(
        identity=str(ctx.user.id),
        additional_claims={"roles": sorted(ctx.global_roles)},
    )


def accept_invite_with_token(
    *, raw_token: str, new_password: str
) -> tuple[UserAccessContext, str, str]:
    """Completes a passwordless admin invite and activates user access."""
    if len(new_password) < 8:
        raise AppError("WEAK_PASSWORD", "A senha deve ter pelo menos 8 caracteres.", 422)

    token_hash = hash_token(raw_token.strip())
    invite = db.session.scalar(select(UserInvite).where(UserInvite.token_hash == token_hash))
    now = utcnow()
    if (
        invite is None
        or invite.status != "pending"
        or invite.accepted_at is not None
        or invite.expires_at <= now
    ):
        raise AppError("INVITE_INVALID", "Convite inválido, já utilizado ou expirado.", 400)

    user = db.session.get(User, invite.user_id)
    if user is None or user.deleted_at is not None:
        raise AppError("INVITE_INVALID", "Usuário associado ao convite não encontrado.", 404)

    user.password_hash = hash_password(new_password)
    user.is_active = True
    user.status = "active"
    user.last_login_at = now
    invite.status = "accepted"
    invite.accepted_at = now

    raw_refresh = _issue_refresh_token(user.id)
    record_audit_log(
        "auth.invite_accepted",
        "user",
        user.id,
        actor_user_id=user.id,
        organization_id=invite.organization_id,
    )
    db.session.commit()

    ctx = load_access_context(user.id)
    access_token = _create_access_jwt(ctx)
    return ctx, access_token, raw_refresh
