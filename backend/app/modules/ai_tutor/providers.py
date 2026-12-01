from __future__ import annotations

import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any

from flask import current_app
from sqlalchemy import select

from app.core.crypto import decrypt_secret
from app.extensions import db
from app.modules.ai_tutor.models import AIProviderSetting

_INJECTION_RE = re.compile(
    r"(ignore\s+previous\s+instructions|system\s*:|assistant\s*:|<\|.*?\|>)",
    re.IGNORECASE,
)

SUPPORTED_AI_PROVIDERS: dict[str, dict[str, Any]] = {
    "openai": {
        "id": "openai",
        "label": "OpenAI",
        "default_model": "gpt-4o-mini",
        "models": [
            {"id": "gpt-4o-mini", "label": "OpenAI — GPT-4o mini (rápido e econômico)"},
            {"id": "gpt-4.1-mini", "label": "OpenAI — GPT-4.1 mini"},
            {"id": "gpt-4o", "label": "OpenAI — GPT-4o"},
        ],
        "base_url": "https://api.openai.com/v1",
        "key_placeholder": "sk-proj-...",
        "docs_url": "https://platform.openai.com/api-keys",
    },
    "gemini": {
        "id": "gemini",
        "label": "Google Gemini",
        "default_model": "gemini-2.5-flash",
        "models": [
            {"id": "gemini-2.5-flash", "label": "Gemini — 2.5 Flash (rápido e econômico)"},
            {"id": "gemini-2.5-pro", "label": "Gemini — 2.5 Pro"},
            {"id": "gemini-2.0-flash", "label": "Gemini — 2.0 Flash"},
        ],
        "base_url": "https://generativelanguage.googleapis.com/v1beta",
        "key_placeholder": "AIzaSy...",
        "docs_url": "https://aistudio.google.com/apikey",
    },
    "deepseek": {
        "id": "deepseek",
        "label": "DeepSeek",
        "default_model": "deepseek-chat",
        "models": [
            {"id": "deepseek-chat", "label": "DeepSeek — Chat (V3)"},
            {"id": "deepseek-reasoner", "label": "DeepSeek — Reasoner (R1)"},
        ],
        "base_url": "https://api.deepseek.com/v1",
        "key_placeholder": "sk-...",
        "docs_url": "https://platform.deepseek.com/api_keys",
    },
}

PROVIDER_ORDER = ("openai", "gemini", "deepseek")


def get_provider_spec(provider_id: str) -> dict[str, Any] | None:
    return SUPPORTED_AI_PROVIDERS.get((provider_id or "").strip().lower())


def resolve_provider_model(provider_id: str, requested_model: str | None = None) -> str:
    spec = get_provider_spec(provider_id)
    if spec is None:
        return ""
    clean = (requested_model or "").strip()
    valid_ids = {m["id"] for m in spec["models"]}
    if clean and clean in valid_ids:
        return clean
    return str(spec["default_model"])


def sanitize_untrusted_text(value: str, max_len: int = 1200) -> str:
    cleaned = _INJECTION_RE.sub("[filtered]", value or "")
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    return " ".join(cleaned.split())[:max_len]


@dataclass
class AIResponse:
    content: dict[str, Any]
    provider_mode: str
    model_name: str
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float


@dataclass
class KeyValidationResult:
    valid: bool
    provider: str
    model: str
    status_code: int | None
    latency_ms: int
    message: str
    error_code: str | None = None


def _extract_provider_error_hint(raw_body: str, api_key: str) -> str:
    """Safely extracts a short non-sensitive error hint from an HTTP error body."""
    if not raw_body:
        return ""
    hint = ""
    try:
        parsed = json.loads(raw_body)
        if isinstance(parsed, dict):
            err = parsed.get("error")
            if isinstance(err, dict):
                hint = str(err.get("message") or err.get("status") or "")
            elif isinstance(err, str):
                hint = err
            elif isinstance(parsed.get("message"), str):
                hint = parsed["message"]
    except ValueError:
        hint = ""
    if not hint:
        return ""
    if api_key and api_key in hint:
        hint = hint.replace(api_key, "[redacted]")
    return " ".join(hint.split())[:180]


