from __future__ import annotations

import re
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any, Literal

from flask import current_app, jsonify, request, send_from_directory
from flask_smorest import Blueprint
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import selectinload

from app.core.crypto import encrypt_secret, mask_api_key
from app.core.email import (
    get_effective_resend_settings,
    get_resend_integration_row,
    send_invite_email,
    send_password_reset_email,
    send_test_email,
    serialize_resend_config,
    validate_resend_api_key,
)
from app.core.errors import AppError
from app.core.pagination import paginated_payload, parse_pagination
from app.core.security import (
    ROLE_ORG_ADMIN,
    ROLE_PLATFORM_ADMIN,
    ROLE_STUDENT,
    ROLE_TEACHER,
    SYSTEM_ROLES,
    ensure_system_roles,
    generate_opaque_token,
    get_current_access,
    hash_password,
    hash_token,
    parse_uuid,
    record_audit_log,
    require_roles,
)
from app.core.time import isoformat_utc, safe_zoneinfo, utcnow
from app.extensions import db, limiter
from app.modules.adaptive.models import MasteryRecord
from app.modules.admin.models import (
    CommercialProductMapping,
    IntegrationConfig,
    PlatformSetting,
)
from app.modules.ai_tutor.models import AIProviderSetting
from app.modules.auth.models import (
    AuditLog,
    ClassRoom,
    Enrollment,
    Organization,
    OrganizationMembership,
    PasswordResetToken,
    RefreshToken,
    Role,
    User,
    UserInvite,
    UserRole,
)
from app.modules.auth.service import DEFAULT_PREFERENCES
from app.modules.content.models import (
    Competency,
    DegreeProgram,
    DegreeProgramTeacher,
    LearningPath,
    Lesson,
    Module,
    Subject,
)
from app.modules.content.service import purge_lessons_runtime_refs
from app.modules.gamification.models import (
    Achievement,
    GamificationSetting,
    LevelDefinition,
    XPTransaction,
)
from app.modules.gamification.service import (
    ensure_gamification_catalog,
    get_or_create_gamification_settings,
)
from app.modules.learning.models import ProgressRecord

admin_blp = Blueprint(
    "admin",
    __name__,
    url_prefix="/api/v1/admin",
    description="SaaS Platform Administration: Dashboard, Users, Orgs, Gamification, Settings",
)


# ---------------------------------------------------------------------------
# Helpers & Scope Guards
# ---------------------------------------------------------------------------


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", (value or "").strip().lower()).strip("-")
    return cleaned[:100] or f"org-{uuid.uuid4().hex[:8]}"


_INTERNAL_LOGO_PATH_RE = re.compile(
    r"^/api/v1/admin/uploads/logos/logo_[0-9a-f]{32}\.(png|jpg|webp|gif)$"
)
_LOGO_FILENAME_RE = re.compile(r"^logo_[0-9a-f]{32}\.(png|jpg|webp|gif)$")
_LOGO_MIME_BY_EXT = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def _detect_image_format(data: bytes) -> tuple[str, str] | None:
    """Inspects magic bytes strictly (never trusts client Content-Type/extension)."""
    if len(data) < 12:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ".gif", "image/gif"
    return None


def _resolve_logos_dir() -> Path:
    configured = str(current_app.config.get("UPLOAD_DIR", "")).strip()
    base = Path(configured) if configured else Path(current_app.instance_path) / "uploads"
    logos_dir = base / "logos"
    logos_dir.mkdir(parents=True, exist_ok=True)
    return logos_dir


def _validate_http_url(value: str | None) -> str:
    clean = (value or "").strip()
    if not clean:
        return ""
    if _INTERNAL_LOGO_PATH_RE.match(clean):
        return clean
    if not (clean.startswith("https://") or clean.startswith("http://")):
        raise ValueError("URL deve começar com http:// ou https:// ou ser um upload válido.")
    return clean


def _managed_org_ids(ctx) -> set[uuid.UUID]:
    if ctx.is_platform_admin:
        return set()
    return ctx.managed_org_ids


def _assert_can_manage_user(ctx, target: User) -> set[uuid.UUID]:
    """Ensures org_admin can only view/manage users within their own managed organizations."""
    if ctx.is_platform_admin:
        return set()
    admin_orgs = _managed_org_ids(ctx)
    if not admin_orgs:
        raise AppError("FORBIDDEN", "Acesso restrito a administradores.", 403)
    target_orgs = {m.organization_id for m in target.memberships}
    if not (target_orgs & admin_orgs):
        raise AppError("FORBIDDEN", "Você não tem permissão para gerenciar este usuário.", 403)
    # org_admin can never modify a platform_admin
    target_global = {ur.role.slug for ur in target.roles if ur.role is not None}
    if ROLE_PLATFORM_ADMIN in target_global:
        raise AppError(
            "FORBIDDEN",
            "Administradores institucionais não podem alterar administradores da plataforma.",
            403,
        )
    return admin_orgs


def _create_invite_token(
    *,
    user: User,
    invited_by_id: uuid.UUID,
    organization_id: uuid.UUID | None = None,
) -> tuple[UserInvite, str]:
    now = utcnow()
    # Revoke prior pending invites for this user
    db.session.execute(
        update(UserInvite)
        .where(UserInvite.user_id == user.id, UserInvite.status == "pending")
        .values(status="revoked")
    )
    raw_token = generate_opaque_token(32)
    invite = UserInvite(
        user_id=user.id,
        organization_id=organization_id,
        email=user.email,
        token_hash=hash_token(raw_token),
        invited_by_id=invited_by_id,
        status="pending",
        expires_at=now + timedelta(hours=72),
    )
    db.session.add(invite)
    db.session.flush()
    return invite, raw_token


def _serialize_admin_user_row(
    user: User,
    org_names: dict[uuid.UUID, str],
    pending_invite_user_ids: set[uuid.UUID],
) -> dict[str, Any]:
    global_roles = sorted({ur.role.slug for ur in user.roles if ur.role is not None})
    memberships = [
        {
            "organization_id": str(m.organization_id),
            "organization_name": org_names.get(m.organization_id, ""),
            "role": m.role,
            "status": m.status,
        }
        for m in user.memberships
    ]
    effective_roles = sorted(
        set(global_roles) | {m["role"] for m in memberships if m["status"] == "active"}
    )
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "avatar_url": user.avatar_url,
        "timezone": user.timezone,
        "roles": global_roles,
        "effective_roles": effective_roles,
        "organizations": memberships,
        "status": user.status,
        "is_active": user.is_active,
        "has_pending_invite": user.id in pending_invite_user_ids,
        "last_login_at": isoformat_utc(user.last_login_at),
        "created_at": isoformat_utc(user.created_at),
    }


def _serialize_admin_org(
    org: Organization,
    counts: dict[str, int] | None = None,
) -> dict[str, Any]:
    base = {
        "id": str(org.id),
        "name": org.name,
        "trade_name": org.trade_name,
        "identifier": org.identifier or "",
        "cnpj": org.cnpj or "",
        "slug": org.slug,
        "description": org.description,
        "logo_url": org.logo_url,
        "contact_email": org.contact_email,
        "contact_phone": org.contact_phone,
        "timezone": org.timezone,
        "status": org.status,
        "is_active": org.is_active,
        "settings": org.settings_json or {},
        "created_at": isoformat_utc(org.created_at),
        "updated_at": isoformat_utc(org.updated_at),
    }
    if counts is not None:
        base.update(counts)
    return base


# ---------------------------------------------------------------------------
# 1. DASHBOARD ADMINISTRATIVO (Dados reais agregados do PostgreSQL)
# ---------------------------------------------------------------------------


