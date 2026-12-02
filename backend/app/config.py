from __future__ import annotations

import os
from datetime import timedelta


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class Config:
    APP_ENV: str = os.getenv("APP_ENV", "development")
    APP_NAME: str = os.getenv("APP_NAME", "DuoGooses")
    TESTING: bool = False

    SECRET_KEY: str = os.getenv("SECRET_KEY", "dev-only-secret-key-change-in-production-32ch")
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY", "dev-only-jwt-secret-key-change-in-production-32ch"
    )
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(
        minutes=int(os.getenv("JWT_ACCESS_TOKEN_EXPIRES_MINUTES", "15"))
    )
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(
        days=int(os.getenv("JWT_REFRESH_TOKEN_EXPIRES_DAYS", "14"))
    )
    JWT_TOKEN_LOCATION = ["headers"]
    JWT_HEADER_NAME = "Authorization"
    JWT_HEADER_TYPE = "Bearer"

    COOKIE_SECURE: bool = _as_bool(os.getenv("COOKIE_SECURE"), default=False)
    COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "Lax")
    REFRESH_COOKIE_NAME: str = "dg_refresh_token"
    CSRF_COOKIE_NAME: str = "dg_csrf_token"

    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://duogooses:duogooses@localhost:5439/duogooses",
    )
    REDIS_URL: str = os.getenv("REDIS_URL", "")
    CELERY_BROKER_URL: str = os.getenv("CELERY_BROKER_URL", "memory://")
    CELERY_RESULT_BACKEND: str = os.getenv("CELERY_RESULT_BACKEND", "cache+memory://")

    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:3080,http://localhost:5173"
        ).split(",")
        if origin.strip()
    ]

    RATELIMIT_STORAGE_URI: str = os.getenv("RATE_LIMIT_STORAGE_URI", "memory://")
    RATELIMIT_ENABLED: bool = _as_bool(os.getenv("RATELIMIT_ENABLED"), default=True)
    RATELIMIT_DEFAULT: str = "300 per minute"

    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # OpenAPI / Flask-Smorest
    API_TITLE: str = "DuoGooses Learning Platform API"
    API_VERSION: str = "1.0.0"
    OPENAPI_VERSION: str = "3.0.3"
    OPENAPI_URL_PREFIX: str = "/api/v1"
    OPENAPI_SWAGGER_UI_PATH: str = "/docs"
    OPENAPI_SWAGGER_UI_URL: str = "https://cdn.jsdelivr.net/npm/swagger-ui-dist/"
    OPENAPI_JSON_PATH: str = "openapi.json"

    # AI Provider
    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "local")
    AI_API_KEY: str = os.getenv("AI_API_KEY", "")
    AI_BASE_URL: str = os.getenv("AI_BASE_URL", "")
    AI_MODEL: str = os.getenv("AI_MODEL", "")
    AI_ENCRYPTION_KEY: str = os.getenv("AI_ENCRYPTION_KEY", "")
    AI_DAILY_USER_LIMIT: int = int(os.getenv("AI_DAILY_USER_LIMIT", "50"))

    # Transactional Email (Resend) & Public App URL
    APP_PUBLIC_URL: str = os.getenv("APP_PUBLIC_URL", "")
    RESEND_API_KEY: str = os.getenv("RESEND_API_KEY", "")
    RESEND_FROM_NAME: str = os.getenv("RESEND_FROM_NAME", "DuoGooses")
    RESEND_FROM_EMAIL: str = os.getenv("RESEND_FROM_EMAIL", "")

    # Managed local file uploads (logos)
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", "")
    MAX_LOGO_UPLOAD_BYTES: int = 2 * 1024 * 1024

    # File Uploads (Logos)
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", "")
    MAX_CONTENT_LENGTH: int = 5 * 1024 * 1024

    @classmethod
    def validate_production_settings(cls, config: dict) -> None:
        if config.get("APP_ENV") == "production":
            for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
                val = str(config.get(key, ""))
                if not val or "change-me" in val or "dev-only" in val or len(val) < 32:
                    raise RuntimeError(
                        f"Production config error: {key} must be a strong secret (>=32 chars)."
                    )
