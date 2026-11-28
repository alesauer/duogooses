from __future__ import annotations

import logging
import sys
import time
import uuid
from typing import Any

from flask import Flask, g, jsonify, request
from pydantic import ValidationError as PydanticValidationError
from werkzeug.exceptions import HTTPException


class AppError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: dict[str, Any] | list[Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


def get_request_id() -> str:
    req_id = getattr(g, "request_id", None)
    if not req_id:
        req_id = str(uuid.uuid4())
        g.request_id = req_id
    return req_id


def error_response(
    code: str,
    message: str,
    status_code: int = 400,
    details: dict[str, Any] | list[Any] | None = None,
):
    payload = {
        "code": code,
        "message": message,
        "details": details if details is not None else {},
        "request_id": get_request_id(),
    }
    return jsonify(payload), status_code


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        import json
        from datetime import UTC, datetime

        log_entry: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in ("request_id", "method", "path", "status_code", "duration_ms", "user_id"):
            val = getattr(record, key, None)
            if val is not None:
                log_entry[key] = val
        return json.dumps(log_entry, ensure_ascii=False)


def configure_logging(app: Flask) -> None:
    level = getattr(logging, str(app.config.get("LOG_LEVEL", "INFO")).upper(), logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonLogFormatter())
    root_logger = logging.getLogger("duogooses")
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(level)
    root_logger.propagate = False


def register_request_hooks(app: Flask) -> None:
    logger = logging.getLogger("duogooses.http")

    @app.before_request
    def _assign_request_id() -> None:
        incoming = request.headers.get("X-Request-Id", "").strip()
        g.request_id = incoming[:64] if incoming else str(uuid.uuid4())
        g.request_started_at = time.perf_counter()

    @app.after_request
    def _attach_headers(response):
        response.headers["X-Request-Id"] = get_request_id()
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        started = getattr(g, "request_started_at", None)
        duration_ms = round((time.perf_counter() - started) * 1000, 2) if started else None
        logger.info(
            "http_request",
            extra={
                "request_id": get_request_id(),
                "method": request.method,
                "path": request.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
            },
        )
        return response


def register_error_handlers(app: Flask) -> None:
    logger = logging.getLogger("duogooses.errors")

    @app.errorhandler(AppError)
    def handle_app_error(exc: AppError):
        return error_response(exc.code, exc.message, exc.status_code, exc.details)

    @app.errorhandler(PydanticValidationError)
    def handle_pydantic_error(exc: PydanticValidationError):
        safe_errors = [
            {
                "loc": list(err.get("loc", [])),
                "msg": err.get("msg", "Invalid value"),
                "type": err.get("type", "value_error"),
            }
            for err in exc.errors()
        ]
        return error_response(
            "VALIDATION_ERROR",
            "Dados inválidos na requisição.",
            422,
            {"fields": safe_errors},
        )

    @app.errorhandler(HTTPException)
    def handle_http_exception(exc: HTTPException):
        code = (exc.name or "HTTP_ERROR").upper().replace(" ", "_")
        details = {}
        if getattr(exc, "data", None) and isinstance(exc.data, dict):
            details = exc.data.get("errors") or exc.data.get("messages") or {}
        return error_response(
            code,
            exc.description or "Erro na requisição.",
            exc.code or 500,
            details,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(exc: Exception):
        logger.exception(
            "unhandled_exception",
            extra={"request_id": get_request_id(), "path": request.path},
        )
        return error_response(
            "INTERNAL_SERVER_ERROR",
            "Ocorreu um erro interno inesperado.",
            500,
            {},
        )