@admin_blp.route("/dashboard", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def admin_dashboard():
    ctx = get_current_access()
    days = request.args.get("days", default=30, type=int)
    days = max(0, min(days if days is not None else 30, 365))
    org_filter_raw = request.args.get("organization_id", "").strip()

    scoped_org_ids: set[uuid.UUID] | None = None
    if ctx.is_platform_admin:
        if org_filter_raw:
            scoped_org_ids = {parse_uuid(org_filter_raw, "organization_id")}
    else:
        admin_orgs = _managed_org_ids(ctx)
        if not admin_orgs:
            raise AppError("FORBIDDEN", "Acesso restrito a administradores.", 403)
        if org_filter_raw:
            oid = parse_uuid(org_filter_raw, "organization_id")
            if oid not in admin_orgs:
                raise AppError("FORBIDDEN", "Acesso negado aos indicadores desta instituição.", 403)
            scoped_org_ids = {oid}
        else:
            scoped_org_ids = admin_orgs

    now = utcnow()
    since = now - timedelta(days=days) if days > 0 else None

    # Users in scope
    user_q = select(User).options(
        selectinload(User.roles).selectinload(UserRole.role),
        selectinload(User.memberships),
    ).where(User.deleted_at.is_(None))
    if scoped_org_ids is not None:
        user_q = user_q.where(
            User.id.in_(
                select(OrganizationMembership.user_id).where(
                    OrganizationMembership.organization_id.in_(scoped_org_ids)
                )
            )
        )
    users = db.session.scalars(user_q).all()

    total_users = len(users)
    active_users = sum(1 for u in users if u.status == "active" and u.is_active)
    suspended_users = sum(1 for u in users if u.status == "suspended" or not u.is_active)
    invited_users = sum(1 for u in users if u.status == "invited")
    new_users_period = (
        sum(1 for u in users if u.created_at >= since) if since is not None else total_users
    )

    role_counts = {
        ROLE_STUDENT: 0,
        ROLE_TEACHER: 0,
        ROLE_ORG_ADMIN: 0,
        ROLE_PLATFORM_ADMIN: 0,
    }
    for u in users:
        g_roles = {ur.role.slug for ur in u.roles if ur.role is not None}
        o_roles = {
            m.role
            for m in u.memberships
            if m.status == "active"
            and (scoped_org_ids is None or m.organization_id in scoped_org_ids)
        }
        all_r = g_roles | o_roles
        if ROLE_PLATFORM_ADMIN in all_r:
            role_counts[ROLE_PLATFORM_ADMIN] += 1
        elif ROLE_ORG_ADMIN in all_r:
            role_counts[ROLE_ORG_ADMIN] += 1
        elif ROLE_TEACHER in all_r:
            role_counts[ROLE_TEACHER] += 1
        else:
            role_counts[ROLE_STUDENT] += 1

    # Pending invites
    invite_q = select(func.count(UserInvite.id)).where(
        UserInvite.status == "pending", UserInvite.expires_at > now
    )
    if scoped_org_ids is not None:
        invite_q = invite_q.where(UserInvite.organization_id.in_(scoped_org_ids))
    pending_invites = int(db.session.scalar(invite_q) or 0)

    # Organizations
    org_q = select(Organization)
    if scoped_org_ids is not None:
        org_q = org_q.where(Organization.id.in_(scoped_org_ids))
    orgs = db.session.scalars(org_q).all()
    total_orgs = len(orgs)
    recent_orgs = sum(1 for o in orgs if since is None or o.created_at >= since)

    # Courses, Subjects, Lessons
    course_q = select(DegreeProgram)
    subj_q = select(Subject)
    if scoped_org_ids is not None:
        course_q = course_q.where(DegreeProgram.organization_id.in_(scoped_org_ids))
        subj_q = subj_q.where(Subject.organization_id.in_(scoped_org_ids))
    courses = db.session.scalars(course_q).all()
    subjects = db.session.scalars(subj_q).all()
    subject_ids = [s.id for s in subjects]

    if subject_ids:
        lessons = db.session.scalars(
            select(Lesson)
            .join(Module, Module.id == Lesson.module_id)
            .where(Module.subject_id.in_(subject_ids))
        ).all()
    else:
        lessons = []

    # Recent administrative activities
    audit_q = select(AuditLog)
    if scoped_org_ids is not None:
        audit_q = audit_q.where(AuditLog.organization_id.in_(scoped_org_ids))
    recent_audit_rows = db.session.scalars(
        audit_q.order_by(AuditLog.created_at.desc()).limit(8)
    ).all()
    actor_ids = {r.actor_user_id for r in recent_audit_rows if r.actor_user_id}
    actor_map = (
        {
            u.id: u.full_name
            for u in db.session.scalars(select(User).where(User.id.in_(actor_ids))).all()
        }
        if actor_ids
        else {}
    )

    # AI Provider status
    ai_setting = db.session.scalar(
        select(AIProviderSetting).where(AIProviderSetting.scope == "platform")
    )
    ai_configs = (ai_setting.provider_configs_json or {}) if ai_setting else {}
    configured_ai_providers = [
        pid
        for pid, cfg in ai_configs.items()
        if isinstance(cfg, dict) and cfg.get("encrypted_api_key")
    ]
    active_ai_provider = ai_setting.active_provider if ai_setting else "local"
    active_ai_cfg = ai_configs.get(active_ai_provider, {}) if isinstance(ai_configs, dict) else {}

    return jsonify(
        {
            "period_days": days,
            "kpis": {
                "total_users": total_users,
                "active_users": active_users,
                "suspended_users": suspended_users,
                "invited_users": invited_users,
                "new_users_period": new_users_period,
                "pending_invites": pending_invites,
                "total_organizations": total_orgs,
                "recent_organizations": recent_orgs,
                "total_courses": len(courses),
                "published_courses": sum(1 for c in courses if c.status == "published"),
                "total_subjects": len(subjects),
                "published_subjects": sum(1 for s in subjects if s.status == "published"),
                "total_lessons": len(lessons),
                "published_lessons": sum(1 for ls in lessons if ls.status == "published"),
            },
            "users_by_role": [
                {"role": ROLE_STUDENT, "label": "Estudantes", "count": role_counts[ROLE_STUDENT]},
                {"role": ROLE_TEACHER, "label": "Professores", "count": role_counts[ROLE_TEACHER]},
                {
                    "role": ROLE_ORG_ADMIN,
                    "label": "Admins (Inst.)",
                    "count": role_counts[ROLE_ORG_ADMIN],
                },
                {
                    "role": ROLE_PLATFORM_ADMIN,
                    "label": "Admins (Plat.)",
                    "count": role_counts[ROLE_PLATFORM_ADMIN],
                },
            ],
            "recent_activities": [
                {
                    "id": str(r.id),
                    "action": r.action,
                    "resource_type": r.resource_type,
                    "resource_id": r.resource_id,
                    "actor_name": actor_map.get(r.actor_user_id, "Sistema")
                    if r.actor_user_id
                    else "Sistema",
                    "created_at": isoformat_utc(r.created_at),
                }
                for r in recent_audit_rows
            ],
            "ai_status": {
                "active_provider": active_ai_provider,
                "active_model": ai_setting.active_model if ai_setting else "",
                "configured_count": len(configured_ai_providers),
                "last_check_status": str(active_ai_cfg.get("last_check_status") or "unchecked"),
            },
            "integrations_status": [
                {
                    "provider": "resend",
                    "label": "Resend (E-mail)",
                    "status": serialize_resend_config()["status"],
                },
                {"provider": "kiwify", "label": "Kiwify", "status": "planned"},
                {"provider": "s3", "label": "Armazenamento S3", "status": "planned"},
            ],
        }
    ), 200


# ---------------------------------------------------------------------------
# 2. GESTÃO COMPLETA DE USUÁRIOS & PAPÉIS COM ESCOPO
# ---------------------------------------------------------------------------


class UserMembershipInput(BaseModel):
    organization_id: str
    role: Literal["org_admin", "teacher", "student"] = "student"
    status: Literal["active", "suspended"] = "active"


class AdminCreateUserRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    organization_id: str | None = None
    org_role: Literal["org_admin", "teacher", "student"] = "student"
    global_roles: list[str] = Field(default_factory=lambda: ["student"])
    status: Literal["active", "invited"] = "invited"
    course_ids: list[str] = Field(default_factory=list)
    send_invite: bool = True
    password: str | None = Field(default=None, min_length=8, max_length=128)


class AdminUpdateUserRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    status: Literal["active", "suspended", "invited"] | None = None
    global_roles: list[str] | None = None
    memberships: list[UserMembershipInput] | None = None
    course_ids: list[str] | None = None


class AdminUserStatusRequest(BaseModel):
    status: Literal["active", "suspended"]


@admin_blp.route("/users", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def admin_list_users_v2():
    ctx = get_current_access()
    page, per_page = parse_pagination()
    q_text = request.args.get("q", "").strip()
    org_filter_raw = request.args.get("organization_id", "").strip()
    role_filter = request.args.get("role", "").strip().lower()
    status_filter = request.args.get("status", "").strip().lower()
    days = request.args.get("days", default=0, type=int) or 0
    sort_by = request.args.get("sort", "newest").strip().lower()

    query = select(User).where(User.deleted_at.is_(None))

    if ctx.is_platform_admin:
        if org_filter_raw:
            oid = parse_uuid(org_filter_raw, "organization_id")
            query = query.where(
                User.id.in_(
                    select(OrganizationMembership.user_id).where(
                        OrganizationMembership.organization_id == oid
                    )
                )
            )
    else:
        admin_orgs = _managed_org_ids(ctx)
        if not admin_orgs:
            return jsonify(paginated_payload([], 0, page, per_page)), 200
        if org_filter_raw:
            oid = parse_uuid(org_filter_raw, "organization_id")
            if oid not in admin_orgs:
                raise AppError("FORBIDDEN", "Acesso negado aos usuários desta instituição.", 403)
            target_orgs = {oid}
        else:
            target_orgs = admin_orgs
        query = query.where(
            User.id.in_(
                select(OrganizationMembership.user_id).where(
                    OrganizationMembership.organization_id.in_(target_orgs)
                )
            )
        )

    if q_text:
        pattern = f"%{q_text}%"
        query = query.where(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))

    if status_filter in {"active", "suspended", "invited"}:
        query = query.where(User.status == status_filter)

    if days > 0:
        query = query.where(User.created_at >= utcnow() - timedelta(days=min(days, 365)))

    if role_filter in SYSTEM_ROLES:
        global_match = select(UserRole.user_id).join(Role, Role.id == UserRole.role_id).where(
            Role.slug == role_filter
        )
        org_match = select(OrganizationMembership.user_id).where(
            OrganizationMembership.role == role_filter,
            OrganizationMembership.status == "active",
        )
        query = query.where(or_(User.id.in_(global_match), User.id.in_(org_match)))

    total = int(db.session.scalar(select(func.count()).select_from(query.subquery())) or 0)

    order_map = {
        "oldest": User.created_at.asc(),
        "name_asc": User.full_name.asc(),
        "name_desc": User.full_name.desc(),
        "last_login": User.last_login_at.desc().nullslast(),
    }
    order_clause = order_map.get(sort_by, User.created_at.desc())

    rows = db.session.scalars(
        query.options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .order_by(order_clause)
        .offset((page - 1) * per_page)
        .limit(per_page)
    ).all()

    org_ids = {m.organization_id for u in rows for m in u.memberships}
    org_names = (
        {
            o.id: o.name
            for o in db.session.scalars(
                select(Organization).where(Organization.id.in_(org_ids))
            ).all()
        }
        if org_ids
        else {}
    )
    user_ids = [u.id for u in rows]
    pending_invite_uids = (
        set(
            db.session.scalars(
                select(UserInvite.user_id).where(
                    UserInvite.user_id.in_(user_ids),
                    UserInvite.status == "pending",
                    UserInvite.expires_at > utcnow(),
                )
            ).all()
        )
        if user_ids
        else set()
    )

    items = [_serialize_admin_user_row(u, org_names, pending_invite_uids) for u in rows]
    return jsonify(paginated_payload(items, total, page, per_page)), 200


@admin_blp.route("/users", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def admin_create_user():
    ctx = get_current_access()
    payload = AdminCreateUserRequest.model_validate(request.get_json(silent=True) or {})
    normalized_email = str(payload.email).strip().lower()

    if db.session.scalar(select(User).where(User.email == normalized_email)) is not None:
        raise AppError("EMAIL_TAKEN", "Este e-mail já está cadastrado na plataforma.", 409)

    invalid_roles = [r for r in payload.global_roles if r not in SYSTEM_ROLES]
    if invalid_roles:
        raise AppError("INVALID_ROLE", f"Papéis inválidos: {', '.join(invalid_roles)}.", 422)

    org_id: uuid.UUID | None = None
    if payload.organization_id:
        org_id = parse_uuid(payload.organization_id, "organization_id")
        org = db.session.get(Organization, org_id)
        if org is None:
            raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)

    # Anti-privilege-escalation & tenant enforcement for org_admin
    if not ctx.is_platform_admin:
        admin_orgs = _managed_org_ids(ctx)
        if ROLE_PLATFORM_ADMIN in payload.global_roles:
            raise AppError(
                "FORBIDDEN",
                "Apenas administradores da plataforma podem atribuir o papel platform_admin.",
                403,
            )
        if org_id is None or org_id not in admin_orgs:
            raise AppError(
                "FORBIDDEN",
                "Selecione uma instituição que você administra para cadastrar este usuário.",
                403,
            )
        effective_global_roles = [ROLE_STUDENT]
    else:
        effective_global_roles = sorted(set(payload.global_roles or [ROLE_STUDENT]))

    has_password = bool(payload.password)
    initial_status = "active" if has_password and payload.status == "active" else (
        "invited" if payload.send_invite and not has_password else payload.status
    )
    raw_pw = payload.password if payload.password else generate_opaque_token(32)

    roles_map = ensure_system_roles()
    user = User(
        email=normalized_email,
        password_hash=hash_password(raw_pw),
        full_name=payload.full_name.strip(),
        timezone="America/Sao_Paulo",
        daily_goal_xp=50,
        preferences=dict(DEFAULT_PREFERENCES),
        status=initial_status,
        is_active=(initial_status != "suspended"),
    )
    db.session.add(user)
    db.session.flush()

    for rslug in effective_global_roles:
        db.session.add(UserRole(user_id=user.id, role_id=roles_map[rslug].id))

    if org_id is not None:
        db.session.add(
            OrganizationMembership(
                organization_id=org_id,
                user_id=user.id,
                role=payload.org_role,
                status="active",
            )
        )

    # Optional course associations (for teachers/authors)
    for cid_raw in payload.course_ids:
        cid = parse_uuid(cid_raw, "course_ids[]")
        dp = db.session.get(DegreeProgram, cid)
        if dp is None:
            continue
        if not ctx.is_platform_admin and dp.organization_id not in _managed_org_ids(ctx):
            raise AppError("FORBIDDEN", "Curso fora do escopo da sua instituição.", 403)
        db.session.add(DegreeProgramTeacher(degree_program_id=dp.id, user_id=user.id))

    invite_url = None
    invite_expires_at = None
    if payload.send_invite and not has_password:
        invite, raw_token = _create_invite_token(
            user=user, invited_by_id=ctx.user_id, organization_id=org_id
        )
        invite_url = f"/auth?invite={raw_token}"
        invite_expires_at = isoformat_utc(invite.expires_at)

    record_audit_log(
        "admin.user_created",
        "user",
        user.id,
        actor_user_id=ctx.user_id,
        organization_id=org_id,
        metadata={
            "roles": effective_global_roles,
            "org_role": payload.org_role if org_id else None,
            "status": initial_status,
            "invite_created": bool(invite_url),
        },
    )
    db.session.commit()

    refreshed = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == user.id)
    )
    org_names = (
        {org_id: db.session.get(Organization, org_id).name}
        if org_id and db.session.get(Organization, org_id)
        else {}
    )
    email_sent = False
    email_error: str | None = None
    if invite_url:
        mail_res = send_invite_email(
            to_email=user.email,
            full_name=user.full_name,
            invite_path=invite_url,
            org_name=org_names.get(org_id) if org_id else None,
        )
        email_sent = mail_res.sent
        email_error = mail_res.error

    pending_set = {user.id} if invite_url else set()
    body = _serialize_admin_user_row(refreshed, org_names, pending_set)
    body["invite_url"] = invite_url
    body["invite_expires_at"] = invite_expires_at
    body["email_sent"] = email_sent
    body["email_error"] = email_error
    return jsonify(body), 201


