from __future__ import annotations

from typing import Any

from flask import Flask

from app.config import Config
from app.core.errors import (
    configure_logging,
    error_response,
    register_error_handlers,
    register_request_hooks,
)
from app.extensions import api, cors, db, jwt, limiter
from app.modules.adaptive.routes import adaptive_blp
from app.modules.admin.routes import admin_blp
from app.modules.ai_tutor.routes import ai_blp
from app.modules.analytics.routes import analytics_blp
from app.modules.auth.routes import auth_blp
from app.modules.content.routes import content_blp
from app.modules.content.studio import studio_blp
from app.modules.gamification.routes import gamification_blp
from app.modules.health.routes import health_blp
from app.modules.learning.routes import learning_blp
from app.modules.organizations.routes import organizations_blp
from app.modules.sync.routes import sync_blp
from app.modules.users.routes import users_blp


def create_app(config_override: dict[str, Any] | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if config_override:
        app.config.update(config_override)

    Config.validate_production_settings(app.config)
    configure_logging(app)

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
        allow_headers=[
            "Content-Type",
            "Authorization",
            "X-CSRF-Token",
            "X-Request-Id",
            "X-Client-Platform",
        ],
        expose_headers=["X-Request-Id"],
    )
    limiter.init_app(app)
    api.init_app(app)

    _configure_jwt_callbacks()
    register_request_hooks(app)
    register_error_handlers(app)

    api.register_blueprint(health_blp)
    api.register_blueprint(auth_blp)
    api.register_blueprint(users_blp)
    api.register_blueprint(organizations_blp)
    api.register_blueprint(content_blp)
    api.register_blueprint(studio_blp)
    api.register_blueprint(learning_blp)
    api.register_blueprint(gamification_blp)
    api.register_blueprint(adaptive_blp)
    api.register_blueprint(sync_blp)
    api.register_blueprint(ai_blp)
    api.register_blueprint(analytics_blp)
    api.register_blueprint(admin_blp)

    return app


def _configure_jwt_callbacks() -> None:
    @jwt.unauthorized_loader
    def _missing_token(_reason: str):
        return error_response("UNAUTHORIZED", "Autenticação obrigatória.", 401)

    @jwt.invalid_token_loader
    def _invalid_token(_reason: str):
        return error_response("INVALID_TOKEN", "Token de acesso inválido.", 401)

    @jwt.expired_token_loader
    def _expired_token(_jwt_header, _jwt_payload):
        return error_response("TOKEN_EXPIRED", "Sessão expirada. Faça refresh ou login.", 401)

    @jwt.revoked_token_loader
    def _revoked_token(_jwt_header, _jwt_payload):
        return error_response("TOKEN_REVOKED", "Token revogado.", 401)
