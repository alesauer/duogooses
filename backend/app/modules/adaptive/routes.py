from __future__ import annotations

import uuid

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.errors import AppError
from app.core.security import get_current_access, parse_uuid, require_auth
from app.extensions import db
from app.modules.adaptive.models import ReviewItem
from app.modules.adaptive.service import (
    get_due_review_items,
    get_user_mastery,
    record_learning_evidence,
)
from app.modules.content.models import ActivityVersion
from app.modules.gamification.service import (
    advance_missions_and_achievements,
    award_xp_idempotent,
    get_active_gamification_rules,
    update_user_streak,
)
from app.modules.learning.grader import grade_activity
from app.modules.learning.models import Attempt

adaptive_blp = Blueprint(
    "adaptive",
    __name__,
    url_prefix="/api/v1",
    description="Adaptive Learning Engine: competency mastery and spaced repetition reviews",
)


class ReviewSubmitRequest(BaseModel):
    review_item_id: str
    submitted_answer: dict
    client_event_id: str | None = Field(default=None, max_length=128)
    response_time_ms: int = Field(default=0, ge=0, le=3_600_000)


@adaptive_blp.route("/mastery/me", methods=["GET"])
@require_auth
def my_mastery():
    ctx = get_current_access()
    return jsonify({"items": get_user_mastery(ctx.user_id)}), 200


@adaptive_blp.route("/reviews/due", methods=["GET"])
@require_auth
def my_due_reviews():
    ctx = get_current_access()
    items = get_due_review_items(ctx.user_id, limit=15)
    return jsonify({"count": len(items), "items": items}), 200


@adaptive_blp.route("/reviews/submit", methods=["POST"])
@require_auth
def submit_review_attempt():
    ctx = get_current_access()
    payload = ReviewSubmitRequest.model_validate(request.get_json(silent=True) or {})
    rid = parse_uuid(payload.review_item_id, "review_item_id")

    review = db.session.scalar(
        select(ReviewItem).where(ReviewItem.id == rid, ReviewItem.user_id == ctx.user_id)
    )
    if review is None:
        raise AppError("NOT_FOUND", "Item de revisão não encontrado.", 404)

    av = db.session.get(ActivityVersion, review.activity_version_id)
    if av is None:
        raise AppError("NOT_FOUND", "Versão da atividade não encontrada.", 404)

    event_id = (payload.client_event_id or "").strip() or f"rev-{uuid.uuid4()}"
    existing = db.session.scalar(
        select(Attempt).where(Attempt.user_id == ctx.user_id, Attempt.client_event_id == event_id)
    )
    if existing is not None:
        return jsonify(
            {
                "attempt_id": str(existing.id),
                "idempotent_replay": True,
                "is_correct": existing.is_correct,
                "score": existing.score,
                "feedback_message": existing.feedback_message,
                "xp_awarded": 0,
            }
        ), 200

    result = grade_activity(
        activity_type=av.activity_type,
        content_payload=av.content_payload,
        answer_key=av.answer_key,
        explanation=av.explanation,
        submitted_answer=payload.submitted_answer,
    )

    xp_awarded = 0
    if result.is_correct:
        # Reviews grant 50% of base XP (ADR-012)
        rules = get_active_gamification_rules()
        review_xp = max(5, int(rules["difficulty_xp"].get(av.difficulty, 15)) // 2)
        xp_awarded = award_xp_idempotent(
            user_id=ctx.user_id,
            amount=review_xp,
            source_type="review_correct",
            source_id=str(av.activity_id),
            idempotency_key=f"review:{event_id}",
            apply_cooldown=True,
        )

    attempt = Attempt(
        user_id=ctx.user_id,
        lesson_session_id=None,
        activity_id=av.activity_id,
        activity_version_id=av.id,
        client_event_id=event_id,
        submitted_answer=payload.submitted_answer,
        is_correct=result.is_correct,
        score=result.score,
        response_time_ms=payload.response_time_ms,
        feedback_message=result.feedback_message,
        xp_awarded=xp_awarded,
    )
    db.session.add(attempt)

    mastery = record_learning_evidence(
        user_id=ctx.user_id,
        activity_version=av,
        is_correct=result.is_correct,
        score=result.score,
    )
    update_user_streak(ctx.user)
    advance_missions_and_achievements(user=ctx.user, xp_delta=xp_awarded)
    db.session.commit()

    return jsonify(
        {
            "attempt_id": str(attempt.id),
            "idempotent_replay": False,
            "is_correct": result.is_correct,
            "score": result.score,
            "feedback_message": result.feedback_message,
            "correct_answer_summary": result.correct_answer_summary,
            "xp_awarded": xp_awarded,
            "mastery": mastery,
        }
    ), 200


@adaptive_blp.route("/recommendations/me", methods=["GET"])
@require_auth
def my_recommendations():
    ctx = get_current_access()
    due_reviews = get_due_review_items(ctx.user_id, limit=5)
    mastery = get_user_mastery(ctx.user_id)
    weak_competencies = [m for m in mastery if m["mastery_score"] < 0.7][:5]
    return jsonify(
        {
            "due_reviews_count": len(due_reviews),
            "due_reviews_preview": due_reviews,
            "weak_competencies": weak_competencies,
        }
    ), 200