@admin_blp.route("/users/<user_id>", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def admin_get_user_detail(user_id: str):
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)
    _assert_can_manage_user(ctx, user)

    org_ids = {m.organization_id for m in user.memberships}
    org_names = (
        {
            o.id: o.name
            for o in db.session.scalars(
                select(Organization).where(Organization.id.in_(org_ids))
            ).all()
        }
        if org_ids
        else {}
    )

    course_rows = db.session.scalars(
        select(DegreeProgram)
        .join(DegreeProgramTeacher, DegreeProgramTeacher.degree_program_id == DegreeProgram.id)
        .where(DegreeProgramTeacher.user_id == user.id)
    ).all()

    invites = db.session.scalars(
        select(UserInvite)
        .where(UserInvite.user_id == user.id)
        .order_by(UserInvite.created_at.desc())
        .limit(5)
    ).all()

    history = db.session.scalars(
        select(AuditLog)
        .where(or_(AuditLog.resource_id == str(user.id), AuditLog.actor_user_id == user.id))
        .order_by(AuditLog.created_at.desc())
        .limit(15)
    ).all()

    total_xp = int(
        db.session.scalar(
            select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                XPTransaction.user_id == user.id
            )
        )
        or 0
    )
    completed_lessons = int(
        db.session.scalar(
            select(func.count(ProgressRecord.id)).where(
                ProgressRecord.user_id == user.id,
                ProgressRecord.status == "completed",
            )
        )
        or 0
    )

    now = utcnow()
    pending_ids = {
        user.id for i in invites if i.status == "pending" and i.expires_at > now
    }
    base = _serialize_admin_user_row(user, org_names, pending_ids)
    return jsonify(
        {
            **base,
            "courses": [
                {"id": str(c.id), "title": c.title, "code": c.code, "status": c.status}
                for c in course_rows
            ],
            "invites": [
                {
                    "id": str(i.id),
                    "status": (
                        "expired"
                        if i.status == "pending" and i.expires_at <= now
                        else i.status
                    ),
                    "expires_at": isoformat_utc(i.expires_at),
                    "accepted_at": isoformat_utc(i.accepted_at),
                    "created_at": isoformat_utc(i.created_at),
                }
                for i in invites
            ],
            "activity_summary": {
                "total_xp": total_xp,
                "completed_lessons": completed_lessons,
            },
            "audit_history": [
                {
                    "id": str(a.id),
                    "action": a.action,
                    "resource_type": a.resource_type,
                    "metadata": a.metadata_json,
                    "created_at": isoformat_utc(a.created_at),
                }
                for a in history
            ],
        }
    ), 200


@admin_blp.route("/users/<user_id>", methods=["PATCH"])
@require_roles("platform_admin", "org_admin")
def admin_update_user(user_id: str):
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    payload = AdminUpdateUserRequest.model_validate(request.get_json(silent=True) or {})

    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)

    admin_orgs = _assert_can_manage_user(ctx, user)
    before_snapshot = {
        "full_name": user.full_name,
        "status": user.status,
        "roles": sorted({ur.role.slug for ur in user.roles if ur.role is not None}),
    }

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()

    if payload.status is not None:
        if user.id == ctx.user_id and payload.status == "suspended":
            raise AppError(
                "SELF_SUSPEND_FORBIDDEN", "Você não pode suspender sua própria conta.", 400
            )
        user.status = payload.status
        user.is_active = payload.status != "suspended"
        if payload.status == "suspended":
            db.session.execute(
                update(RefreshToken)
                .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
                .values(revoked_at=utcnow())
            )

    if payload.global_roles is not None:
        if not ctx.is_platform_admin:
            raise AppError(
                "FORBIDDEN",
                "Apenas administradores da plataforma podem alterar papéis globais.",
                403,
            )
        invalid = [r for r in payload.global_roles if r not in SYSTEM_ROLES]
        if invalid:
            raise AppError("INVALID_ROLE", f"Papéis inválidos: {', '.join(invalid)}.", 422)
        next_roles = sorted(set(payload.global_roles))
        if not next_roles:
            raise AppError("INVALID_ROLE", "Informe ao menos um papel.", 422)
        if user.id == ctx.user_id and ROLE_PLATFORM_ADMIN not in next_roles:
            raise AppError(
                "SELF_DEMOTE_FORBIDDEN",
                "Você não pode remover seu próprio papel de administrador da plataforma.",
                400,
            )
        roles_map = ensure_system_roles()
        for existing_ur in list(user.roles):
            db.session.delete(existing_ur)
        db.session.flush()
        for rslug in next_roles:
            db.session.add(UserRole(user_id=user.id, role_id=roles_map[rslug].id))

    if payload.memberships is not None:
        if ctx.is_platform_admin:
            for existing_m in list(user.memberships):
                db.session.delete(existing_m)
            db.session.flush()
            seen_orgs: set[uuid.UUID] = set()
            for m_in in payload.memberships:
                oid = parse_uuid(m_in.organization_id, "memberships[].organization_id")
                if oid in seen_orgs:
                    continue
                if db.session.get(Organization, oid) is None:
                    raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)
                seen_orgs.add(oid)
                db.session.add(
                    OrganizationMembership(
                        organization_id=oid,
                        user_id=user.id,
                        role=m_in.role,
                        status=m_in.status,
                    )
                )
        else:
            # org_admin can only update memberships inside their own managed organizations
            for m_in in payload.memberships:
                oid = parse_uuid(m_in.organization_id, "memberships[].organization_id")
                if oid not in admin_orgs:
                    raise AppError(
                        "FORBIDDEN",
                        "Você não pode alterar vínculos de outra instituição.",
                        403,
                    )
                existing = next((m for m in user.memberships if m.organization_id == oid), None)
                if existing is not None:
                    existing.role = m_in.role
                    existing.status = m_in.status
                else:
                    db.session.add(
                        OrganizationMembership(
                            organization_id=oid,
                            user_id=user.id,
                            role=m_in.role,
                            status=m_in.status,
                        )
                    )

    if payload.course_ids is not None:
        existing_links = db.session.scalars(
            select(DegreeProgramTeacher).where(DegreeProgramTeacher.user_id == user.id)
        ).all()
        for link in existing_links:
            dp = db.session.get(DegreeProgram, link.degree_program_id)
            if ctx.is_platform_admin or (dp and dp.organization_id in admin_orgs):
                db.session.delete(link)
        db.session.flush()
        for cid_raw in set(payload.course_ids):
            cid = parse_uuid(cid_raw, "course_ids[]")
            dp = db.session.get(DegreeProgram, cid)
            if dp is None:
                continue
            if not ctx.is_platform_admin and dp.organization_id not in admin_orgs:
                raise AppError("FORBIDDEN", "Curso fora do escopo da sua instituição.", 403)
            db.session.add(DegreeProgramTeacher(degree_program_id=dp.id, user_id=user.id))

    db.session.flush()
    after_snapshot = {
        "full_name": user.full_name,
        "status": user.status,
        "roles": (
            sorted(set(payload.global_roles))
            if payload.global_roles is not None
            else before_snapshot["roles"]
        ),
    }
    record_audit_log(
        "admin.user_updated",
        "user",
        user.id,
        actor_user_id=ctx.user_id,
        metadata={"before": before_snapshot, "after": after_snapshot},
    )
    db.session.commit()
    return admin_get_user_detail(str(user.id))


