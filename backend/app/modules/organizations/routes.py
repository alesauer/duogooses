from __future__ import annotations

import re
import uuid
from typing import Any

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.errors import AppError
from app.core.pagination import paginated_payload, parse_pagination
from app.core.security import (
    ORG_ROLES,
    get_current_access,
    parse_uuid,
    record_audit_log,
    require_auth,
    require_roles,
)
from app.core.time import isoformat_utc, safe_zoneinfo
from app.extensions import db
from app.modules.auth.models import (
    ClassRoom,
    Enrollment,
    Organization,
    OrganizationMembership,
    User,
)

organizations_blp = Blueprint(
    "organizations",
    __name__,
    url_prefix="/api/v1/organizations",
    description="Multi-tenant organizations, memberships, classes and enrollments",
)


class CreateOrganizationRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str | None = Field(default=None, min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    timezone: str = Field(default="America/Sao_Paulo", max_length=64)


class UpdateOrganizationRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    timezone: str | None = Field(default=None, max_length=64)
    is_active: bool | None = None


class AddMemberRequest(BaseModel):
    email: str | None = None
    user_id: str | None = None
    role: str = Field(default="student")


class CreateClassRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    code: str = Field(min_length=2, max_length=64)
    term: str = Field(default="", max_length=64)
    teacher_id: str | None = None


class EnrollStudentRequest(BaseModel):
    user_id: str | None = None
    email: str | None = None


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return cleaned[:100] or f"org-{uuid.uuid4().hex[:8]}"


def _serialize_org(org: Organization) -> dict[str, Any]:
    return {
        "id": str(org.id),
        "name": org.name,
        "slug": org.slug,
        "description": org.description,
        "timezone": org.timezone,
        "is_active": org.is_active,
        "created_at": isoformat_utc(org.created_at),
    }


def _serialize_class(cls: ClassRoom, student_count: int = 0) -> dict[str, Any]:
    return {
        "id": str(cls.id),
        "organization_id": str(cls.organization_id),
        "name": cls.name,
        "code": cls.code,
        "term": cls.term,
        "teacher_id": str(cls.teacher_id) if cls.teacher_id else None,
        "is_active": cls.is_active,
        "student_count": student_count,
        "created_at": isoformat_utc(cls.created_at),
    }


@organizations_blp.route("", methods=["GET"])
@require_auth
def list_organizations():
    ctx = get_current_access()
    page, per_page = parse_pagination()

    query = select(Organization)
    count_query = select(func.count(Organization.id))
    if not ctx.is_platform_admin:
        if not ctx.allowed_org_ids:
            return jsonify(paginated_payload([], 0, page, per_page)), 200
        query = query.where(Organization.id.in_(ctx.allowed_org_ids))
        count_query = count_query.where(Organization.id.in_(ctx.allowed_org_ids))

    total = db.session.scalar(count_query) or 0
    rows = db.session.scalars(
        query.order_by(Organization.name.asc()).offset((page - 1) * per_page).limit(per_page)
    ).all()
    return jsonify(paginated_payload([_serialize_org(o) for o in rows], total, page, per_page)), 200


@organizations_blp.route("", methods=["POST"])
@require_roles("platform_admin", "org_admin")
def create_organization():
    ctx = get_current_access()
    payload = CreateOrganizationRequest.model_validate(request.get_json(silent=True) or {})
    slug = _slugify(payload.slug or payload.name)

    if db.session.scalar(select(Organization).where(Organization.slug == slug)) is not None:
        raise AppError("SLUG_TAKEN", "Já existe uma organização com este slug.", 409)

    org = Organization(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description.strip(),
        timezone=safe_zoneinfo(payload.timezone).key,
    )
    db.session.add(org)
    db.session.flush()

    db.session.add(
        OrganizationMembership(
            organization_id=org.id,
            user_id=ctx.user.id,
            role="org_admin",
            status="active",
        )
    )
    record_audit_log(
        "organization.created",
        "organization",
        org.id,
        actor_user_id=ctx.user.id,
        organization_id=org.id,
        metadata={"slug": org.slug},
    )
    db.session.commit()
    return jsonify(_serialize_org(org)), 201


@organizations_blp.route("/<org_id>", methods=["GET"])
@require_auth
def get_organization(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_view_org(organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta organização.", 403)
    org = db.session.get(Organization, organization_id)
    if org is None:
        raise AppError("NOT_FOUND", "Organização não encontrada.", 404)
    return jsonify(_serialize_org(org)), 200


@organizations_blp.route("/<org_id>", methods=["PATCH"])
@require_auth
def update_organization(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_manage_org(organization_id):
        raise AppError("FORBIDDEN", "Apenas administradores podem editar a organização.", 403)

    org = db.session.get(Organization, organization_id)
    if org is None:
        raise AppError("NOT_FOUND", "Organização não encontrada.", 404)

    payload = UpdateOrganizationRequest.model_validate(request.get_json(silent=True) or {})
    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.description is not None:
        org.description = payload.description.strip()
    if payload.timezone is not None:
        org.timezone = safe_zoneinfo(payload.timezone).key
    if payload.is_active is not None:
        org.is_active = payload.is_active

    record_audit_log(
        "organization.updated",
        "organization",
        org.id,
        actor_user_id=ctx.user.id,
        organization_id=org.id,
    )
    db.session.commit()
    return jsonify(_serialize_org(org)), 200


@organizations_blp.route("/<org_id>/members", methods=["GET"])
@require_auth
def list_members(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_author_in_org(organization_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para listar membros.", 403)

    rows = db.session.execute(
        select(OrganizationMembership, User)
        .join(User, User.id == OrganizationMembership.user_id)
        .where(OrganizationMembership.organization_id == organization_id)
        .order_by(OrganizationMembership.created_at.desc())
    ).all()

    items = [
        {
            "membership_id": str(m.id),
            "user_id": str(u.id),
            "email": u.email,
            "full_name": u.full_name,
            "role": m.role,
            "status": m.status,
            "created_at": isoformat_utc(m.created_at),
        }
        for m, u in rows
    ]
    return jsonify({"items": items}), 200


@organizations_blp.route("/<org_id>/members", methods=["POST"])
@require_auth
def add_member(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_manage_org(organization_id):
        raise AppError("FORBIDDEN", "Apenas administradores da organização gerenciam membros.", 403)

    org = db.session.get(Organization, organization_id)
    if org is None:
        raise AppError("NOT_FOUND", "Organização não encontrada.", 404)

    payload = AddMemberRequest.model_validate(request.get_json(silent=True) or {})
    if payload.role not in ORG_ROLES:
        raise AppError("INVALID_ROLE", "Papel organizacional inválido.", 422)

    target_user: User | None = None
    if payload.user_id:
        target_user = db.session.get(User, parse_uuid(payload.user_id, "user_id"))
    elif payload.email:
        target_user = db.session.scalar(
            select(User).where(User.email == payload.email.strip().lower())
        )
    if target_user is None or target_user.deleted_at is not None:
        raise AppError("USER_NOT_FOUND", "Usuário não encontrado.", 404)

    existing = db.session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == target_user.id,
        )
    )
    if existing is not None:
        existing.role = payload.role
        existing.status = "active"
        membership = existing
    else:
        membership = OrganizationMembership(
            organization_id=organization_id,
            user_id=target_user.id,
            role=payload.role,
            status="active",
        )
        db.session.add(membership)
        db.session.flush()

    record_audit_log(
        "organization.member_upserted",
        "organization_membership",
        membership.id,
        actor_user_id=ctx.user.id,
        organization_id=organization_id,
        metadata={"target_user_id": str(target_user.id), "role": payload.role},
    )
    db.session.commit()
    return jsonify(
        {
            "membership_id": str(membership.id),
            "organization_id": str(organization_id),
            "user_id": str(target_user.id),
            "email": target_user.email,
            "full_name": target_user.full_name,
            "role": membership.role,
            "status": membership.status,
        }
    ), 201


@organizations_blp.route("/<org_id>/members/<user_id>", methods=["DELETE"])
@require_auth
def remove_member(org_id: str, user_id: str):
    """Unlinks a user from an organization without deleting their global account."""
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    target_uid = parse_uuid(user_id, "user_id")
    if not ctx.can_manage_org(organization_id):
        raise AppError("FORBIDDEN", "Apenas administradores da organização removem membros.", 403)
    if target_uid == ctx.user_id and not ctx.is_platform_admin:
        raise AppError(
            "SELF_REMOVE_FORBIDDEN",
            "Você não pode remover seu próprio vínculo de administrador desta instituição.",
            400,
        )

    membership = db.session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == target_uid,
        )
    )
    if membership is None:
        raise AppError("NOT_FOUND", "Vínculo organizacional não encontrado.", 404)

    record_audit_log(
        "organization.member_removed",
        "organization_membership",
        membership.id,
        actor_user_id=ctx.user_id,
        organization_id=organization_id,
        metadata={"target_user_id": str(target_uid), "previous_role": membership.role},
    )
    db.session.delete(membership)
    db.session.commit()
    return jsonify({"message": "Vínculo removido da instituição."}), 200


@organizations_blp.route("/<org_id>/classes", methods=["GET"])
@require_auth
def list_classes(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_view_org(organization_id):
        raise AppError("FORBIDDEN", "Acesso negado às turmas desta organização.", 403)

    classes = db.session.scalars(
        select(ClassRoom)
        .where(ClassRoom.organization_id == organization_id)
        .order_by(ClassRoom.created_at.desc())
    ).all()
    counts = dict(
        db.session.execute(
            select(Enrollment.class_id, func.count(Enrollment.id))
            .where(Enrollment.organization_id == organization_id, Enrollment.status == "active")
            .group_by(Enrollment.class_id)
        ).all()
    )
    return jsonify({"items": [_serialize_class(c, counts.get(c.id, 0)) for c in classes]}), 200


@organizations_blp.route("/<org_id>/classes", methods=["POST"])
@require_auth
def create_class(org_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    if not ctx.can_author_in_org(organization_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para criar turmas.", 403)

    payload = CreateClassRequest.model_validate(request.get_json(silent=True) or {})
    code = payload.code.strip().upper()
    dup = db.session.scalar(
        select(ClassRoom).where(
            ClassRoom.organization_id == organization_id,
            ClassRoom.code == code,
        )
    )
    if dup is not None:
        raise AppError("CLASS_CODE_TAKEN", "Código de turma já utilizado nesta organização.", 409)

    teacher_id = parse_uuid(payload.teacher_id, "teacher_id") if payload.teacher_id else ctx.user.id
    classroom = ClassRoom(
        organization_id=organization_id,
        name=payload.name.strip(),
        code=code,
        term=payload.term.strip(),
        teacher_id=teacher_id,
    )
    db.session.add(classroom)
    db.session.flush()
    record_audit_log(
        "class.created",
        "class",
        classroom.id,
        actor_user_id=ctx.user.id,
        organization_id=organization_id,
        metadata={"code": code},
    )
    db.session.commit()
    return jsonify(_serialize_class(classroom, 0)), 201


@organizations_blp.route("/<org_id>/classes/<class_id>/enrollments", methods=["GET"])
@require_auth
def list_enrollments(org_id: str, class_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    classroom_id = parse_uuid(class_id, "class_id")
    if not ctx.can_author_in_org(organization_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para consultar matrículas.", 403)

    classroom = db.session.scalar(
        select(ClassRoom).where(
            ClassRoom.id == classroom_id,
            ClassRoom.organization_id == organization_id,
        )
    )
    if classroom is None:
        raise AppError("NOT_FOUND", "Turma não encontrada nesta organização.", 404)

    rows = db.session.execute(
        select(Enrollment, User)
        .join(User, User.id == Enrollment.user_id)
        .where(Enrollment.class_id == classroom_id, Enrollment.organization_id == organization_id)
        .order_by(Enrollment.enrolled_at.desc())
    ).all()

    return jsonify(
        {
            "items": [
                {
                    "enrollment_id": str(e.id),
                    "class_id": str(e.class_id),
                    "user_id": str(u.id),
                    "email": u.email,
                    "full_name": u.full_name,
                    "status": e.status,
                    "enrolled_at": isoformat_utc(e.enrolled_at),
                }
                for e, u in rows
            ]
        }
    ), 200


@organizations_blp.route("/<org_id>/classes/<class_id>/enrollments", methods=["POST"])
@require_auth
def enroll_student(org_id: str, class_id: str):
    ctx = get_current_access()
    organization_id = parse_uuid(org_id, "org_id")
    classroom_id = parse_uuid(class_id, "class_id")
    if not ctx.can_author_in_org(organization_id):
        raise AppError("FORBIDDEN", "Permissão insuficiente para matricular estudantes.", 403)

    classroom = db.session.scalar(
        select(ClassRoom).where(
            ClassRoom.id == classroom_id,
            ClassRoom.organization_id == organization_id,
        )
    )
    if classroom is None:
        raise AppError("NOT_FOUND", "Turma não encontrada nesta organização.", 404)

    payload = EnrollStudentRequest.model_validate(request.get_json(silent=True) or {})
    student: User | None = None
    if payload.user_id:
        student = db.session.get(User, parse_uuid(payload.user_id, "user_id"))
    elif payload.email:
        student = db.session.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if student is None or student.deleted_at is not None:
        raise AppError("USER_NOT_FOUND", "Estudante não encontrado.", 404)

    # Ensure student is also a member of the organization
    membership = db.session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == student.id,
        )
    )
    if membership is None:
        db.session.add(
            OrganizationMembership(
                organization_id=organization_id,
                user_id=student.id,
                role="student",
                status="active",
            )
        )

    existing = db.session.scalar(
        select(Enrollment).where(
            Enrollment.class_id == classroom_id,
            Enrollment.user_id == student.id,
        )
    )
    if existing is not None:
        existing.status = "active"
        enrollment = existing
    else:
        enrollment = Enrollment(
            class_id=classroom_id,
            user_id=student.id,
            organization_id=organization_id,
            status="active",
        )
        db.session.add(enrollment)
        db.session.flush()

    record_audit_log(
        "class.student_enrolled",
        "enrollment",
        enrollment.id,
        actor_user_id=ctx.user.id,
        organization_id=organization_id,
        metadata={"class_id": str(classroom_id), "student_id": str(student.id)},
    )
    db.session.commit()
    return jsonify(
        {
            "enrollment_id": str(enrollment.id),
            "class_id": str(classroom_id),
            "user_id": str(student.id),
            "email": student.email,
            "full_name": student.full_name,
            "status": enrollment.status,
            "enrolled_at": isoformat_utc(enrollment.enrolled_at),
        }
    ), 201
