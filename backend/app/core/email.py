from __future__ import annotations

import html
import json
import logging
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from flask import current_app
from sqlalchemy import select

from app.core.crypto import decrypt_secret, mask_api_key
from app.core.time import isoformat_utc
from app.extensions import db
from app.modules.admin.models import IntegrationConfig

logger = logging.getLogger("duogooses.email")

RESEND_API_BASE = "https://api.resend.com"
RESEND_TIMEOUT_SECONDS = 12


@dataclass
class EmailSendResult:
    sent: bool
    skipped: bool = False
    message_id: str | None = None
    error: str | None = None
    status_code: int | None = None


def _http_json_request(
    method: str,
    url: str,
    api_key: str,
    payload: dict[str, Any] | None = None,
) -> tuple[int, dict[str, Any]]:
    """Executes an HTTPS JSON request against Resend API without external HTTP libraries."""
    if not url.startswith("https://"):
        raise ValueError("Resend endpoint must use HTTPS.")
    body_bytes = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(  # noqa: S310
        url=url,
        data=body_bytes,
        method=method.upper(),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "DuoGooses/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=RESEND_TIMEOUT_SECONDS) as resp:  # noqa: S310
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw) if raw.strip() else {}
            return int(resp.status), data if isinstance(data, dict) else {"data": data}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
        try:
            data = json.loads(raw) if raw.strip() else {}
        except ValueError:
            data = {"message": raw[:300]}
        return int(exc.code), data if isinstance(data, dict) else {"message": str(data)}


def _default_app_base_url() -> str:
    explicit = str(current_app.config.get("APP_PUBLIC_URL", "")).strip().rstrip("/")
    if explicit:
        return explicit
    origins = current_app.config.get("CORS_ORIGINS") or []
    if origins:
        return str(origins[0]).strip().rstrip("/")
    return "http://localhost:3080"


def get_resend_integration_row() -> IntegrationConfig | None:
    return db.session.scalar(
        select(IntegrationConfig).where(IntegrationConfig.provider == "resend")
    )


def get_effective_resend_settings(row: IntegrationConfig | None = None) -> dict[str, Any]:
    """Resolves runtime Resend settings from DB (encrypted) with optional env fallback."""
    if row is None:
        row = get_resend_integration_row()
    cfg = dict(row.config_json or {}) if row is not None else {}

    encrypted_key = str(cfg.get("api_key_encrypted") or "").strip()
    api_key = decrypt_secret(encrypted_key) if encrypted_key else ""
    if not api_key:
        api_key = str(current_app.config.get("RESEND_API_KEY", "")).strip()

    from_name = (
        str(cfg.get("from_name") or "").strip()
        or str(current_app.config.get("RESEND_FROM_NAME", "DuoGooses")).strip()
        or "DuoGooses"
    )
    from_email = (
        str(cfg.get("from_email") or "").strip()
        or str(current_app.config.get("RESEND_FROM_EMAIL", "")).strip()
    )
    reply_to = str(cfg.get("reply_to") or "").strip()
    app_base_url = str(cfg.get("app_base_url") or "").strip().rstrip("/") or _default_app_base_url()
    enabled = bool(cfg.get("enabled", False)) if row is not None else bool(api_key and from_email)

    return {
        "enabled": enabled,
        "api_key": api_key,
        "has_api_key": bool(api_key),
        "api_key_masked": str(cfg.get("api_key_masked") or "")
        or (mask_api_key(api_key) if api_key else ""),
        "from_name": from_name,
        "from_email": from_email,
        "reply_to": reply_to,
        "app_base_url": app_base_url,
        "verified_domains": list(cfg.get("verified_domains") or []),
        "last_validated_at": cfg.get("last_validated_at"),
        "last_validation_ok": cfg.get("last_validation_ok"),
        "last_validation_message": str(cfg.get("last_validation_message") or ""),
        "updated_at": isoformat_utc(row.updated_at) if row is not None else None,
    }


def serialize_resend_config(row: IntegrationConfig | None = None) -> dict[str, Any]:
    """Safe public representation for platform_admin UI (NEVER exposes raw/encrypted API key)."""
    eff = get_effective_resend_settings(row)
    if eff["enabled"] and eff["has_api_key"] and eff["from_email"]:
        status = "active"
    elif eff["has_api_key"]:
        status = "configured"
    else:
        status = "not_configured"

    return {
        "provider": "resend",
        "name": "Resend",
        "status": status,
        "enabled": eff["enabled"],
        "description": (
            "Envio transacional de convites de acesso, redefinição de senha e "
            "notificações da plataforma via API Resend."
        ),
        "has_api_key": eff["has_api_key"],
        "api_key_masked": eff["api_key_masked"],
        "from_name": eff["from_name"],
        "from_email": eff["from_email"],
        "reply_to": eff["reply_to"],
        "app_base_url": eff["app_base_url"],
        "verified_domains": eff["verified_domains"],
        "last_validated_at": eff["last_validated_at"],
        "last_validation_ok": eff["last_validation_ok"],
        "last_validation_message": eff["last_validation_message"],
        "updated_at": eff["updated_at"],
    }


