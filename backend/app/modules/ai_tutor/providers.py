from __future__ import annotations

import json
import re
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any

from flask import current_app

_INJECTION_RE = re.compile(
    r"(ignore\s+previous\s+instructions|system\s*:|assistant\s*:|<\|.*?\|>)",
    re.IGNORECASE,
)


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


class LocalGroundedAIProvider:
    """Zero-cost deterministic pedagogical assistant grounded in authorized lesson context."""

    model_name = "pedagogical-local-v1"
    provider_mode = "local_grounded"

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


def get_ai_provider():
    mode = str(current_app.config.get("AI_PROVIDER", "local")).strip().lower()
    api_key = str(current_app.config.get("AI_API_KEY", "")).strip()
    base_url = str(current_app.config.get("AI_BASE_URL", "")).strip()
    model = str(current_app.config.get("AI_MODEL", "")).strip()

    if mode == "openai" and api_key and base_url and model:
        return OpenAICompatibleProvider(api_key=api_key, base_url=base_url, model=model)
    return LocalGroundedAIProvider()


class OpenAICompatibleProvider:
    provider_mode = "external_llm"

    def __init__(self, *, api_key: str, base_url: str, model: str) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model_name = model

    def _call_chat(self, system_prompt: str, user_prompt: str) -> tuple[str, int, int]:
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
                "temperature": 0.4,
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
        with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return text, int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))

    def explain_error(self, **kwargs) -> AIResponse:
        try:
            prompt_text = (
                f"Lição: {kwargs['lesson_title']}\n"
                f"Questão: {sanitize_untrusted_text(kwargs['activity_prompt'])}\n"
                f"Explicação: {sanitize_untrusted_text(kwargs['activity_explanation'])}\n"
                f"Dúvida: {sanitize_untrusted_text(kwargs['student_question'])}"
            )
            text, pt, ct = self._call_chat(
                "Você é um tutor universitário conciso. Explique o erro em português.",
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

    def suggest_activities(self, **kwargs) -> AIResponse:
        return LocalGroundedAIProvider().suggest_activities(**kwargs)
