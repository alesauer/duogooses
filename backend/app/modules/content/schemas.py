from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.errors import AppError

ActivityType = Literal[
    "multiple_choice",
    "true_false",
    "matching",
    "ordering",
    "flashcard",
    "fill_blank",
]
DifficultyLevel = Literal["easy", "medium", "hard"]
BloomLevel = Literal["remember", "understand", "apply", "analyze", "evaluate", "create"]
EditorialStatus = Literal["draft", "in_review", "approved", "published", "archived"]

ACTIVITY_TYPES = (
    "multiple_choice",
    "true_false",
    "matching",
    "ordering",
    "flashcard",
    "fill_blank",
)


class ChoiceOption(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=1000)


class MultipleChoicePayload(BaseModel):
    options: list[ChoiceOption] = Field(min_length=2, max_length=8)
    multi_select: bool = False


class MultipleChoiceKey(BaseModel):
    correct_option_ids: list[str] = Field(min_length=1)


class TrueFalsePayload(BaseModel):
    statement: str = Field(min_length=1, max_length=2000)


class TrueFalseKey(BaseModel):
    correct: bool


class PairItem(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=500)


class MatchingPayload(BaseModel):
    left_items: list[PairItem] = Field(min_length=2, max_length=8)
    right_items: list[PairItem] = Field(min_length=2, max_length=8)


class MatchingKey(BaseModel):
    pairs: dict[str, str] = Field(min_length=2)


class OrderingPayload(BaseModel):
    items: list[PairItem] = Field(min_length=2, max_length=10)


class OrderingKey(BaseModel):
    correct_order: list[str] = Field(min_length=2)


class FlashcardPayload(BaseModel):
    front: str = Field(min_length=1, max_length=2000)
    hint: str = Field(default="", max_length=500)


class FlashcardKey(BaseModel):
    back: str = Field(min_length=1, max_length=3000)


class BlankSpec(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    placeholder: str = Field(default="...", max_length=120)


class FillBlankPayload(BaseModel):
    template: str = Field(min_length=1, max_length=3000)
    blanks: list[BlankSpec] = Field(min_length=1, max_length=8)


class FillBlankKey(BaseModel):
    accepted_answers: dict[str, list[str]] = Field(min_length=1)


class CreateActivityPayload(BaseModel):
    competency_id: str | None = None
    activity_type: ActivityType
    difficulty: DifficultyLevel = "medium"
    bloom_level: BloomLevel = "understand"
    prompt: str = Field(min_length=2, max_length=4000)
    instruction: str = Field(default="", max_length=1000)
    content_payload: dict[str, Any]
    answer_key: dict[str, Any]
    explanation: str = Field(default="", max_length=4000)
    xp_reward: int | None = Field(default=None, ge=0, le=500)
    ai_generated: bool = False


def validate_activity_contract(
    activity_type: str,
    content_payload: dict[str, Any],
    answer_key: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    if activity_type == "multiple_choice":
        norm_payload = dict(content_payload)
        if "allow_multiple" in norm_payload and "multi_select" not in norm_payload:
            norm_payload["multi_select"] = norm_payload.pop("allow_multiple")
        p = MultipleChoicePayload.model_validate(norm_payload)
        k = MultipleChoiceKey.model_validate(answer_key)
        opt_ids = {o.id for o in p.options}
        if not set(k.correct_option_ids).issubset(opt_ids):
            raise AppError(
                "INVALID_ANSWER_KEY",
                "As alternativas corretas devem existir em content_payload.options.",
                422,
            )
        if not p.multi_select and len(k.correct_option_ids) != 1:
            raise AppError(
                "INVALID_ANSWER_KEY",
                "Múltipla escolha simples exige exatamente 1 alternativa correta.",
                422,
            )
        return p.model_dump(), k.model_dump()

    if activity_type == "true_false":
        p = TrueFalsePayload.model_validate(content_payload)
        norm_key = dict(answer_key)
        if "correct_value" in norm_key and "correct" not in norm_key:
            norm_key["correct"] = norm_key.pop("correct_value")
        k = TrueFalseKey.model_validate(norm_key)
        return p.model_dump(), k.model_dump()

    if activity_type == "matching":
        p = MatchingPayload.model_validate(content_payload)
        k = MatchingKey.model_validate(answer_key)
        left_ids = {i.id for i in p.left_items}
        right_ids = {i.id for i in p.right_items}
        if set(k.pairs.keys()) != left_ids or not set(k.pairs.values()).issubset(right_ids):
            raise AppError(
                "INVALID_ANSWER_KEY",
                "Os pares do gabarito devem mapear todos os itens da esquerda para a direita.",
                422,
            )
        return p.model_dump(), k.model_dump()

    if activity_type == "ordering":
        p = OrderingPayload.model_validate(content_payload)
        k = OrderingKey.model_validate(answer_key)
        item_ids = [i.id for i in p.items]
        if set(k.correct_order) != set(item_ids) or len(k.correct_order) != len(item_ids):
            raise AppError(
                "INVALID_ANSWER_KEY",
                "correct_order deve conter exatamente todos os IDs dos itens.",
                422,
            )
        return p.model_dump(), k.model_dump()

    if activity_type == "flashcard":
        p = FlashcardPayload.model_validate(content_payload)
        k = FlashcardKey.model_validate(answer_key)
        return p.model_dump(), k.model_dump()

    if activity_type == "fill_blank":
        p = FillBlankPayload.model_validate(content_payload)
        k = FillBlankKey.model_validate(answer_key)
        blank_ids = {b.id for b in p.blanks}
        if set(k.accepted_answers.keys()) != blank_ids:
            raise AppError(
                "INVALID_ANSWER_KEY",
                "accepted_answers deve conter entradas para todas as lacunas definidas.",
                422,
            )
        for bid, answers in k.accepted_answers.items():
            if not answers or not any(a.strip() for a in answers):
                raise AppError(
                    "INVALID_ANSWER_KEY",
                    f"Lacuna '{bid}' precisa de pelo menos uma resposta aceita.",
                    422,
                )
        return p.model_dump(), k.model_dump()

    raise AppError(
        "INVALID_ACTIVITY_TYPE", f"Tipo de atividade não suportado: {activity_type}", 422
    )