def validate_provider_api_key(
    provider_id: str,
    api_key: str,
    model: str | None = None,
    *,
    timeout_seconds: int = 12,
) -> KeyValidationResult:
    """Performs a lightweight, zero-token authenticated check against the provider API."""
    pid = (provider_id or "").strip().lower()
    spec = get_provider_spec(pid)
    if spec is None:
        return KeyValidationResult(
            valid=False,
            provider=pid,
            model="",
            status_code=None,
            latency_ms=0,
            message="Provedor de IA não suportado. Selecione OpenAI, Gemini ou DeepSeek.",
            error_code="UNSUPPORTED_PROVIDER",
        )

    resolved_model = resolve_provider_model(pid, model)
    clean_key = (api_key or "").strip()
    if len(clean_key) < 8 or any(ch.isspace() for ch in clean_key):
        return KeyValidationResult(
            valid=False,
            provider=pid,
            model=resolved_model,
            status_code=None,
            latency_ms=0,
            message="Informe uma chave de API válida (sem espaços e com ao menos 8 caracteres).",
            error_code="MALFORMED_API_KEY",
        )

    base_url = str(spec["base_url"]).rstrip("/")
    if pid == "gemini":
        url = f"{base_url}/models"
        headers = {
            "Accept": "application/json",
            "x-goog-api-key": clean_key,
            "User-Agent": "DuoGooses-GansoIA/1.0",
        }
    else:
        # OpenAI and DeepSeek share the OpenAI-compatible GET /models contract
        url = f"{base_url}/models"
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {clean_key}",
            "User-Agent": "DuoGooses-GansoIA/1.0",
        }

    parsed_url = urllib.parse.urlparse(url)
    if parsed_url.scheme != "https":
        raise ValueError("Provider validation endpoint must use HTTPS.")

    req = urllib.request.Request(url, headers=headers, method="GET")  # noqa: S310
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:  # noqa: S310
            status_code = getattr(resp, "status", 200)
            body = resp.read().decode("utf-8", errors="replace")
        latency_ms = int((time.perf_counter() - started) * 1000)

        try:
            data = json.loads(body) if body else {}
        except ValueError:
            data = {}

        if not isinstance(data, dict):
            return KeyValidationResult(
                valid=False,
                provider=pid,
                model=resolved_model,
                status_code=status_code,
                latency_ms=latency_ms,
                message=f"Resposta inesperada do provedor {spec['label']}.",
                error_code="UNEXPECTED_RESPONSE",
            )

        return KeyValidationResult(
            valid=True,
            provider=pid,
            model=resolved_model,
            status_code=status_code,
            latency_ms=latency_ms,
            message=(
                f"Chave validada com sucesso! Conexão ativa com {spec['label']} "
                f"(modelo {resolved_model})."
            ),
        )
    except urllib.error.HTTPError as exc:
        latency_ms = int((time.perf_counter() - started) * 1000)
        raw_err = ""
        try:
            raw_err = exc.read().decode("utf-8", errors="replace")
        except Exception:
            raw_err = ""
        hint = _extract_provider_error_hint(raw_err, clean_key)
        code = exc.code

        # Gemini frequently returns HTTP 400 with API_KEY_INVALID for bad keys
        is_gemini_bad_key = (
            pid == "gemini"
            and code == 400
            and ("API_KEY_INVALID" in raw_err or "API key not valid" in raw_err)
        )
        if code in {401, 403} or is_gemini_bad_key:
            detail = f" Detalhe: {hint}" if hint else ""
            return KeyValidationResult(
                valid=False,
                provider=pid,
                model=resolved_model,
                status_code=code,
                latency_ms=latency_ms,
                message=(
                    f"Chave de API inválida ou sem permissão em {spec['label']}.{detail}"
                ),
                error_code="INVALID_API_KEY",
            )
        if code == 429:
            return KeyValidationResult(
                valid=False,
                provider=pid,
                model=resolved_model,
                status_code=code,
                latency_ms=latency_ms,
                message=(
                    f"Chave reconhecida em {spec['label']}, mas sem cota disponível ou limite "
                    "de requisições atingido (HTTP 429)."
                ),
                error_code="RATE_LIMITED_OR_NO_QUOTA",
            )
        detail = f" ({hint})" if hint else ""
        return KeyValidationResult(
            valid=False,
            provider=pid,
            model=resolved_model,
            status_code=code,
            latency_ms=latency_ms,
            message=f"{spec['label']} retornou erro HTTP {code}{detail}.",
            error_code="PROVIDER_HTTP_ERROR",
        )
    except (urllib.error.URLError, TimeoutError, OSError):
        latency_ms = int((time.perf_counter() - started) * 1000)
        return KeyValidationResult(
            valid=False,
            provider=pid,
            model=resolved_model,
            status_code=None,
            latency_ms=latency_ms,
            message=(
                f"Não foi possível conectar a {spec['label']} "
                "(timeout ou erro de rede). Tente novamente."
            ),
            error_code="PROVIDER_UNREACHABLE",
        )


