from __future__ import annotations

from flask import current_app
from flask_smorest import Blueprint
from sqlalchemy import text

from app.core.time import isoformat_utc, utcnow
from app.extensions import db

health_blp = Blueprint(
    "health",
    __name__,
    url_prefix="/api/v1",
    description="Health and readiness probes",
)


@health_blp.route("/health", methods=["GET"])
def healthcheck():
    return {
        "status": "ok",
        "service": "duogooses-api",
        "version": current_app.config.get("API_VERSION", "1.0.0"),
        "timestamp": isoformat_utc(utcnow()),
    }, 200


@health_blp.route("/ready", methods=["GET"])
def readiness():
    checks: dict[str, str] = {}
    status_code = 200

    try:
        db.session.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "error"
        status_code = 503

    redis_url = current_app.config.get("REDIS_URL")
    if redis_url:
        try:
            import redis

            client = redis.from_url(redis_url, socket_connect_timeout=1.5, socket_timeout=1.5)
            client.ping()
            checks["redis"] = "ok"
        except Exception:
            checks["redis"] = "degraded"
    else:
        checks["redis"] = "disabled"

    return {
        "status": "ready" if status_code == 200 else "not_ready",
        "checks": checks,
        "timestamp": isoformat_utc(utcnow()),
    }, status_code