def validate_resend_api_key(api_key: str) -> dict[str, Any]:
    """Validates a Resend API key against GET /domains (supports Full & Sending-Only keys)."""
    clean_key = (api_key or "").strip()
    if not clean_key:
        return {
            "valid": False,
            "scope": "missing",
            "domains": [],
            "message": "Informe uma chave de API do Resend para validar.",
        }

    try:
        status, data = _http_json_request("GET", f"{RESEND_API_BASE}/domains", clean_key)
    except Exception as exc:
        logger.warning("resend_validation_network_error", extra={"error": str(exc)[:200]})
        return {
            "valid": False,
            "scope": "error",
            "domains": [],
            "message": (
                "Não foi possível conectar à API do Resend. "
                "Verifique a rede e tente novamente."
            ),
        }

    if status == 200:
        raw_domains = data.get("data") if isinstance(data.get("data"), list) else []
        domains = [
            {
                "id": str(d.get("id", "")),
                "name": str(d.get("name", "")),
                "status": str(d.get("status", "")),
                "region": str(d.get("region", "")),
            }
            for d in raw_domains
            if isinstance(d, dict) and d.get("name")
        ]
        verified_count = sum(1 for d in domains if d["status"].lower() == "verified")
        if domains:
            msg = (
                f"Conexão validada! {verified_count} de {len(domains)} domínio(s) verificado(s)."
            )
        else:
            msg = "Chave Resend válida, mas nenhum domínio verificado foi listado ainda."
        return {
            "valid": True,
            "scope": "full_access",
            "domains": domains,
            "message": msg,
        }

    err_name = str(data.get("name") or "").lower()
    err_msg = str(data.get("message") or "").strip()
    if status in (401, 403) and (
        err_name == "restricted_api_key" or "restricted to only send" in err_msg.lower()
    ):
        return {
            "valid": True,
            "scope": "sending_only",
            "domains": [],
            "message": (
                "Chave válida com permissão exclusiva de envio (Sending Access). "
                "Use 'Enviar e-mail de teste' para confirmar a entrega."
            ),
        }

    if status in (401, 403):
        return {
            "valid": False,
            "scope": "invalid",
            "domains": [],
            "message": "Chave de API Resend inválida ou revogada.",
        }

    return {
        "valid": False,
        "scope": "error",
        "domains": [],
        "message": err_msg or f"Resposta inesperada do Resend (HTTP {status}).",
    }


def send_resend_email(
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str = "",
    override_api_key: str | None = None,
    override_from_name: str | None = None,
    override_from_email: str | None = None,
    override_reply_to: str | None = None,
    force_send: bool = False,
) -> EmailSendResult:
    """Sends a transactional email through Resend REST API."""
    eff = get_effective_resend_settings()
    api_key = (override_api_key or "").strip() or eff["api_key"]
    from_name = (
        override_from_name.strip()
        if override_from_name is not None
        else eff["from_name"]
    )
    from_email = (
        override_from_email.strip()
        if override_from_email is not None
        else eff["from_email"]
    )
    reply_to = (
        override_reply_to.strip()
        if override_reply_to is not None
        else eff["reply_to"]
    )

    if not force_send and not eff["enabled"]:
        return EmailSendResult(sent=False, skipped=True)

    if not api_key:
        return EmailSendResult(
            sent=False,
            skipped=not force_send,
            error="Chave de API do Resend não configurada.",
        )

    if not from_email:
        return EmailSendResult(
            sent=False,
            skipped=not force_send,
            error="E-mail remetente (From) não configurado no Resend.",
        )

    from_header = f"{from_name} <{from_email}>" if from_name else from_email
    payload: dict[str, Any] = {
        "from": from_header,
        "to": [to_email.strip()],
        "subject": subject.strip(),
        "html": html_body,
    }
    if text_body.strip():
        payload["text"] = text_body.strip()
    if reply_to:
        payload["reply_to"] = reply_to

    try:
        status, data = _http_json_request("POST", f"{RESEND_API_BASE}/emails", api_key, payload)
    except Exception as exc:
        logger.warning("resend_send_network_error", extra={"error": str(exc)[:200]})
        return EmailSendResult(
            sent=False,
            error="Falha de conexão ao enviar e-mail via Resend.",
            status_code=502,
        )

    if 200 <= status < 300:
        return EmailSendResult(
            sent=True,
            message_id=str(data.get("id") or ""),
            status_code=status,
        )

    err_msg = str(data.get("message") or f"Erro HTTP {status} no Resend.").strip()
    logger.warning(
        "resend_send_rejected",
        extra={"status_code": status, "error": err_msg[:200]},
    )
    return EmailSendResult(sent=False, error=err_msg, status_code=status)


