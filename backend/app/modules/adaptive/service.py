from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import select

from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.adaptive.models import MasteryRecord, ReviewItem
from app.modules.content.models import ActivityVersion, Competency
from app.modules.content.service import sanitize_activity_for_student

DIFFICULTY_WEIGHT: dict[str, float] = {
    "easy": 0.25,
    "medium": 0.35,
    "hard": 0.45,
}
REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30]


def _classify_stage(score: float, evidence_count: int) -> str:
    if evidence_count >= 3 and score >= 0.85:
        return "mastered"
    if evidence_count >= 2 and score >= 0.65:
        return "proficient"
    if score >= 0.35:
        return "developing"
    return "novice"


def record_learning_evidence(
    *,
    user_id: uuid.UUID,
    activity_version: ActivityVersion,
    is_correct: bool,
    score: float,
) -> dict[str, Any] | None:
    """Updates academic MasteryRecord (separate from XP!) and schedules Spaced Repetition."""
    now = utcnow()
    mastery_out: dict[str, Any] | None = None

    if activity_version.competency_id is not None:
        comp = db.session.get(Competency, activity_version.competency_id)
        rec = db.session.scalar(
            select(MasteryRecord).where(
                MasteryRecord.user_id == user_id,
                MasteryRecord.competency_id == activity_version.competency_id,
            )
        )
        if rec is None:
            rec = MasteryRecord(
                user_id=user_id,
                competency_id=activity_version.competency_id,
                subject_id=comp.subject_id if comp else None,
                mastery_score=0.0,
                evidence_count=0,
                correct_count=0,
                consecutive_correct=0,
                stage="novice",
                last_practiced_at=now,
            )
            db.session.add(rec)
            db.session.flush()

        alpha = DIFFICULTY_WEIGHT.get(activity_version.difficulty, 0.35)
        # Exponential moving update: a single correct answer never jumps directly to 1.0!
        rec.mastery_score = round((1.0 - alpha) * rec.mastery_score + alpha * score, 4)
        rec.evidence_count += 1
        if is_correct:
            rec.correct_count += 1
            rec.consecutive_correct += 1
        else:
            rec.consecutive_correct = 0
        rec.stage = _classify_stage(rec.mastery_score, rec.evidence_count)
        rec.last_practiced_at = now
        mastery_out = {
            "competency_id": str(rec.competency_id),
            "competency_name": comp.name if comp else None,
            "mastery_score": rec.mastery_score,
            "evidence_count": rec.evidence_count,
            "stage": rec.stage,
        }

    # Schedule or update Spaced Repetition item
    review = db.session.scalar(
        select(ReviewItem).where(
            ReviewItem.user_id == user_id,
            ReviewItem.activity_id == activity_version.activity_id,
        )
    )
    if review is None:
        review = ReviewItem(
            user_id=user_id,
            activity_id=activity_version.activity_id,
            activity_version_id=activity_version.id,
            competency_id=activity_version.competency_id,
            interval_days=1,
            ease_factor=2.5,
            repetitions=0,
            lapses=0,
            next_review_at=now,
        )
        db.session.add(review)

    review.activity_version_id = activity_version.id
    review.last_reviewed_at = now

    if is_correct:
        step = min(review.repetitions, len(REVIEW_INTERVALS_DAYS) - 1)
        review.interval_days = REVIEW_INTERVALS_DAYS[step]
        review.repetitions += 1
        review.ease_factor = min(3.0, round(review.ease_factor + 0.05, 2))
        review.next_review_at = now + timedelta(days=review.interval_days)
    else:
        # Wrong answer makes item due immediately for targeted review!
        review.repetitions = 0
        review.lapses += 1
        review.interval_days = 1
        review.ease_factor = max(1.3, round(review.ease_factor - 0.2, 2))
        review.next_review_at = now

    db.session.flush()
    return mastery_out


def get_user_mastery(user_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = db.session.execute(
        select(MasteryRecord, Competency)
        .join(Competency, Competency.id == MasteryRecord.competency_id)
        .where(MasteryRecord.user_id == user_id)
        .order_by(MasteryRecord.mastery_score.asc())
    ).all()
    return [
        {
            "competency_id": str(c.id),
            "subject_id": str(m.subject_id) if m.subject_id else None,
            "code": c.code,
            "name": c.name,
            "bloom_level": c.bloom_level,
            "mastery_score": m.mastery_score,
            "evidence_count": m.evidence_count,
            "correct_count": m.correct_count,
            "consecutive_correct": m.consecutive_correct,
            "stage": m.stage,
            "last_practiced_at": isoformat_utc(m.last_practiced_at),
        }
        for m, c in rows
    ]


def get_due_review_items(user_id: uuid.UUID, limit: int = 10) -> list[dict[str, Any]]:
    now = utcnow()
    rows = db.session.execute(
        select(ReviewItem, ActivityVersion)
        .join(ActivityVersion, ActivityVersion.id == ReviewItem.activity_version_id)
        .where(ReviewItem.user_id == user_id, ReviewItem.next_review_at <= now)
        .order_by(ReviewItem.lapses.desc(), ReviewItem.next_review_at.asc())
        .limit(limit)
    ).all()
    return [
        {
            "review_item_id": str(r.id),
            "lapses": r.lapses,
            "repetitions": r.repetitions,
            "interval_days": r.interval_days,
            "next_review_at": isoformat_utc(r.next_review_at),
            "activity": sanitize_activity_for_student(
                activity_id=str(av.activity_id),
                activity_version_id=str(av.id),
                activity_type=av.activity_type,
                difficulty=av.difficulty,
                bloom_level=av.bloom_level,
                prompt=av.prompt,
                instruction=av.instruction,
                content_payload=av.content_payload,
                competency_id=str(av.competency_id) if av.competency_id else None,
                position=av.position,
            ),
        }
        for r, av in rows
    ]
