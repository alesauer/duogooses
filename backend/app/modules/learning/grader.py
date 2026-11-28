from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from typing import Any

from app.core.errors import AppError


@dataclass(frozen=True)
class GradeResult:
    is_correct: bool
    score: float
    feedback_message: str
    correct_answer_summary: dict[str, Any]


def _normalize_text(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", value.strip().lower())
    no_accents = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return " ".join(no_accents.split())


def grade_activity(
    *,
    activity_type: str,
    content_payload: dict[str, Any],
    answer_key: dict[str, Any],
    explanation: str,
    submitted_answer: dict[str, Any],
) -> GradeResult:
    """Authoritative server-side grader for all supported activity types."""
    if not isinstance(submitted_answer, dict):
        raise AppError("INVALID_ANSWER", "O formato da resposta submetida é inválido.", 422)

    if activity_type == "multiple_choice":
        selected = submitted_answer.get("selected_option_ids")
        if selected is None and "selected_option_id" in submitted_answer:
            selected = [submitted_answer["selected_option_id"]]
        if not isinstance(selected, list):
            raise AppError("INVALID_ANSWER", "Informe selected_option_ids como lista.", 422)
        expected = set(answer_key.get("correct_option_ids", []))
        got = {str(x) for x in selected}
        is_correct = got == expected
        score = 1.0 if is_correct else 0.0
        fb = (
            explanation or "Excelente! Você identificou a alternativa correta."
            if is_correct
            else explanation
            or "Ainda não foi dessa vez. Revise o conceito principal e tente novamente na revisão."
        )
        return GradeResult(
            is_correct=is_correct,
            score=score,
            feedback_message=fb,
            correct_answer_summary={"correct_option_ids": sorted(expected)},
        )

    if activity_type == "true_false":
        val = submitted_answer.get("value")
        if not isinstance(val, bool):
            raise AppError("INVALID_ANSWER", "Informe value como booleano (true/false).", 422)
        expected = bool(answer_key.get("correct"))
        is_correct = val is expected
        fb = (
            explanation or "Correto! Boa leitura crítica da afirmação."
            if is_correct
            else explanation or "Atenção ao detalhe da afirmação — releia o conceito."
        )
        return GradeResult(
            is_correct=is_correct,
            score=1.0 if is_correct else 0.0,
            feedback_message=fb,
            correct_answer_summary={"correct": expected},
        )

    if activity_type == "matching":
        pairs = submitted_answer.get("pairs")
        if not isinstance(pairs, dict):
            raise AppError("INVALID_ANSWER", "Informe pairs como mapa left_id -> right_id.", 422)
        expected_pairs: dict[str, str] = answer_key.get("pairs", {})
        if not expected_pairs:
            return GradeResult(False, 0.0, explanation, {"pairs": expected_pairs})
        matched = sum(1 for k, v in expected_pairs.items() if str(pairs.get(k, "")) == str(v))
        score = round(matched / len(expected_pairs), 4)
        is_correct = matched == len(expected_pairs)
        fb = (
            explanation or "Todas as associações estão corretas!"
            if is_correct
            else explanation
            or (
                f"Você acertou {matched} de {len(expected_pairs)} associações. "
                "Veja o gabarito abaixo."
            )
        )
        return GradeResult(
            is_correct=is_correct,
            score=score,
            feedback_message=fb,
            correct_answer_summary={"pairs": expected_pairs},
        )

    if activity_type == "ordering":
        order = submitted_answer.get("ordered_ids")
        if not isinstance(order, list):
            raise AppError("INVALID_ANSWER", "Informe ordered_ids como lista.", 422)
        expected_order: list[str] = [str(x) for x in answer_key.get("correct_order", [])]
        got_order = [str(x) for x in order]
        if not expected_order:
            return GradeResult(False, 0.0, explanation, {"correct_order": expected_order})
        in_place = sum(
            1
            for idx, eid in enumerate(expected_order)
            if idx < len(got_order) and got_order[idx] == eid
        )
        score = round(in_place / len(expected_order), 4)
        is_correct = got_order == expected_order
        fb = (
            explanation or "Sequência perfeita! Você dominou a ordem lógica."
            if is_correct
            else explanation
            or f"{in_place} de {len(expected_order)} itens estavam na posição correta."
        )
        return GradeResult(
            is_correct=is_correct,
            score=score,
            feedback_message=fb,
            correct_answer_summary={"correct_order": expected_order},
        )

    if activity_type == "flashcard":
        rating = str(submitted_answer.get("rating", "")).lower().strip()
        rating_scores = {"again": 0.0, "hard": 0.6, "good": 0.85, "easy": 1.0}
        if rating not in rating_scores:
            raise AppError(
                "INVALID_ANSWER",
                "Informe rating como 'again', 'hard', 'good' ou 'easy'.",
                422,
            )
        score = rating_scores[rating]
        is_correct = rating != "again"
        back = str(answer_key.get("back", ""))
        fb = (
            explanation or "Ótimo! Vamos espaçar a próxima revisão deste cartão."
            if is_correct
            else explanation or "Sem problemas! Vamos agendar este cartão para revisão em breve."
        )
        return GradeResult(
            is_correct=is_correct,
            score=score,
            feedback_message=fb,
            correct_answer_summary={"back": back},
        )

    if activity_type == "fill_blank":
        blanks = submitted_answer.get("blanks")
        if not isinstance(blanks, dict):
            raise AppError("INVALID_ANSWER", "Informe blanks como mapa blank_id -> texto.", 422)
        expected_map: dict[str, list[str]] = answer_key.get("accepted_answers", {})
        if not expected_map:
            return GradeResult(False, 0.0, explanation, {"accepted_answers": expected_map})
        correct_blanks = 0
        for bid, accepted_list in expected_map.items():
            norm_got = _normalize_text(str(blanks.get(bid, "")))
            norm_accepted = {_normalize_text(str(a)) for a in accepted_list}
            if norm_got in norm_accepted:
                correct_blanks += 1
        score = round(correct_blanks / len(expected_map), 4)
        is_correct = correct_blanks == len(expected_map)
        fb = (
            explanation or "Preenchimento exato! Excelente domínio conceitual."
            if is_correct
            else explanation
            or (
                f"Você acertou {correct_blanks} de {len(expected_map)} lacunas. "
                "Compare com a resposta esperada."
            )
        )
        return GradeResult(
            is_correct=is_correct,
            score=score,
            feedback_message=fb,
            correct_answer_summary={
                "accepted_answers": {k: v[0] for k, v in expected_map.items() if v}
            },
        )

    raise AppError("UNSUPPORTED_ACTIVITY", f"Tipo de atividade não suportado: {activity_type}", 422)