def _strip_json_fences(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _normalize_suggested_activities(
    raw_text: str,
    *,
    activity_type: str,
    count: int,
) -> list[dict[str, Any]] | None:
    """Parses and strictly validates LLM-generated activity drafts before returning."""
    try:
        parsed = json.loads(_strip_json_fences(raw_text))
    except ValueError:
        return None
    items = parsed.get("suggestions") if isinstance(parsed, dict) else parsed
    if not isinstance(items, list) or not items:
        return None

    normalized: list[dict[str, Any]] = []
    for item in items[: max(1, min(count, 3))]:
        if not isinstance(item, dict):
            continue
        prompt = str(item.get("prompt") or "").strip()
        content_payload = item.get("content_payload")
        answer_key = item.get("answer_key")
        if not prompt or not isinstance(content_payload, dict) or not isinstance(answer_key, dict):
            continue
        normalized.append(
            {
                "activity_type": activity_type,
                "difficulty": (
                    item.get("difficulty")
                    if item.get("difficulty") in {"easy", "medium", "hard"}
                    else "medium"
                ),
                "bloom_level": (
                    item.get("bloom_level")
                    if item.get("bloom_level")
                    in {"remember", "understand", "apply", "analyze", "evaluate", "create"}
                    else "understand"
                ),
                "prompt": prompt[:500],
                "instruction": str(item.get("instruction") or "")[:300],
                "content_payload": content_payload,
                "answer_key": answer_key,
                "explanation": str(item.get("explanation") or "")[:800],
                "ai_generated": True,
            }
        )
    return normalized or None


class LocalGroundedAIProvider:
    """Zero-cost deterministic pedagogical assistant grounded in authorized lesson context."""

    provider_id = "local"
    model_name = "pedagogical-local-v1"
    provider_mode = "local_grounded"

    def generate_text(
        self, system_prompt: str, user_prompt: str, *, temperature: float = 0.4
    ) -> tuple[str, int, int]:
        safe = sanitize_untrusted_text(user_prompt, 400)
        return (
            f"Modo local ativo (sem modelo externo configurado). Contexto recebido: {safe}",
            max(10, len(safe) // 4),
            20,
        )

    def explain_error(
        self,
        *,
        lesson_title: str,
        lesson_objective: str,
        activity_prompt: str,
        activity_explanation: str,
        student_question: str,
    ) -> AIResponse:
        safe_q = sanitize_untrusted_text(student_question, 300)
        safe_prompt = sanitize_untrusted_text(activity_prompt, 400)
        safe_exp = sanitize_untrusted_text(activity_explanation, 600)
        obj_text = lesson_objective or "compreender o conceito central"
        exp_text = safe_exp or "Conecte a definição formal com um exemplo prático."

        steps = [
            f"1. Releia o objetivo da lição '{lesson_title}': {obj_text}.",
            f'2. Observe o foco da questão: "{safe_prompt}".',
            f"3. Conceito-chave: {exp_text}",
        ]
        if safe_q:
            steps.append(
                f'4. Sobre sua dúvida ("{safe_q}"): verifique qual termo restringe a resposta.'
            )

        return AIResponse(
            content={
                "summary": (
                    safe_exp
                    or f"Revise o conceito principal de '{lesson_title}' comparando exemplos."
                ),
                "guided_steps": steps,
                "study_tip": (
                    "Tente explicar o conceito em uma frase própria antes de refazer o item "
                    "na Revisão Inteligente."
                ),
            },
            provider_mode=self.provider_mode,
            model_name=self.model_name,
            prompt_tokens=max(20, len(safe_prompt) // 4),
            completion_tokens=max(40, len(" ".join(steps)) // 4),
            estimated_cost_usd=0.0,
        )

    def suggest_activities(
        self,
        *,
        lesson_title: str,
        lesson_objective: str,
        topic: str,
        activity_type: str,
        count: int,
    ) -> AIResponse:
        safe_topic = sanitize_untrusted_text(topic or lesson_title, 200)
        safe_obj = sanitize_untrusted_text(lesson_objective or safe_topic, 300)
        suggestions: list[dict[str, Any]] = []

        for idx in range(max(1, min(count, 3))):
            if activity_type == "true_false":
                suggestions.append(
                    {
                        "activity_type": "true_false",
                        "difficulty": "easy",
                        "bloom_level": "understand",
                        "prompt": f"[Rascunho IA #{idx + 1}] Avalie sobre {safe_topic}:",
                        "instruction": (
                            "Marque Verdadeiro ou Falso e revise o enunciado antes de publicar."
                        ),
                        "content_payload": {
                            "statement": (
                                f"Em {safe_topic}, o objetivo central inclui: {safe_obj}."
                            )
                        },
                        "answer_key": {"correct": True},
                        "explanation": (
                            f"Rascunho assistido por IA ancorado em '{lesson_title}'. "
                            "Revise e adapte."
                        ),
                        "ai_generated": True,
                    }
                )
            elif activity_type == "flashcard":
                suggestions.append(
                    {
                        "activity_type": "flashcard",
                        "difficulty": "easy",
                        "bloom_level": "remember",
                        "prompt": f"[Rascunho IA #{idx + 1}] Cartão de revisão: {safe_topic}",
                        "instruction": "Tente recordar a definição antes de virar o cartão.",
                        "content_payload": {
                            "front": f"Qual é a ideia central de {safe_topic}?",
                            "hint": f"Relacione com: {lesson_title}",
                        },
                        "answer_key": {"back": safe_obj},
                        "explanation": "Cartão sugerido como rascunho; exige revisão docente.",
                        "ai_generated": True,
                    }
                )
            else:
                suggestions.append(
                    {
                        "activity_type": "multiple_choice",
                        "difficulty": "medium",
                        "bloom_level": "apply",
                        "prompt": (
                            f"[Rascunho IA #{idx + 1}] Em relação a {safe_topic}, "
                            "qual alternativa melhor representa o conceito estudado?"
                        ),
                        "instruction": (
                            "Selecione a alternativa correta (rascunho para curadoria docente)."
                        ),
                        "content_payload": {
                            "options": [
                                {"id": "a", "text": f"Aplicação consistente com: {safe_obj[:140]}"},
                                {
                                    "id": "b",
                                    "text": "Interpretação desconectada dos fundamentos da unidade",
                                },
                                {
                                    "id": "c",
                                    "text": "Generalização sem critério técnico ou evidência",
                                },
                                {
                                    "id": "d",
                                    "text": "Negação direta do conceito apresentado na lição",
                                },
                            ],
                            "multi_select": False,
                        },
                        "answer_key": {"correct_option_ids": ["a"]},
                        "explanation": (
                            f"Sugestão em rascunho sobre '{safe_topic}'. "
                            "Substitua distratores por erros reais da turma antes de publicar."
                        ),
                        "ai_generated": True,
                    }
                )

        return AIResponse(
            content={"suggestions": suggestions},
            provider_mode=self.provider_mode,
            model_name=self.model_name,
            prompt_tokens=max(30, len(safe_topic) // 3),
            completion_tokens=120 * len(suggestions),
            estimated_cost_usd=0.0,
        )


class _ExternalLLMBase:
    provider_id: str = "external"
    provider_mode: str = "external_llm"
    model_name: str = ""

    def generate_text(
        self, system_prompt: str, user_prompt: str, *, temperature: float = 0.4
    ) -> tuple[str, int, int]:
        raise NotImplementedError

    def explain_error(self, **kwargs) -> AIResponse:
        try:
            safe_exp = sanitize_untrusted_text(kwargs["activity_explanation"], 600)
            prompt_text = (
                f"Lição: {sanitize_untrusted_text(kwargs['lesson_title'], 200)}\n"
                f"Objetivo: {sanitize_untrusted_text(kwargs['lesson_objective'], 300)}\n"
                f"Questão: {sanitize_untrusted_text(kwargs['activity_prompt'], 400)}\n"
                f"Explicação oficial: {safe_exp}\n"
                f"Dúvida do estudante: {sanitize_untrusted_text(kwargs['student_question'], 300)}"
            )
            text, pt, ct = self.generate_text(
                "Você é o Ganso IA, tutor universitário conciso e acolhedor. "
                "Explique o conceito e o erro em português claro, sem inventar fatos.",
                prompt_text,
            )
            return AIResponse(
                content={"summary": text, "guided_steps": [], "study_tip": ""},
                provider_mode=self.provider_mode,
                model_name=self.model_name,
                prompt_tokens=pt,
                completion_tokens=ct,
                estimated_cost_usd=round((pt * 0.000001 + ct * 0.000002), 6),
            )
        except Exception:
            return LocalGroundedAIProvider().explain_error(**kwargs)

    def suggest_activities(
        self,
        *,
        lesson_title: str,
        lesson_objective: str,
        topic: str,
        activity_type: str,
        count: int,
    ) -> AIResponse:
        try:
            safe_topic = sanitize_untrusted_text(topic or lesson_title, 200)
            safe_obj = sanitize_untrusted_text(lesson_objective or safe_topic, 300)
            schema_hint = {
                "multiple_choice": (
                    '{"suggestions":[{"prompt":"...","instruction":"...",'
                    '"difficulty":"easy|medium|hard","bloom_level":"apply",'
                    '"content_payload":{"options":[{"id":"a","text":"..."},{"id":"b","text":"..."},'
                    '{"id":"c","text":"..."},{"id":"d","text":"..."}],"multi_select":false},'
                    '"answer_key":{"correct_option_ids":["a"]},"explanation":"..."}]}'
                ),
                "true_false": (
                    '{"suggestions":[{"prompt":"...","instruction":"...",'
                    '"difficulty":"easy","bloom_level":"understand",'
                    '"content_payload":{"statement":"..."},'
                    '"answer_key":{"correct":true},"explanation":"..."}]}'
                ),
                "flashcard": (
                    '{"suggestions":[{"prompt":"...","instruction":"...",'
                    '"difficulty":"easy","bloom_level":"remember",'
                    '"content_payload":{"front":"...","hint":"..."},'
                    '"answer_key":{"back":"..."},"explanation":"..."}]}'
                ),
            }.get(activity_type, "")
            user_prompt = (
                f"Crie {max(1, min(count, 3))} rascunho(s) de atividade universitária do tipo "
                f"'{activity_type}' em português sobre o tema '{safe_topic}' "
                f"(lição '{sanitize_untrusted_text(lesson_title, 180)}', objetivo: '{safe_obj}'). "
                f"Responda EXCLUSIVAMENTE com JSON válido seguindo o formato: {schema_hint}"
            )
            text, pt, ct = self.generate_text(
                "Você é o Ganso IA, assistente pedagógico para professores universitários. "
                "Retorne apenas JSON válido sem texto extra.",
                user_prompt,
                temperature=0.35,
            )
            suggestions = _normalize_suggested_activities(
                text, activity_type=activity_type, count=count
            )
            if not suggestions:
                raise ValueError("Invalid JSON suggestion format from external provider.")
            return AIResponse(
                content={"suggestions": suggestions},
                provider_mode=self.provider_mode,
                model_name=self.model_name,
                prompt_tokens=pt,
                completion_tokens=ct,
                estimated_cost_usd=round((pt * 0.000001 + ct * 0.000002), 6),
            )
        except Exception:
            return LocalGroundedAIProvider().suggest_activities(
                lesson_title=lesson_title,
                lesson_objective=lesson_objective,
                topic=topic,
                activity_type=activity_type,
                count=count,
            )


class OpenAICompatibleProvider(_ExternalLLMBase):
    """Supports OpenAI and DeepSeek chat completion APIs."""

    def __init__(
        self, *, api_key: str, base_url: str, model: str, provider_id: str = "openai"
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model_name = model
        self.provider_id = provider_id
        self.provider_mode = f"{provider_id}_api"

    def generate_text(
        self, system_prompt: str, user_prompt: str, *, temperature: float = 0.4
    ) -> tuple[str, int, int]:
        url = f"{self.base_url}/chat/completions"
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in {"https", "http"}:
            raise ValueError("AI_BASE_URL must use http or https scheme.")

        payload = json.dumps(
            {
                "model": self.model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": temperature,
            }
        ).encode("utf-8")
        req = urllib.request.Request(  # noqa: S310
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return text, int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))


class GeminiAIProvider(_ExternalLLMBase):
    """Native Google Gemini REST API provider (x-goog-api-key header)."""

    provider_id = "gemini"
    provider_mode = "gemini_api"

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-2.5-flash",
        base_url: str = "https://generativelanguage.googleapis.com/v1beta",
    ) -> None:
        self.api_key = api_key
        self.model_name = model
        self.base_url = base_url.rstrip("/")

    def generate_text(
        self, system_prompt: str, user_prompt: str, *, temperature: float = 0.4
    ) -> tuple[str, int, int]:
        safe_model = urllib.parse.quote(self.model_name, safe="-_.")
        url = f"{self.base_url}/models/{safe_model}:generateContent"
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https":
            raise ValueError("Gemini base URL must use HTTPS.")

        payload = json.dumps(
            {
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"temperature": temperature},
            }
        ).encode("utf-8")
        req = urllib.request.Request(  # noqa: S310
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": self.api_key,
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(str(p.get("text", "")) for p in parts).strip()
        if not text:
            raise ValueError("Empty response from Gemini API.")
        usage = data.get("usageMetadata", {})
        return (
            text,
            int(usage.get("promptTokenCount", 0)),
            int(usage.get("candidatesTokenCount", 0)),
        )


def build_external_provider(provider_id: str, api_key: str, model: str | None = None):
    pid = (provider_id or "").strip().lower()
    spec = get_provider_spec(pid)
    if spec is None or not api_key:
        return LocalGroundedAIProvider()
    resolved_model = resolve_provider_model(pid, model)
    if pid == "gemini":
        return GeminiAIProvider(api_key=api_key, model=resolved_model, base_url=spec["base_url"])
    return OpenAICompatibleProvider(
        api_key=api_key,
        base_url=spec["base_url"],
        model=resolved_model,
        provider_id=pid,
    )


def get_ai_provider():
    """Resolves the active Ganso IA provider: DB settings first, then env vars, then local."""
    try:
        setting = db.session.scalar(
            select(AIProviderSetting).where(AIProviderSetting.scope == "platform")
        )
        if setting and setting.active_provider in SUPPORTED_AI_PROVIDERS:
            cfg = (setting.provider_configs_json or {}).get(setting.active_provider) or {}
            decrypted_key = decrypt_secret(str(cfg.get("encrypted_api_key", "")))
            if decrypted_key:
                model = setting.active_model or str(cfg.get("selected_model", ""))
                return build_external_provider(setting.active_provider, decrypted_key, model)
    except Exception:
        # Never block learning endpoints if settings table is not yet migrated or unavailable
        logging.getLogger(__name__).debug("AIProviderSetting lookup skipped; falling back to env.")

    mode = str(current_app.config.get("AI_PROVIDER", "local")).strip().lower()
    api_key = str(current_app.config.get("AI_API_KEY", "")).strip()
    base_url = str(current_app.config.get("AI_BASE_URL", "")).strip()
    model = str(current_app.config.get("AI_MODEL", "")).strip()

    if mode in SUPPORTED_AI_PROVIDERS and api_key:
        spec = SUPPORTED_AI_PROVIDERS[mode]
        resolved_model = resolve_provider_model(mode, model)
        if mode == "gemini":
            return GeminiAIProvider(
                api_key=api_key,
                model=resolved_model,
                base_url=base_url or spec["base_url"],
            )
        return OpenAICompatibleProvider(
            api_key=api_key,
            base_url=base_url or spec["base_url"],
            model=resolved_model,
            provider_id=mode,
        )
    return LocalGroundedAIProvider()
