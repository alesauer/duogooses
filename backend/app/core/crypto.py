from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from flask import current_app

_ENC_PREFIX = "enc:v1:"


def _build_fernet() -> Fernet:
    explicit_key = str(current_app.config.get("AI_ENCRYPTION_KEY", "")).strip()
    if explicit_key:
        raw = hashlib.sha256(explicit_key.encode("utf-8")).digest()
    else:
        secret = str(current_app.config.get("SECRET_KEY", "")).strip()
        raw = hashlib.sha256(f"{secret}:duogooses-ai-secrets:v1".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(raw))


def encrypt_secret(plaintext: str) -> str:
    """Encrypts a secret string at rest using authenticated Fernet (AES-CBC + HMAC-SHA256)."""
    clean = (plaintext or "").strip()
    if not clean:
        return ""
    token = _build_fernet().encrypt(clean.encode("utf-8")).decode("ascii")
    return f"{_ENC_PREFIX}{token}"


def decrypt_secret(ciphertext: str) -> str:
    """Decrypts an encrypted secret. Returns empty string if empty or invalid."""
    if not ciphertext:
        return ""
    if not ciphertext.startswith(_ENC_PREFIX):
        return ""
    token = ciphertext[len(_ENC_PREFIX) :].encode("ascii")
    try:
        return _build_fernet().decrypt(token).decode("utf-8")
    except (InvalidToken, ValueError):
        return ""


def mask_api_key(api_key: str) -> str:
    """Returns a non-sensitive masked preview of an API key for UI display only."""
    clean = (api_key or "").strip()
    if not clean:
        return ""
    if len(clean) <= 8:
        return "••••••••"
    if len(clean) <= 12:
        return f"{clean[:3]}••••{clean[-3:]}"
    return f"{clean[:4]}••••••{clean[-4:]}"
