from __future__ import annotations

from flask import current_app, jsonify, make_response, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request
from flask_smorest import Blueprint
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select

from app.core.email import send_password_reset_email
from app.core.errors import AppError
from app.core.security import generate_opaque_token, parse_uuid, verify_csrf_for_cookie_refresh
from app.extensions import db, limiter
from app.modules.auth.models import User
from app.modules.auth.service import (
    accept_invite_with_token,
    authenticate_user,
    create_password_reset_request,
    register_user,
    reset_password_with_token,
    revoke_refresh_token,
    rotate_refresh_token,
    serialize_user,
)

auth_blp = Blueprint(
    "auth",
    __name__,
    url_prefix="/api/v1/auth",
    description="Authentication, JWT and refresh token rotation",
)


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    timezone: str = Field(default="America/Sao_Paulo", max_length=64)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


def _wants_body_refresh() -> bool:
    platform = request.headers.get("X-Client-Platform", "").lower()
    return platform in {"capacitor", "mobile", "api-test"}


def _build_auth_response(ctx, access_token: str, refresh_token: str, status_code: int = 200):
    csrf_token = generate_opaque_token(24)
    body = {
        "access_token": access_token,
        "token_type": "Bearer",
        "csrf_token": csrf_token,
        "user": serialize_user(ctx),
    }
    if _wants_body_refresh():
        body["refresh_token"] = refresh_token

    response = make_response(jsonify(body), status_code)
    max_age = int(current_app.config["JWT_REFRESH_TOKEN_EXPIRES"].total_seconds())
    response.set_cookie(
        current_app.config["REFRESH_COOKIE_NAME"],
        refresh_token,
        max_age=max_age,
        httponly=True,
        secure=current_app.config["COOKIE_SECURE"],
        samesite=current_app.config["COOKIE_SAMESITE"],
        path="/api/v1/auth",
    )
    response.set_cookie(
        current_app.config["CSRF_COOKIE_NAME"],
        csrf_token,
        max_age=max_age,
        httponly=False,
        secure=current_app.config["COOKIE_SECURE"],
        samesite=current_app.config["COOKIE_SAMESITE"],
        path="/",
    )
    return response


@auth_blp.route("/register", methods=["POST"])
@limiter.limit("10 per minute")
def register():
    payload = RegisterRequest.model_validate(request.get_json(silent=True) or {})
    ctx, access_token, refresh_token = register_user(
        email=str(payload.email),
        password=payload.password,
        full_name=payload.full_name,
        timezone=payload.timezone,
    )
    return _build_auth_response(ctx, access_token, refresh_token, status_code=201)


@auth_blp.route("/login", methods=["POST"])
@limiter.limit("15 per minute")
def login():
    payload = LoginRequest.model_validate(request.get_json(silent=True) or {})
    ctx, access_token, refresh_token = authenticate_user(
        email=str(payload.email),
        password=payload.password,
    )
    return _build_auth_response(ctx, access_token, refresh_token, status_code=200)


@auth_blp.route("/refresh", methods=["POST"])
@limiter.limit("30 per minute")
def refresh():
    payload = RefreshRequest.model_validate(request.get_json(silent=True) or {})
    if payload.refresh_token:
        raw_refresh = payload.refresh_token
    else:
        raw_refresh = request.cookies.get(current_app.config["REFRESH_COOKIE_NAME"], "")
        if not raw_refresh:
            raise AppError("REFRESH_MISSING", "Refresh token ausente.", 401)
        verify_csrf_for_cookie_refresh()

    ctx, access_token, new_refresh = rotate_refresh_token(raw_refresh)
    return _build_auth_response(ctx, access_token, new_refresh, status_code=200)


@auth_blp.route("/logout", methods=["POST"])
def logout():
    payload = RefreshRequest.model_validate(request.get_json(silent=True) or {})
    raw_refresh = payload.refresh_token or request.cookies.get(
        current_app.config["REFRESH_COOKIE_NAME"]
    )
    user_id = None
    try:
        verify_jwt_in_request(optional=True)
        raw_sub = get_jwt_identity()
        if raw_sub:
            user_id = parse_uuid(raw_sub, "user_id")
    except Exception:
        user_id = None

    revoke_refresh_token(raw_refresh, user_id=user_id)

    response = make_response(jsonify({"message": "Sessão encerrada com sucesso."}), 200)
    response.delete_cookie(current_app.config["REFRESH_COOKIE_NAME"], path="/api/v1/auth")
    response.delete_cookie(current_app.config["CSRF_COOKIE_NAME"], path="/")
    return response


@auth_blp.route("/password/forgot", methods=["POST"])
@limiter.limit("5 per minute")
def password_forgot():
    payload = ForgotPasswordRequest.model_validate(request.get_json(silent=True) or {})
    raw_token = create_password_reset_request(str(payload.email))
    if raw_token:
        user = db.session.scalar(
            select(User).where(User.email == str(payload.email).strip().lower())
        )
        send_password_reset_email(
            to_email=str(payload.email).strip().lower(),
            full_name=user.full_name if user else "Estudante",
            reset_path=f"/auth?reset={raw_token}",
        )
    body: dict[str, object] = {
        "message": (
            "Se o e-mail estiver cadastrado, as instruções de recuperação foram encaminhadas."
        )
    }
    # In automated tests only, expose reset token so full reset flow is verifiable without SMTP.
    if current_app.config.get("TESTING") and raw_token:
        body["debug_reset_token"] = raw_token
    return jsonify(body), 202


@auth_blp.route("/password/reset", methods=["POST"])
@limiter.limit("10 per minute")
def password_reset():
    payload = ResetPasswordRequest.model_validate(request.get_json(silent=True) or {})
    reset_password_with_token(raw_token=payload.token, new_password=payload.new_password)
    return jsonify({"message": "Senha redefinida com sucesso."}), 200


@auth_blp.route("/accept-invite", methods=["POST"])
@limiter.limit("10 per minute")
def accept_invite():
    payload = ResetPasswordRequest.model_validate(request.get_json(silent=True) or {})
    ctx, access_token, refresh_token = accept_invite_with_token(
        raw_token=payload.token,
        new_password=payload.new_password,
    )
    return _build_auth_response(ctx, access_token, refresh_token, status_code=200)