@admin_blp.route("/users/<user_id>/status", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def admin_change_user_status(user_id: str):
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    payload = AdminUserStatusRequest.model_validate(request.get_json(silent=True) or {})

    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)
    _assert_can_manage_user(ctx, user)

    if user.id == ctx.user_id and payload.status == "suspended":
        raise AppError("SELF_SUSPEND_FORBIDDEN", "Você não pode suspender sua própria conta.", 400)

    previous_status = user.status
    user.status = payload.status
    user.is_active = payload.status == "active"

    if payload.status == "suspended":
        db.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=utcnow())
        )

    action = "admin.user_suspended" if payload.status == "suspended" else "admin.user_activated"
    record_audit_log(
        action,
        "user",
        user.id,
        actor_user_id=ctx.user_id,
        metadata={"before": previous_status, "after": payload.status},
    )
    db.session.commit()
    return jsonify({"id": str(user.id), "status": user.status, "is_active": user.is_active}), 200


@admin_blp.route("/users/<user_id>/invite", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def admin_send_user_invite(user_id: str):
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)
    _assert_can_manage_user(ctx, user)

    primary_org = user.memberships[0].organization_id if user.memberships else None
    invite, raw_token = _create_invite_token(
        user=user, invited_by_id=ctx.user_id, organization_id=primary_org
    )
    if user.status == "suspended":
        user.status = "invited"
        user.is_active = True

    invite_path = f"/auth?invite={raw_token}"
    org_obj = db.session.get(Organization, primary_org) if primary_org else None
    mail_res = send_invite_email(
        to_email=user.email,
        full_name=user.full_name,
        invite_path=invite_path,
        org_name=org_obj.name if org_obj else None,
    )
    record_audit_log(
        "admin.user_invite_sent",
        "user",
        user.id,
        actor_user_id=ctx.user_id,
        organization_id=primary_org,
        metadata={"invite_id": str(invite.id), "email_sent": mail_res.sent},
    )
    db.session.commit()
    return jsonify(
        {
            "invite_id": str(invite.id),
            "invite_url": invite_path,
            "expires_at": isoformat_utc(invite.expires_at),
            "email_sent": mail_res.sent,
            "email_error": mail_res.error,
            "message": (
                "Convite enviado por e-mail via Resend (validade de 72 horas)."
                if mail_res.sent
                else "Convite gerado com validade de 72 horas."
            ),
        }
    ), 200


@admin_blp.route("/users/<user_id>/reset-access", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def admin_reset_user_access(user_id: str):
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)
    _assert_can_manage_user(ctx, user)

    now = utcnow()
    db.session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    raw_token = generate_opaque_token(32)
    reset_entry = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(hours=24),
    )
    db.session.add(reset_entry)
    reset_path = f"/auth?reset={raw_token}"
    mail_res = send_password_reset_email(
        to_email=user.email,
        full_name=user.full_name,
        reset_path=reset_path,
    )
    record_audit_log(
        "admin.user_access_reset",
        "user",
        user.id,
        actor_user_id=ctx.user_id,
        metadata={"email_sent": mail_res.sent},
    )
    db.session.commit()
    return jsonify(
        {
            "reset_url": reset_path,
            "expires_at": isoformat_utc(reset_entry.expires_at),
            "email_sent": mail_res.sent,
            "email_error": mail_res.error,
            "message": (
                "Sessões encerradas e e-mail de redefinição enviado via Resend."
                if mail_res.sent
                else "Sessões encerradas e link temporário de redefinição gerado."
            ),
        }
    ), 200


@admin_blp.route("/users/<user_id>", methods=["DELETE"])
@require_roles("platform_admin", "org_admin")
def admin_anonymize_user(user_id: str):
    """LGPD-safe administrative deactivation & PII anonymization (never deletes audit history)."""
    ctx = get_current_access()
    uid = parse_uuid(user_id, "user_id")
    user = db.session.scalar(
        select(User)
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.memberships),
        )
        .where(User.id == uid, User.deleted_at.is_(None))
    )
    if user is None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)
    _assert_can_manage_user(ctx, user)

    if user.id == ctx.user_id:
        raise AppError(
            "SELF_DELETE_FORBIDDEN", "Use a seção Privacidade para encerrar sua conta.", 400
        )

    now = utcnow()
    user.email = f"deleted+{uuid.uuid4().hex}@anonymized.invalid"
    user.full_name = "Usuário Removido"
    user.avatar_url = None
    user.status = "suspended"
    user.is_active = False
    user.deleted_at = now
    db.session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    record_audit_log("admin.user_anonymized", "user", user.id, actor_user_id=ctx.user_id)
    db.session.commit()
    return jsonify({"message": "Usuário desativado e dados pessoais anonimizados."}), 200


# ---------------------------------------------------------------------------
# 3. GESTÃO COMPLETA DE INSTITUIÇÕES & ISOLAMENTO MULTI-TENANT
# ---------------------------------------------------------------------------


class AdminCreateOrgRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    trade_name: str = Field(default="", max_length=160)
    identifier: str | None = Field(default=None, max_length=64)
    cnpj: str | None = Field(default=None, max_length=32)
    slug: str | None = Field(default=None, min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    logo_url: str = Field(default="", max_length=512)
    contact_email: str = Field(default="", max_length=255)
    contact_phone: str = Field(default="", max_length=40)
    timezone: str = Field(default="America/Sao_Paulo", max_length=64)
    status: Literal["active", "suspended", "archived"] = "active"

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: str) -> str:
        return _validate_http_url(v)


class AdminUpdateOrgRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    trade_name: str | None = Field(default=None, max_length=160)
    identifier: str | None = Field(default=None, max_length=64)
    cnpj: str | None = Field(default=None, max_length=32)
    slug: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    logo_url: str | None = Field(default=None, max_length=512)
    contact_email: str | None = Field(default=None, max_length=255)
    contact_phone: str | None = Field(default=None, max_length=40)
    timezone: str | None = Field(default=None, max_length=64)
    status: Literal["active", "suspended", "archived"] | None = None
    settings: dict[str, Any] | None = None

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_http_url(v)


class AdminOrgStatusRequest(BaseModel):
    status: Literal["active", "suspended", "archived"]


@admin_blp.route("/organizations", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def admin_list_organizations():
    ctx = get_current_access()
    page, per_page = parse_pagination()
    q_text = request.args.get("q", "").strip()
    status_filter = request.args.get("status", "").strip().lower()

    query = select(Organization)
    if not ctx.is_platform_admin:
        admin_orgs = _managed_org_ids(ctx)
        if not admin_orgs:
            return jsonify(paginated_payload([], 0, page, per_page)), 200
        query = query.where(Organization.id.in_(admin_orgs))

    if q_text:
        pattern = f"%{q_text}%"
        query = query.where(
            or_(
                Organization.name.ilike(pattern),
                Organization.trade_name.ilike(pattern),
                Organization.slug.ilike(pattern),
                Organization.identifier.ilike(pattern),
            )
        )
    if status_filter in {"active", "suspended", "archived"}:
        query = query.where(Organization.status == status_filter)

    total = int(db.session.scalar(select(func.count()).select_from(query.subquery())) or 0)
    orgs = db.session.scalars(
        query.order_by(Organization.name.asc()).offset((page - 1) * per_page).limit(per_page)
    ).all()

    org_ids = [o.id for o in orgs]
    users_by_org: dict[uuid.UUID, int] = {}
    courses_by_org: dict[uuid.UUID, int] = {}
    if org_ids:
        for oid, cnt in db.session.execute(
            select(OrganizationMembership.organization_id, func.count(OrganizationMembership.id))
            .where(OrganizationMembership.organization_id.in_(org_ids))
            .group_by(OrganizationMembership.organization_id)
        ).all():
            users_by_org[oid] = int(cnt)
        for oid, cnt in db.session.execute(
            select(DegreeProgram.organization_id, func.count(DegreeProgram.id))
            .where(DegreeProgram.organization_id.in_(org_ids))
            .group_by(DegreeProgram.organization_id)
        ).all():
            if oid is not None:
                courses_by_org[oid] = int(cnt)

    items = [
        _serialize_admin_org(
            o,
            {
                "users_count": users_by_org.get(o.id, 0),
                "courses_count": courses_by_org.get(o.id, 0),
            },
        )
        for o in orgs
    ]
    return jsonify(paginated_payload(items, total, page, per_page)), 200


@admin_blp.route("/organizations", methods=["POST"])
@require_roles("platform_admin")
def admin_create_organization():
    ctx = get_current_access()
    payload = AdminCreateOrgRequest.model_validate(request.get_json(silent=True) or {})
    slug = _slugify(payload.slug or payload.name)

    if db.session.scalar(select(Organization).where(Organization.slug == slug)) is not None:
        raise AppError("ORG_SLUG_TAKEN", "Já existe uma instituição com este slug.", 409)

    clean_identifier = (payload.identifier or "").strip().upper() or None
    if clean_identifier:
        exists_id = db.session.scalar(
            select(Organization).where(Organization.identifier == clean_identifier)
        )
        if exists_id is not None:
            raise AppError(
                "ORG_IDENTIFIER_TAKEN",
                "Já existe uma instituição com este identificador.",
                409,
            )

    tz = safe_zoneinfo(payload.timezone)
    org = Organization(
        name=payload.name.strip(),
        trade_name=payload.trade_name.strip(),
        identifier=clean_identifier,
        cnpj=(payload.cnpj or "").strip() or None,
        slug=slug,
        description=payload.description.strip(),
        logo_url=payload.logo_url,
        contact_email=payload.contact_email.strip().lower(),
        contact_phone=payload.contact_phone.strip(),
        timezone=tz.key,
        status=payload.status,
        is_active=(payload.status == "active"),
        settings_json={},
    )
    db.session.add(org)
    db.session.flush()
    record_audit_log(
        "admin.org_created",
        "organization",
        org.id,
        actor_user_id=ctx.user_id,
        organization_id=org.id,
        metadata={"slug": org.slug, "status": org.status},
    )
    db.session.commit()
    return jsonify(_serialize_admin_org(org, {"users_count": 0, "courses_count": 0})), 201


@admin_blp.route("/organizations/<org_id>", methods=["GET"])
@require_roles("platform_admin", "org_admin")
def admin_get_organization_detail(org_id: str):
    ctx = get_current_access()
    oid = parse_uuid(org_id, "org_id")
    if not ctx.can_manage_org(oid):
        raise AppError("FORBIDDEN", "Acesso negado a esta instituição.", 403)

    org = db.session.get(Organization, oid)
    if org is None:
        raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)

    memberships = db.session.scalars(
        select(OrganizationMembership)
        .options(selectinload(OrganizationMembership.user))
        .where(OrganizationMembership.organization_id == oid)
        .order_by(OrganizationMembership.created_at.desc())
    ).all()

    active_members = [m for m in memberships if m.user is not None and m.user.deleted_at is None]
    admins = [m for m in active_members if m.role == ROLE_ORG_ADMIN]
    teachers = [m for m in active_members if m.role == ROLE_TEACHER]
    students = [m for m in active_members if m.role == ROLE_STUDENT]

    now = utcnow()
    pending_invites = db.session.scalars(
        select(UserInvite)
        .where(
            UserInvite.organization_id == oid,
            UserInvite.status == "pending",
            UserInvite.expires_at > now,
        )
        .order_by(UserInvite.created_at.desc())
    ).all()

    courses = db.session.scalars(
        select(DegreeProgram)
        .where(DegreeProgram.organization_id == oid)
        .order_by(DegreeProgram.created_at.desc())
    ).all()
    subjects = db.session.scalars(select(Subject).where(Subject.organization_id == oid)).all()
    published_subjects = sum(1 for s in subjects if s.status == "published")
    classes_count = int(
        db.session.scalar(select(func.count(ClassRoom.id)).where(ClassRoom.organization_id == oid))
        or 0
    )
    enrollments_count = int(
        db.session.scalar(
            select(func.count(Enrollment.id)).where(Enrollment.organization_id == oid)
        )
        or 0
    )
    trails_count = int(
        db.session.scalar(
            select(func.count(LearningPath.id)).where(LearningPath.organization_id == oid)
        )
        or 0
    )

    audit_rows = db.session.scalars(
        select(AuditLog)
        .where(AuditLog.organization_id == oid)
        .order_by(AuditLog.created_at.desc())
        .limit(25)
    ).all()

    def _ser_member(m: OrganizationMembership) -> dict[str, Any]:
        return {
            "user_id": str(m.user.id),
            "full_name": m.user.full_name,
            "email": m.user.email,
            "role": m.role,
            "status": m.user.status,
            "membership_status": m.status,
            "created_at": isoformat_utc(m.created_at),
        }

    return jsonify(
        {
            "organization": _serialize_admin_org(org),
            "summary": {
                "total_users": len(active_members),
                "admins_count": len(admins),
                "teachers_count": len(teachers),
                "students_count": len(students),
                "pending_invites_count": len(pending_invites),
                "courses_count": len(courses),
                "subjects_count": len(subjects),
                "published_subjects_count": published_subjects,
                "classes_count": classes_count,
                "enrollments_count": enrollments_count,
                "trails_count": trails_count,
            },
            "users": [_ser_member(m) for m in active_members],
            "admins": [_ser_member(m) for m in admins],
            "pending_invites": [
                {
                    "id": str(inv.id),
                    "email": inv.email,
                    "expires_at": isoformat_utc(inv.expires_at),
                    "created_at": isoformat_utc(inv.created_at),
                }
                for inv in pending_invites
            ],
            "courses": [
                {
                    "id": str(c.id),
                    "title": c.title,
                    "code": c.code,
                    "status": c.status,
                    "created_at": isoformat_utc(c.created_at),
                }
                for c in courses
            ],
            "audit_logs": [
                {
                    "id": str(a.id),
                    "action": a.action,
                    "resource_type": a.resource_type,
                    "resource_id": a.resource_id,
                    "metadata": a.metadata_json,
                    "created_at": isoformat_utc(a.created_at),
                }
                for a in audit_rows
            ],
        }
    ), 200