def _wrap_brand_email(
    title: str, intro: str, cta_label: str | None, cta_url: str | None, footer: str
) -> str:
    safe_title = html.escape(title)
    safe_intro = html.escape(intro)
    safe_footer = html.escape(footer)
    cta_block = ""
    if cta_label and cta_url:
        safe_label = html.escape(cta_label)
        safe_url = html.escape(cta_url, quote=True)
        cta_block = (
            f'<p style="margin:24px 0;">'
            f'<a href="{safe_url}" style="display:inline-block;background:#58CC02;color:#ffffff;'
            f'text-decoration:none;font-weight:700;padding:12px 24px;border-radius:12px;">'
            f"{safe_label}</a></p>"
            f'<p style="font-size:12px;color:#64748b;word-break:break-all;">'
            f"Se o botão não abrir, copie e cole este link:<br>{safe_url}</p>"
        )
    return (
        '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;'
        'background:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">'
        '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;'
        'border-radius:16px;padding:28px;">'
        '<div style="font-size:20px;font-weight:900;color:#58CC02;'
        'margin-bottom:12px;">DuoGooses</div>'
        f'<h1 style="font-size:20px;margin:0 0 12px 0;color:#0f172a;">{safe_title}</h1>'
        f'<p style="font-size:15px;line-height:1.6;color:#334155;margin:0;">{safe_intro}</p>'
        f"{cta_block}"
        f'<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px 0;" />'
        f'<p style="font-size:12px;color:#64748b;margin:0;">{safe_footer}</p>'
        "</div></body></html>"
    )


def build_absolute_app_url(path: str) -> str:
    eff = get_effective_resend_settings()
    base = eff["app_base_url"].rstrip("/")
    clean_path = path if path.startswith("/") else f"/{path}"
    return f"{base}{clean_path}"


def send_test_email(
    *,
    to_email: str,
    override_api_key: str | None = None,
    override_from_name: str | None = None,
    override_from_email: str | None = None,
    override_reply_to: str | None = None,
) -> EmailSendResult:
    subject = "DuoGooses — Teste de integração Resend"
    intro = (
        "Sua integração com o Resend está funcionando corretamente! "
        "Convites de novos usuários e links de redefinição de senha "
        "já podem ser entregues automaticamente."
    )
    html_body = _wrap_brand_email(
        title="Integração Resend validada com sucesso",
        intro=intro,
        cta_label=None,
        cta_url=None,
        footer="E-mail de teste disparado pelo painel Administração → Integrações do DuoGooses.",
    )
    return send_resend_email(
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=intro,
        override_api_key=override_api_key,
        override_from_name=override_from_name,
        override_from_email=override_from_email,
        override_reply_to=override_reply_to,
        force_send=True,
    )


def send_invite_email(
    *,
    to_email: str,
    full_name: str,
    invite_path: str,
    org_name: str | None = None,
) -> EmailSendResult:
    full_url = build_absolute_app_url(invite_path)
    org_clause = f" na instituição {org_name}" if org_name else ""
    intro = (
        f"Olá, {full_name}! Você foi convidado(a) para acessar o DuoGooses{org_clause}. "
        "Clique no botão abaixo para criar sua senha e iniciar sua jornada de aprendizagem."
    )
    html_body = _wrap_brand_email(
        title="Convite de acesso ao DuoGooses",
        intro=intro,
        cta_label="Ativar minha conta",
        cta_url=full_url,
        footer="Este convite expira em 72 horas. Se você não esperava este e-mail, pode ignorá-lo.",
    )
    return send_resend_email(
        to_email=to_email,
        subject="Seu convite de acesso ao DuoGooses",
        html_body=html_body,
        text_body=f"{intro}\n\nAcesse: {full_url}",
    )


def send_password_reset_email(
    *,
    to_email: str,
    full_name: str,
    reset_path: str,
) -> EmailSendResult:
    full_url = build_absolute_app_url(reset_path)
    intro = (
        f"Olá, {full_name}! Recebemos uma solicitação para redefinir a senha "
        "da sua conta no DuoGooses. "
        "Use o botão abaixo para escolher uma nova senha com segurança."
    )
    html_body = _wrap_brand_email(
        title="Redefinição de senha",
        intro=intro,
        cta_label="Redefinir minha senha",
        cta_url=full_url,
        footer="Se você não solicitou a alteração de senha, ignore este e-mail.",
    )
    return send_resend_email(
        to_email=to_email,
        subject="Redefinição de senha — DuoGooses",
        html_body=html_body,
        text_body=f"{intro}\n\nRedefinir senha: {full_url}",
    )
