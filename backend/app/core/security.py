from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass, field
from functools import wraps
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from flask import current_app, g, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, get_request_id
from app.extensions import db

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

ROLE_PLATFORM_ADMIN = "platform_admin"
ROLE_ORG_ADMIN = "org_admin"
ROLE_TEACHER = "teacher"
ROLE_STUDENT = "student"

SYSTEM_ROLES: dict[str, tuple[str, str]] = {
    ROLE_PLATFORM_ADMIN: ("Administrador da Plataforma", "Governança global da plataforma"),
    ROLE_ORG_ADMIN: ("Administrador Institucional", "Gestão de organizações, turmas e conteúdo"),
    ROLE_TEACHER: ("Professor / Autor", "Criação, edição e acompanhamento pedagógico"),
    ROLE_STUDENT: ("Estudante", "Execução de trilhas, lições e revisões"),
}
ORG_ROLES = {ROLE_ORG_ADMIN, ROLE_TEACHER, ROLE_STUDENT}
AUTHOR_ROLES = {ROLE_PLATFORM_ADMIN, ROLE_ORG_ADMIN, ROLE_TEACHER}


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(password_hash: str, plain_password: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_opaque_token(nbytes: int = 48) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def parse_uuid(value: str | uuid.UUID, field_name: str = "id") -> uuid.UUID:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except ValueError as exc:
        raise AppError("INVALID_UUID", f"Identificador inválido para '{field_name}'.", 400) from exc


def verify_csrf_for_cookie_refresh() -> None:
    cookie_name = current_app.config.get("CSRF_COOKIE_NAME", "dg_csrf_token")
    cookie_token = request.cookies.get(cookie_name, "")
    header_token = request.headers.get("X-CSRF-Token", "")
    if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
        raise AppError("CSRF_FAILED", "Falha na validação CSRF.", 403)


def ensure_system_roles():
    from app.modules.auth.models import Role

    existing = {r.slug: r for r in db.session.scalars(select(Role)).all()}
    created = False
    for slug, (name, desc) in SYSTEM_ROLES.items():
        if slug not in existing:
            role = Role(slug=slug, name=name, description=desc)
            db.session.add(role)
            existing[slug] = role
            created = True
    if created:
        db.session.flush()
    return existing


@dataclass
class UserAccessContext:
    user: Any
    global_roles: set[str] = field(default_factory=set)
    # Active operational organization roles (excludes suspended/archived organizations)
    org_roles: dict[uuid.UUID, str] = field(default_factory=dict)
    # All organization memberships including suspended orgs (for admin status/audit visibility)
    all_org_roles: dict[uuid.UUID, str] = field(default_factory=dict)

    @property
    def user_id(self) -> uuid.UUID:
        return self.user.id

    @property
    def is_platform_admin(self) -> bool:
        return ROLE_PLATFORM_ADMIN in self.global_roles

    @property
    def is_author(self) -> bool:
        if self.global_roles & AUTHOR_ROLES:
            return True
        return any(r in {ROLE_ORG_ADMIN, ROLE_TEACHER} for r in self.org_roles.values())

    @property
    def allowed_org_ids(self) -> set[uuid.UUID]:
        return set(self.org_roles.keys())

    @property
    def managed_org_ids(self) -> set[uuid.UUID]:
        return {oid for oid, role in self.all_org_roles.items() if role == ROLE_ORG_ADMIN}

    def can_view_org(self, org_id: uuid.UUID | None) -> bool:
        if org_id is None or self.is_platform_admin:
            return True
        return org_id in self.org_roles

    def can_manage_org(self, org_id: uuid.UUID) -> bool:
        if self.is_platform_admin:
            return True
        return self.all_org_roles.get(org_id) == ROLE_ORG_ADMIN

    def can_author_in_org(self, org_id: uuid.UUID | None) -> bool:
        if self.is_platform_admin:
            return True
        if org_id is None:
            # Institutional-only authors must author inside their own institution(s)
            if self.all_org_roles and ROLE_PLATFORM_ADMIN not in self.global_roles:
                return False
            return bool(self.global_roles & {ROLE_ORG_ADMIN, ROLE_TEACHER})
        return self.org_roles.get(org_id) in {ROLE_ORG_ADMIN, ROLE_TEACHER}

    def can_publish_in_org(self, org_id: uuid.UUID | None) -> bool:
        if self.is_platform_admin:
            return True
        if org_id is None:
            if self.all_org_roles and ROLE_PLATFORM_ADMIN not in self.global_roles:
                return False
            return ROLE_ORG_ADMIN in self.global_roles
        return self.org_roles.get(org_id) == ROLE_ORG_ADMIN


def load_access_context(user_id: uuid.UUID) -> UserAccessContext:
    from app.modules.auth.models import OrganizationMembership, User, UserRole

    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships).selectinload(OrganizationMembership.organization),
        )
        .where(User.id == user_id)
    )
    if (
        user is None
        or not user.is_active
        or user.status == "suspended"
        or user.deleted_at is not None
    ):
        raise AppError("UNAUTHORIZED", "Usuário inativo ou inexistente.", 401)

    global_roles = {ur.role.slug for ur in user.roles if ur.role is not None}
    all_org_roles: dict[uuid.UUID, str] = {}
    org_roles: dict[uuid.UUID, str] = {}
    for m in user.memberships:
        if m.status != "active":
            continue
        all_org_roles[m.organization_id] = m.role
        org = m.organization
        # Suspended or archived institutions block active operational access without deleting data
        if org is None or (org.is_active and getattr(org, "status", "active") == "active"):
            org_roles[m.organization_id] = m.role
    ctx = UserAccessContext(
        user=user,
        global_roles=global_roles,
        org_roles=org_roles,
        all_org_roles=all_org_roles,
    )
    g.current_user = user
    g.access_context = ctx
    return ctx


def get_current_access() -> UserAccessContext:
    ctx = getattr(g, "access_context", None)
    if ctx is None:
        raise AppError("UNAUTHORIZED", "Autenticação obrigatória.", 401)
    return ctx


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        raw_sub = get_jwt_identity()
        user_id = parse_uuid(str(raw_sub), "sub")
        load_access_context(user_id)
        return fn(*args, **kwargs)

    return wrapper


def require_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            ctx = get_current_access()
            if ctx.is_platform_admin:
                return fn(*args, **kwargs)
            has_global = bool(ctx.global_roles & allowed)
            has_org = any(r in allowed for r in ctx.org_roles.values())
            if not (has_global or has_org):
                raise AppError(
                    "FORBIDDEN",
                    "Você não tem permissão para executar esta operação.",
                    403,
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def record_audit_log(
    action: str,
    resource_type: str,
    resource_id: str | uuid.UUID | None = None,
    actor_user_id: uuid.UUID | None = None,
    organization_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    from app.modules.auth.models import AuditLog

    if actor_user_id is None:
        ctx = getattr(g, "access_context", None)
        if ctx is not None:
            actor_user_id = ctx.user_id

    entry = AuditLog(
        actor_user_id=actor_user_id,
        organization_id=organization_id,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id is not None else None,
        metadata_json=metadata or {},
        ip_address=request.remote_addr if request else None,
        request_id=get_request_id(),
    )
    db.session.add(entry)