@admin_blp.route("/organizations/<org_id>", methods=["PATCH"])
@require_roles("platform_admin", "org_admin")
def admin_update_organization(org_id: str):
    ctx = get_current_access()
    oid = parse_uuid(org_id, "org_id")
    if not ctx.can_manage_org(oid):
        raise AppError("FORBIDDEN", "Acesso negado para editar esta instituição.", 403)

    org = db.session.get(Organization, oid)
    if org is None:
        raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)

    payload = AdminUpdateOrgRequest.model_validate(request.get_json(silent=True) or {})
    if payload.slug is not None:
        new_slug = _slugify(payload.slug)
        conflict = db.session.scalar(
            select(Organization).where(Organization.slug == new_slug, Organization.id != oid)
        )
        if conflict is not None:
            raise AppError("ORG_SLUG_TAKEN", "Já existe outra instituição com este slug.", 409)
        org.slug = new_slug
    if payload.identifier is not None:
        clean_id = payload.identifier.strip().upper() or None
        if clean_id:
            conflict_id = db.session.scalar(
                select(Organization).where(
                    Organization.identifier == clean_id, Organization.id != oid
                )
            )
            if conflict_id is not None:
                raise AppError(
                    "ORG_IDENTIFIER_TAKEN",
                    "Já existe outra instituição com este identificador.",
                    409,
                )
        org.identifier = clean_id

    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.trade_name is not None:
        org.trade_name = payload.trade_name.strip()
    if payload.cnpj is not None:
        org.cnpj = payload.cnpj.strip() or None
    if payload.description is not None:
        org.description = payload.description.strip()
    if payload.logo_url is not None:
        org.logo_url = payload.logo_url
    if payload.contact_email is not None:
        org.contact_email = payload.contact_email.strip().lower()
    if payload.contact_phone is not None:
        org.contact_phone = payload.contact_phone.strip()
    if payload.timezone is not None:
        org.timezone = safe_zoneinfo(payload.timezone).key
    if payload.status is not None:
        org.status = payload.status
        org.is_active = payload.status == "active"
    if payload.settings is not None:
        org.settings_json = dict(payload.settings)

    record_audit_log(
        "admin.org_updated",
        "organization",
        org.id,
        actor_user_id=ctx.user_id,
        organization_id=org.id,
        metadata={"status": org.status},
    )
    db.session.commit()
    return jsonify(_serialize_admin_org(org)), 200


@admin_blp.route("/organizations/<org_id>/status", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def admin_change_org_status(org_id: str):
    """Changes institution status (active/suspended/archived) without deleting data."""
    ctx = get_current_access()
    oid = parse_uuid(org_id, "org_id")
    if not ctx.can_manage_org(oid):
        raise AppError("FORBIDDEN", "Acesso negado para alterar o status desta instituição.", 403)

    org = db.session.get(Organization, oid)
    if org is None:
        raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)

    payload = AdminOrgStatusRequest.model_validate(request.get_json(silent=True) or {})
    prev_status = org.status
    org.status = payload.status
    org.is_active = payload.status == "active"

    record_audit_log(
        f"admin.org_{payload.status}",
        "organization",
        org.id,
        actor_user_id=ctx.user_id,
        organization_id=org.id,
        metadata={"before": prev_status, "after": payload.status},
    )
    db.session.commit()
    return jsonify(_serialize_admin_org(org)), 200


class AdminDeleteOrgRequest(BaseModel):
    content_action: Literal["unlink", "delete_all"] | None = None
    target_organization_id: str | None = None
    confirm_name: str | None = Field(default=None, max_length=200)


@admin_blp.route("/organizations/<org_id>", methods=["DELETE"])
@require_roles("platform_admin")
def admin_delete_organization(org_id: str):
    """Safely deletes an institution with explicit handling of linked courses and accounts.

    User accounts (`users`) and audit history (`audit_logs`) are NEVER deleted:
    - Memberships (`organization_memberships`) to this institution are cleanly removed.
    - Pending invites for this institution are revoked.
    - Linked courses/subjects/trails/competencies are either preserved (`content_action="unlink"`,
      moved to `target_organization_id` or global scope) or purged (`content_action="delete_all"`).
    """
    ctx = get_current_access()
    oid = parse_uuid(org_id, "org_id")
    org = db.session.get(Organization, oid)
    if org is None:
        raise AppError("ORG_NOT_FOUND", "Instituição não encontrada.", 404)

    raw_body = request.get_json(silent=True) or {}
    if not raw_body and request.args:
        raw_body = {
            "content_action": request.args.get("content_action") or None,
            "target_organization_id": request.args.get("target_organization_id") or None,
            "confirm_name": request.args.get("confirm_name") or None,
        }
    payload = AdminDeleteOrgRequest.model_validate(raw_body)

    members_count = int(
        db.session.scalar(
            select(func.count(OrganizationMembership.id)).where(
                OrganizationMembership.organization_id == oid
            )
        )
        or 0
    )
    classes_count = int(
        db.session.scalar(select(func.count(ClassRoom.id)).where(ClassRoom.organization_id == oid))
        or 0
    )
    courses_ids = list(
        db.session.scalars(
            select(DegreeProgram.id).where(DegreeProgram.organization_id == oid)
        ).all()
    )
    subject_ids = list(
        db.session.scalars(
            select(Subject.id).where(
                or_(
                    Subject.organization_id == oid,
                    Subject.degree_program_id.in_(courses_ids) if courses_ids else False,
                )
            )
        ).all()
    )
    trails_ids = list(
        db.session.scalars(
            select(LearningPath.id).where(
                or_(
                    LearningPath.organization_id == oid,
                    LearningPath.degree_program_id.in_(courses_ids) if courses_ids else False,
                    LearningPath.subject_id.in_(subject_ids) if subject_ids else False,
                )
            )
        ).all()
    )
    competency_ids = list(
        db.session.scalars(
            select(Competency.id).where(
                or_(
                    Competency.organization_id == oid,
                    Competency.subject_id.in_(subject_ids) if subject_ids else False,
                )
            )
        ).all()
    )

    has_content = bool(courses_ids or subject_ids or trails_ids or competency_ids)
    has_dependencies = has_content or members_count > 0 or classes_count > 0

    if has_dependencies and payload.content_action is None:
        raise AppError(
            "ORG_HAS_DEPENDENCIES",
            (
                "Esta instituição possui vínculos ativos. Escolha se deseja preservar os cursos "
                "(desvincular/transferir) ou excluir tudo em cascata e confirme o nome."
            ),
            409,
            details={
                "members_count": members_count,
                "classes_count": classes_count,
                "courses_count": len(courses_ids),
                "subjects_count": len(subject_ids),
                "trails_count": len(trails_ids),
            },
        )

    if has_dependencies:
        expected_tokens = {org.name.strip().lower(), org.slug.strip().lower()}
        provided_confirm = (payload.confirm_name or "").strip().lower()
        if provided_confirm not in expected_tokens:
            raise AppError(
                "CONFIRMATION_REQUIRED",
                f"Para excluir esta instituição, confirme digitando '{org.name}' ou '{org.slug}'.",
                422,
            )

    target_org_id: uuid.UUID | None = None
    if payload.target_organization_id:
        if payload.content_action != "unlink":
            raise AppError(
                "VALIDATION_ERROR",
                "target_organization_id só pode ser usado com content_action='unlink'.",
                422,
            )
        target_org_id = parse_uuid(payload.target_organization_id, "target_organization_id")
        if target_org_id == oid:
            raise AppError(
                "VALIDATION_ERROR",
                "A instituição de destino deve ser diferente da instituição excluída.",
                422,
            )
        if db.session.get(Organization, target_org_id) is None:
            raise AppError("ORG_NOT_FOUND", "Instituição de destino não encontrada.", 404)

    # 1. Revoke pending invites associated with this institution
    db.session.execute(
        update(UserInvite)
        .where(UserInvite.organization_id == oid, UserInvite.status == "pending")
        .values(status="revoked", organization_id=None)
    )

    # 2. Handle linked courses, subjects, competencies and learning paths
    action_taken = payload.content_action or "empty_delete"
    if has_content:
        if payload.content_action == "unlink":
            if courses_ids:
                db.session.execute(
                    update(DegreeProgram)
                    .where(DegreeProgram.id.in_(courses_ids))
                    .values(organization_id=target_org_id)
                )
            if subject_ids:
                db.session.execute(
                    update(Subject)
                    .where(Subject.id.in_(subject_ids))
                    .values(organization_id=target_org_id)
                )
            if competency_ids:
                db.session.execute(
                    update(Competency)
                    .where(Competency.id.in_(competency_ids))
                    .values(organization_id=target_org_id)
                )
            if trails_ids:
                db.session.execute(
                    update(LearningPath)
                    .where(LearningPath.id.in_(trails_ids))
                    .values(organization_id=target_org_id)
                )
        elif payload.content_action == "delete_all":
            if subject_ids:
                lesson_ids = list(
                    db.session.scalars(
                        select(Lesson.id)
                        .join(Module, Module.id == Lesson.module_id)
                        .where(Module.subject_id.in_(subject_ids))
                    ).all()
                )
                purge_lessons_runtime_refs(lesson_ids)
                db.session.execute(
                    delete(MasteryRecord).where(MasteryRecord.subject_id.in_(subject_ids))
                )
            if competency_ids:
                db.session.execute(
                    delete(MasteryRecord).where(MasteryRecord.competency_id.in_(competency_ids))
                )
            if trails_ids:
                db.session.execute(delete(LearningPath).where(LearningPath.id.in_(trails_ids)))
            if subject_ids:
                db.session.execute(delete(Subject).where(Subject.id.in_(subject_ids)))
            if courses_ids:
                db.session.execute(
                    delete(DegreeProgram).where(DegreeProgram.id.in_(courses_ids))
                )
            if competency_ids:
                db.session.execute(delete(Competency).where(Competency.id.in_(competency_ids)))

    # 3. Remove institutional enrollments, classes and memberships (NEVER deletes User accounts!)
    db.session.execute(delete(Enrollment).where(Enrollment.organization_id == oid))
    db.session.execute(delete(ClassRoom).where(ClassRoom.organization_id == oid))
    db.session.execute(
        delete(OrganizationMembership).where(OrganizationMembership.organization_id == oid)
    )
    db.session.flush()

    org_name = org.name
    org_slug = org.slug
    db.session.delete(org)

    record_audit_log(
        "admin.org_deleted",
        "organization",
        oid,
        actor_user_id=ctx.user_id,
        organization_id=oid,
        metadata={
            "name": org_name,
            "slug": org_slug,
            "content_action": action_taken,
            "target_organization_id": str(target_org_id) if target_org_id else None,
            "unlinked_members": members_count,
            "deleted_classes": classes_count,
            "affected_courses": len(courses_ids),
            "affected_subjects": len(subject_ids),
            "affected_trails": len(trails_ids),
        },
    )
    db.session.commit()
    return jsonify(
        {
            "message": f"Instituição '{org_name}' excluída com sucesso.",
            "deleted_organization_id": str(oid),
            "content_action": action_taken,
            "unlinked_members_count": members_count,
            "affected_courses_count": len(courses_ids),
            "affected_subjects_count": len(subject_ids),
        }
    ), 200


# ---------------------------------------------------------------------------
# 4. ADMINISTRAÇÃO DA GAMIFICAÇÃO (XP, Níveis, Streak, Conquistas)
# ---------------------------------------------------------------------------


class GamificationSettingsUpdateRequest(BaseModel):
    xp_easy: int = Field(ge=1, le=500)
    xp_medium: int = Field(ge=1, le=500)
    xp_hard: int = Field(ge=1, le=500)
    xp_lesson_complete: int = Field(ge=1, le=1000)
    xp_accuracy_bonus: int = Field(ge=0, le=500)
    xp_streak_bonus: int = Field(ge=0, le=500)
    xp_daily_cap: int = Field(ge=50, le=10000)
    anti_farming_cooldown_hours: int = Field(ge=0, le=168)
    default_timezone: str = Field(default="America/Sao_Paulo", max_length=64)
    streak_min_xp_per_day: int = Field(ge=1, le=500)
    streak_default_freezes: int = Field(ge=0, le=10)


class LevelItemInput(BaseModel):
    level: int = Field(ge=1, le=100)
    name: str = Field(min_length=2, max_length=80)
    min_xp: int = Field(ge=0, le=1000000)
    description: str = Field(default="", max_length=300)
    badge_icon: str = Field(default="award", max_length=60)


class LevelsUpdateRequest(BaseModel):
    levels: list[LevelItemInput] = Field(min_length=1, max_length=50)


class AchievementCreateRequest(BaseModel):
    slug: str | None = Field(default=None, max_length=80)
    title: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=400)
    icon: str = Field(default="trophy", max_length=60)
    criteria_type: Literal["lessons_completed", "streak_days", "total_xp", "perfect_lessons"]
    criteria_threshold: int = Field(ge=1, le=100000)
    xp_reward: int = Field(ge=0, le=2000)
    is_active: bool = True
    display_order: int = Field(default=0, ge=0, le=1000)


class AchievementUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    icon: str | None = Field(default=None, max_length=60)
    criteria_type: Literal[
        "lessons_completed", "streak_days", "total_xp", "perfect_lessons"
    ] | None = None
    criteria_threshold: int | None = Field(default=None, ge=1, le=100000)
    xp_reward: int | None = Field(default=None, ge=0, le=2000)
    is_active: bool | None = None
    display_order: int | None = Field(default=None, ge=0, le=1000)


def _serialize_gamification_settings(s: GamificationSetting) -> dict[str, Any]:
    return {
        "version": s.version,
        "xp_easy": s.xp_easy,
        "xp_medium": s.xp_medium,
        "xp_hard": s.xp_hard,
        "xp_lesson_complete": s.xp_lesson_complete,
        "xp_accuracy_bonus": s.xp_accuracy_bonus,
        "xp_streak_bonus": s.xp_streak_bonus,
        "xp_daily_cap": s.xp_daily_cap,
        "anti_farming_cooldown_hours": s.anti_farming_cooldown_hours,
        "default_timezone": s.default_timezone,
        "streak_min_xp_per_day": s.streak_min_xp_per_day,
        "streak_default_freezes": s.streak_default_freezes,
        "updated_at": isoformat_utc(s.updated_at),
    }


def _serialize_gamification_admin() -> dict[str, Any]:
    ensure_gamification_catalog()
    settings = get_or_create_gamification_settings()
    levels = db.session.scalars(
        select(LevelDefinition).order_by(LevelDefinition.level.asc())
    ).all()
    achievements = db.session.scalars(
        select(Achievement).order_by(
            Achievement.display_order.asc(), Achievement.criteria_threshold.asc()
        )
    ).all()
    return {
        "settings": _serialize_gamification_settings(settings),
        "levels": [
            {
                "level": lv.level,
                "name": lv.name,
                "min_xp": lv.min_xp,
                "description": lv.description,
                "badge_icon": lv.badge_icon,
            }
            for lv in levels
        ],
        "achievements": [
            {
                "id": str(a.id),
                "slug": a.slug,
                "title": a.title,
                "description": a.description,
                "icon": a.icon,
                "criteria_type": a.criteria_type,
                "criteria_threshold": a.criteria_threshold,
                "xp_reward": a.xp_reward,
                "is_active": a.is_active,
                "display_order": a.display_order,
            }
            for a in achievements
        ],
    }


@admin_blp.route("/gamification", methods=["GET"])
@require_roles("platform_admin")
def admin_get_gamification():
    data = _serialize_gamification_admin()
    db.session.commit()
    return jsonify(data), 200


@admin_blp.route("/gamification/settings", methods=["PUT"])
@require_roles("platform_admin")
def admin_update_gamification_settings():
    ctx = get_current_access()
    payload = GamificationSettingsUpdateRequest.model_validate(request.get_json(silent=True) or {})
    setting = get_or_create_gamification_settings()
    before = _serialize_gamification_settings(setting)

    setting.xp_easy = payload.xp_easy
    setting.xp_medium = payload.xp_medium
    setting.xp_hard = payload.xp_hard
    setting.xp_lesson_complete = payload.xp_lesson_complete
    setting.xp_accuracy_bonus = payload.xp_accuracy_bonus
    setting.xp_streak_bonus = payload.xp_streak_bonus
    setting.xp_daily_cap = payload.xp_daily_cap
    setting.anti_farming_cooldown_hours = payload.anti_farming_cooldown_hours
    setting.default_timezone = safe_zoneinfo(payload.default_timezone).key
    setting.streak_min_xp_per_day = payload.streak_min_xp_per_day
    setting.streak_default_freezes = payload.streak_default_freezes
    setting.version += 1
    setting.updated_by_id = ctx.user_id
    setting.updated_at = utcnow()

    record_audit_log(
        "gamification.settings_updated",
        "gamification_setting",
        setting.id,
        actor_user_id=ctx.user_id,
        metadata={"before": before, "after": _serialize_gamification_settings(setting)},
    )
    db.session.commit()
    return jsonify(_serialize_gamification_admin()), 200


@admin_blp.route("/gamification/levels", methods=["PUT"])
@require_roles("platform_admin")
def admin_update_gamification_levels():
    ctx = get_current_access()
    ensure_gamification_catalog()
    payload = LevelsUpdateRequest.model_validate(request.get_json(silent=True) or {})
    sorted_levels = sorted(payload.levels, key=lambda item: item.level)
    seen_levels = {item.level for item in sorted_levels}
    if len(seen_levels) != len(sorted_levels):
        raise AppError(
            "DUPLICATE_LEVEL",
            "Não é permitido repetir o mesmo número de nível.",
            422,
        )
    if sorted_levels[0].min_xp != 0:
        raise AppError(
            "INVALID_LEVEL_PROGRESSION",
            "O nível inicial deve começar com 0 XP mínimo.",
            422,
        )

    prev_xp = -1
    for item in sorted_levels:
        if item.min_xp < prev_xp:
            raise AppError(
                "INVALID_LEVEL_PROGRESSION",
                "O XP mínimo de cada nível deve ser maior ou igual ao nível anterior.",
                422,
            )
        prev_xp = item.min_xp

    existing_map = {
        lv.level: lv for lv in db.session.scalars(select(LevelDefinition)).all()
    }
    for item in sorted_levels:
        if item.level in existing_map:
            row = existing_map[item.level]
            row.name = item.name.strip()
            row.min_xp = item.min_xp
            row.description = item.description.strip()
            row.badge_icon = item.badge_icon.strip() or "award"
        else:
            db.session.add(
                LevelDefinition(
                    level=item.level,
                    name=item.name.strip(),
                    min_xp=item.min_xp,
                    description=item.description.strip(),
                    badge_icon=item.badge_icon.strip() or "award",
                )
            )

    record_audit_log(
        "gamification.levels_updated",
        "level_definition",
        None,
        actor_user_id=ctx.user_id,
        metadata={"count": len(sorted_levels)},
    )
    db.session.commit()
    return jsonify(_serialize_gamification_admin()), 200


@admin_blp.route("/gamification/achievements", methods=["POST"])
@require_roles("platform_admin")
def admin_create_achievement():
    ctx = get_current_access()
    ensure_gamification_catalog()
    payload = AchievementCreateRequest.model_validate(request.get_json(silent=True) or {})
    slug = _slugify(payload.slug or payload.title).replace("-", "_")
    if db.session.scalar(select(Achievement).where(Achievement.slug == slug)) is not None:
        slug = f"{slug}_{uuid.uuid4().hex[:4]}"

    ach = Achievement(
        slug=slug,
        title=payload.title.strip(),
        description=payload.description.strip(),
        icon=payload.icon.strip() or "trophy",
        criteria_type=payload.criteria_type,
        criteria_threshold=payload.criteria_threshold,
        xp_reward=payload.xp_reward,
        is_active=payload.is_active,
        display_order=payload.display_order,
    )
    db.session.add(ach)
    db.session.flush()
    record_audit_log(
        "gamification.achievement_created",
        "achievement",
        ach.id,
        actor_user_id=ctx.user_id,
        metadata={"slug": ach.slug, "xp_reward": ach.xp_reward},
    )
    db.session.commit()
    return jsonify(_serialize_gamification_admin()), 201


@admin_blp.route("/gamification/achievements/<ach_id>", methods=["PATCH"])
@require_roles("platform_admin")
def admin_update_achievement(ach_id: str):
    ctx = get_current_access()
    aid = parse_uuid(ach_id, "ach_id")
    ach = db.session.get(Achievement, aid)
    if ach is None:
        raise AppError("NOT_FOUND", "Conquista não encontrada.", 404)

    payload = AchievementUpdateRequest.model_validate(request.get_json(silent=True) or {})
    if payload.title is not None:
        ach.title = payload.title.strip()
    if payload.description is not None:
        ach.description = payload.description.strip()
    if payload.icon is not None:
        ach.icon = payload.icon.strip() or "trophy"
    if payload.criteria_type is not None:
        ach.criteria_type = payload.criteria_type
    if payload.criteria_threshold is not None:
        ach.criteria_threshold = payload.criteria_threshold
    if payload.xp_reward is not None:
        ach.xp_reward = payload.xp_reward
    if payload.is_active is not None:
        ach.is_active = payload.is_active
    if payload.display_order is not None:
        ach.display_order = payload.display_order

    record_audit_log(
        "gamification.achievement_updated",
        "achievement",
        ach.id,
        actor_user_id=ctx.user_id,
        metadata={"slug": ach.slug, "is_active": ach.is_active, "xp_reward": ach.xp_reward},
    )
    db.session.commit()
    return jsonify(_serialize_gamification_admin()), 200


# ---------------------------------------------------------------------------
# 5. CENTRAL DE CONFIGURAÇÕES DA PLATAFORMA & INTEGRAÇÕES (KIWIFY-READY)
# ---------------------------------------------------------------------------


class PlatformSettingsUpdateRequest(BaseModel):
    platform_name: str | None = Field(default=None, min_length=2, max_length=120)
    logo_url: str | None = Field(default=None, max_length=512)
    primary_color: str | None = Field(default=None, max_length=32)
    institutional_info: str | None = Field(default=None, max_length=1000)
    password_min_length: int | None = Field(default=None, ge=8, le=64)
    session_max_days: int | None = Field(default=None, ge=1, le=90)
    allow_self_registration: bool | None = None
    ai_daily_user_limit: int | None = Field(default=None, ge=5, le=1000)
    ai_feature_routing: dict[str, Any] | None = None
    learning_defaults: dict[str, Any] | None = None

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_http_url(v)


def _get_or_create_platform_settings() -> PlatformSetting:
    row = db.session.scalar(select(PlatformSetting).where(PlatformSetting.scope == "platform"))
    if row is None:
        row = PlatformSetting(
            scope="platform",
            platform_name=str(current_app.config.get("APP_NAME", "DuoGooses")),
            ai_daily_user_limit=int(current_app.config.get("AI_DAILY_USER_LIMIT", 50)),
            ai_feature_routing_json={
                "pedagogical_assistant": "active_default",
                "question_generation": "active_default",
                "error_explanation": "active_default",
                "recommendations": "planned",
                "answer_analysis": "planned",
            },
            learning_defaults_json={
                "default_daily_goal_xp": 50,
                "require_editorial_review_for_ai": True,
            },
        )
        db.session.add(row)
        db.session.flush()
    return row


def _serialize_platform_settings(row: PlatformSetting) -> dict[str, Any]:
    return {
        "general": {
            "platform_name": row.platform_name,
            "logo_url": row.logo_url,
            "primary_color": row.primary_color,
            "institutional_info": row.institutional_info,
        },
        "security": {
            "password_min_length": row.password_min_length,
            "session_max_days": row.session_max_days,
            "allow_self_registration": row.allow_self_registration,
        },
        "ai": {
            "ai_daily_user_limit": row.ai_daily_user_limit,
            "ai_feature_routing": row.ai_feature_routing_json or {},
        },
        "learning": row.learning_defaults_json or {},
        "capabilities": {
            "general": "available",
            "security": "available",
            "learning": "available",
            "gamification": "available",
            "privacy": "available",
            "pwa": "available",
            "communication": (
                "available" if serialize_resend_config()["status"] == "active" else "planned"
            ),
            "files": "planned",
        },
        "updated_at": isoformat_utc(row.updated_at),
    }


@admin_blp.route("/platform-settings", methods=["GET"])
@require_roles("platform_admin")
def admin_get_platform_settings():
    row = _get_or_create_platform_settings()
    db.session.commit()
    return jsonify(_serialize_platform_settings(row)), 200


@admin_blp.route("/platform-settings", methods=["PUT"])
@require_roles("platform_admin")
def admin_update_platform_settings():
    ctx = get_current_access()
    payload = PlatformSettingsUpdateRequest.model_validate(request.get_json(silent=True) or {})
    row = _get_or_create_platform_settings()

    if payload.platform_name is not None:
        row.platform_name = payload.platform_name.strip()
    if payload.logo_url is not None:
        row.logo_url = payload.logo_url
    if payload.primary_color is not None:
        row.primary_color = payload.primary_color.strip() or "#58CC02"
    if payload.institutional_info is not None:
        row.institutional_info = payload.institutional_info.strip()
    if payload.password_min_length is not None:
        row.password_min_length = payload.password_min_length
    if payload.session_max_days is not None:
        row.session_max_days = payload.session_max_days
    if payload.allow_self_registration is not None:
        row.allow_self_registration = payload.allow_self_registration
    if payload.ai_daily_user_limit is not None:
        row.ai_daily_user_limit = payload.ai_daily_user_limit
    if payload.ai_feature_routing is not None:
        row.ai_feature_routing_json = dict(payload.ai_feature_routing)
    if payload.learning_defaults is not None:
        row.learning_defaults_json = dict(payload.learning_defaults)

    row.updated_by_id = ctx.user_id
    row.updated_at = utcnow()
    record_audit_log(
        "admin.platform_settings_updated",
        "platform_setting",
        row.id,
        actor_user_id=ctx.user_id,
        metadata={"platform_name": row.platform_name},
    )
    db.session.commit()
    return jsonify(_serialize_platform_settings(row)), 200


class ResendSettingsUpdateRequest(BaseModel):
    enabled: bool = False
    api_key: str | None = Field(default=None, max_length=256)
    clear_api_key: bool = False
    from_name: str = Field(default="DuoGooses", min_length=1, max_length=120)
    from_email: EmailStr | Literal[""] = ""
    reply_to: EmailStr | Literal[""] = ""
    app_base_url: str = Field(default="", max_length=255)

    @field_validator("app_base_url")
    @classmethod
    def validate_app_url(cls, value: str) -> str:
        clean = (value or "").strip().rstrip("/")
        if clean and not clean.lower().startswith(("http://", "https://")):
            raise ValueError("URL base deve iniciar com http:// ou https://")
        return clean


class ResendValidateRequest(BaseModel):
    api_key: str | None = Field(default=None, max_length=256)


class ResendTestEmailRequest(BaseModel):
    to_email: EmailStr
    api_key: str | None = Field(default=None, max_length=256)
    from_name: str | None = Field(default=None, max_length=120)
    from_email: EmailStr | None = None
    reply_to: EmailStr | Literal[""] | None = None


@admin_blp.route("/integrations", methods=["GET"])
@require_roles("platform_admin")
def admin_list_integrations():
    """Returns structured readiness and configuration of external integrations."""
    stored = {
        row.provider: row
        for row in db.session.scalars(select(IntegrationConfig)).all()
    }
    mappings = db.session.scalars(
        select(CommercialProductMapping).order_by(CommercialProductMapping.created_at.desc())
    ).all()
    course_ids = {m.degree_program_id for m in mappings if m.degree_program_id}
    course_titles = (
        {
            c.id: c.title
            for c in db.session.scalars(
                select(DegreeProgram).where(DegreeProgram.id.in_(course_ids))
            ).all()
        }
        if course_ids
        else {}
    )

    kiwify_cfg = stored.get("kiwify")
    resend_data = serialize_resend_config(stored.get("resend"))
    return jsonify(
        {
            "resend": resend_data,
            "kiwify": {
                "provider": "kiwify",
                "name": "Kiwify",
                "status": kiwify_cfg.status if kiwify_cfg else "planned",
                "description": (
                    "Extensão da experiência comercial: sincronização de compras aprovadas, "
                    "reembolsos, cancelamentos e liberação automática de acesso a cursos."
                ),
                "architecture_flow": [
                    "Produto Kiwify",
                    "Mapeamento Comercial",
                    "Curso DuoGooses",
                    "Disciplinas e Trilhas",
                    "Acesso do Aluno",
                ],
                "supported_events": [
                    "compra_aprovada",
                    "reembolso",
                    "cancelamento_assinatura",
                    "falha_sincronizacao",
                ],
                "webhook_endpoint_planned": "/api/v1/integrations/kiwify/webhook",
                "mappings": [
                    {
                        "id": str(m.id),
                        "external_product_id": m.external_product_id,
                        "external_product_name": m.external_product_name,
                        "degree_program_id": str(m.degree_program_id)
                        if m.degree_program_id
                        else None,
                        "course_title": course_titles.get(m.degree_program_id, "")
                        if m.degree_program_id
                        else "",
                        "is_active": m.is_active,
                    }
                    for m in mappings
                ],
            },
            "other_integrations": [
                {
                    "provider": "s3",
                    "name": "Armazenamento de Arquivos (S3)",
                    "status": "planned",
                    "description": (
                        "Upload gerenciado de logotipos institucionais, imagens de módulos, "
                        "áudios e materiais complementares."
                    ),
                },
            ],
        }
    ), 200


@admin_blp.route("/integrations/resend", methods=["PUT"])
@require_roles("platform_admin")
def admin_update_resend_integration():
    """Persists Resend transactional email configuration with encrypted API key at rest."""
    ctx = get_current_access()
    payload = ResendSettingsUpdateRequest.model_validate(request.get_json(silent=True) or {})

    row = get_resend_integration_row()
    if row is None:
        row = IntegrationConfig(provider="resend", status="configured", config_json={})
        db.session.add(row)
        db.session.flush()

    cfg = dict(row.config_json or {})
    if payload.clear_api_key:
        cfg.pop("api_key_encrypted", None)
        cfg["api_key_masked"] = ""
        cfg["last_validation_ok"] = None
        cfg["last_validation_message"] = ""
        cfg["verified_domains"] = []
    elif payload.api_key and payload.api_key.strip():
        clean_key = payload.api_key.strip()
        cfg["api_key_encrypted"] = encrypt_secret(clean_key)
        cfg["api_key_masked"] = mask_api_key(clean_key)

    cfg["enabled"] = bool(payload.enabled)
    cfg["from_name"] = payload.from_name.strip() or "DuoGooses"
    cfg["from_email"] = str(payload.from_email).strip()
    cfg["reply_to"] = str(payload.reply_to).strip()
    cfg["app_base_url"] = payload.app_base_url.strip()

    has_key = bool(cfg.get("api_key_encrypted"))
    if cfg["enabled"] and (not has_key or not cfg["from_email"]):
        raise AppError(
            "VALIDATION_ERROR",
            "Informe a chave de API do Resend e o e-mail remetente para ativar o envio.",
            422,
        )

    row.config_json = cfg
    row.status = "active" if (cfg["enabled"] and has_key and cfg["from_email"]) else (
        "configured" if has_key else "planned"
    )
    row.updated_by_id = ctx.user_id
    row.updated_at = utcnow()

    record_audit_log(
        "admin.integration_resend_updated",
        "integration_config",
        row.id,
        actor_user_id=ctx.user_id,
        metadata={
            "enabled": cfg["enabled"],
            "from_email": cfg["from_email"],
            "has_api_key": has_key,
            "key_cleared": payload.clear_api_key,
        },
    )
    db.session.commit()
    return jsonify(serialize_resend_config(row)), 200


@admin_blp.route("/integrations/resend/validate", methods=["POST"])
@require_roles("platform_admin")
@limiter.limit("15 per minute")
def admin_validate_resend_integration():
    """Validates a provided or stored Resend API key against Resend API."""
    ctx = get_current_access()
    payload = ResendValidateRequest.model_validate(request.get_json(silent=True) or {})

    row = get_resend_integration_row()
    eff = get_effective_resend_settings(row)
    key_to_test = (payload.api_key or "").strip() or eff["api_key"]
    if not key_to_test:
        raise AppError(
            "VALIDATION_ERROR",
            "Informe uma chave de API do Resend ou salve uma chave antes de validar.",
            422,
        )

    result = validate_resend_api_key(key_to_test)
    checked_at = isoformat_utc(utcnow())

    if row is not None and (not payload.api_key or not payload.api_key.strip()):
        cfg = dict(row.config_json or {})
        cfg["last_validated_at"] = checked_at
        cfg["last_validation_ok"] = bool(result["valid"])
        cfg["last_validation_message"] = str(result["message"])
        if result["domains"]:
            cfg["verified_domains"] = result["domains"]
        row.config_json = cfg
        row.updated_by_id = ctx.user_id
        row.updated_at = utcnow()

    record_audit_log(
        "admin.integration_resend_validated",
        "integration_config",
        row.id if row else None,
        actor_user_id=ctx.user_id,
        metadata={
            "valid": bool(result["valid"]),
            "scope": result["scope"],
            "domains_count": len(result["domains"]),
        },
    )
    db.session.commit()
    return jsonify({**result, "checked_at": checked_at}), 200


@admin_blp.route("/integrations/resend/test-email", methods=["POST"])
@require_roles("platform_admin")
@limiter.limit("10 per minute")
def admin_send_resend_test_email():
    """Dispatches a real transactional test email through Resend."""
    ctx = get_current_access()
    payload = ResendTestEmailRequest.model_validate(request.get_json(silent=True) or {})

    res = send_test_email(
        to_email=str(payload.to_email),
        override_api_key=payload.api_key,
        override_from_name=payload.from_name,
        override_from_email=str(payload.from_email) if payload.from_email else None,
        override_reply_to=str(payload.reply_to) if payload.reply_to is not None else None,
    )
    record_audit_log(
        "admin.integration_resend_test_email",
        "integration_config",
        None,
        actor_user_id=ctx.user_id,
        metadata={"sent": res.sent, "to_email": str(payload.to_email)},
    )
    db.session.commit()

    if not res.sent:
        raise AppError(
            "EMAIL_SEND_FAILED",
            res.error or "Não foi possível enviar o e-mail de teste pelo Resend.",
            400,
        )
    return jsonify(
        {
            "sent": True,
            "message_id": res.message_id,
            "message": f"E-mail de teste enviado para {payload.to_email} com sucesso!",
        }
    ), 200


# ---------------------------------------------------------------------------
# 6. UPLOAD SEGURO DE LOGOTIPOS (PLATAFORMA & INSTITUIÇÕES)
# ---------------------------------------------------------------------------


@admin_blp.route("/uploads/logo", methods=["POST"])
@require_roles("platform_admin", "org_admin")
@limiter.limit("30 per minute")
def admin_upload_logo():
    """Accepts a PNG/JPG/WebP/GIF logo upload (<= 2 MB) verified via magic bytes."""
    ctx = get_current_access()
    uploaded = request.files.get("file")
    if uploaded is None or not uploaded.filename:
        raise AppError("VALIDATION_ERROR", "Selecione um arquivo de imagem para enviar.", 422)

    max_bytes = int(current_app.config.get("MAX_LOGO_UPLOAD_BYTES", 2 * 1024 * 1024))
    raw = uploaded.stream.read(max_bytes + 1)
    if not raw:
        raise AppError("VALIDATION_ERROR", "O arquivo enviado está vazio.", 422)
    if len(raw) > max_bytes:
        raise AppError(
            "FILE_TOO_LARGE",
            "O logotipo excede o limite máximo de 2 MB.",
            422,
        )

    detected = _detect_image_format(raw)
    if detected is None:
        raise AppError(
            "INVALID_IMAGE_FORMAT",
            "Formato não suportado. Envie uma imagem PNG, JPG, WebP ou GIF válida.",
            422,
        )
    ext, mime_type = detected

    filename = f"logo_{uuid.uuid4().hex}{ext}"
    logos_dir = _resolve_logos_dir()
    dest = logos_dir / filename
    dest.write_bytes(raw)

    public_url = f"/api/v1/admin/uploads/logos/{filename}"
    record_audit_log(
        "admin.logo_uploaded",
        "logo_asset",
        None,
        actor_user_id=ctx.user_id,
        metadata={"filename": filename, "mime_type": mime_type, "size_bytes": len(raw)},
    )
    db.session.commit()
    return jsonify(
        {
            "url": public_url,
            "filename": filename,
            "mime_type": mime_type,
            "size_bytes": len(raw),
        }
    ), 201


@admin_blp.route("/uploads/logos/<filename>", methods=["GET"])
def admin_serve_logo(filename: str):
    """Serves uploaded logos safely with immutable cache and nosniff headers."""
    if not _LOGO_FILENAME_RE.match(filename):
        raise AppError("NOT_FOUND", "Logotipo não encontrado.", 404)
    logos_dir = _resolve_logos_dir()
    file_path = logos_dir / filename
    if not file_path.is_file():
        raise AppError("NOT_FOUND", "Logotipo não encontrado.", 404)

    ext = file_path.suffix.lower()
    resp = send_from_directory(
        logos_dir,
        filename,
        mimetype=_LOGO_MIME_BY_EXT.get(ext, "application/octet-stream"),
        max_age=31536000,
    )
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return resp
