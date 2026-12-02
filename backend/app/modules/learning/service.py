from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import UserAccessContext
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.adaptive.service import record_learning_evidence
from app.modules.content.models import ActivityVersion, Lesson, LessonVersion
from app.modules.content.service import (
    assert_lesson_unlocked,
    resolve_lesson_subject,
    serialize_student_lesson,
)
from app.modules.gamification.service import (
    advance_missions_and_achievements,
    award_xp_idempotent,
    get_active_gamification_rules,
    get_gamification_profile,
    update_user_streak,
)
from app.modules.learning.grader import grade_activity
from app.modules.learning.models import Attempt, LessonSession, ProgressRecord


def start_or_resume_session(
    *,
    ctx: UserAccessContext,
    lesson_id: uuid.UUID,
    force_new: bool = False,
) -> dict[str, Any]:
    lesson = db.session.get(Lesson, lesson_id)
    if lesson is None or lesson.status != "published" or lesson.published_version_id is None:
        raise AppError("NOT_FOUND", "Lição publicada não encontrada.", 404)

    subject = resolve_lesson_subject(lesson)
    if not ctx.can_view_org(subject.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta lição.", 403)
    assert_lesson_unlocked(lesson, ctx)

    version = db.session.scalar(
        select(LessonVersion)
        .options(selectinload(LessonVersion.activity_versions))
        .where(LessonVersion.id == lesson.published_version_id)
    )
    if version is None:
        raise AppError("NOT_FOUND", "Versão publicada da lição não encontrada.", 404)

    session: LessonSession | None = None
    resumed = False
    if not force_new:
        session = db.session.scalar(
            select(LessonSession)
            .where(
                LessonSession.user_id == ctx.user_id,
                LessonSession.lesson_id == lesson.id,
                LessonSession.status == "in_progress",
            )
            .order_by(LessonSession.started_at.desc())
        )
        if session is not None:
            resumed = True
            # Load the pinned version of the resumed session so republishing never breaks it
            pinned_version = db.session.scalar(
                select(LessonVersion)
                .options(selectinload(LessonVersion.activity_versions))
                .where(LessonVersion.id == session.lesson_version_id)
            )
            if pinned_version is not None:
                version = pinned_version

    if session is None:
        session = LessonSession(
            user_id=ctx.user_id,
            lesson_id=lesson.id,
            lesson_version_id=version.id,
            status="in_progress",
            current_activity_index=0,
            correct_count=0,
            total_activities=len(version.activity_versions),
            score_pct=0.0,
        )
        db.session.add(session)
        db.session.flush()

        progress = db.session.scalar(
            select(ProgressRecord).where(
                ProgressRecord.user_id == ctx.user_id,
                ProgressRecord.lesson_id == lesson.id,
            )
        )
        if progress is None:
            db.session.add(
                ProgressRecord(
                    user_id=ctx.user_id,
                    lesson_id=lesson.id,
                    status="in_progress",
                    last_session_id=session.id,
                )
            )
        else:
            progress.last_session_id = session.id
            progress.last_activity_at = utcnow()
        db.session.commit()

    answered_attempts = db.session.scalars(
        select(Attempt)
        .where(Attempt.lesson_session_id == session.id)
        .order_by(Attempt.created_at.asc())
    ).all()

    return {
        "session": _serialize_session(session),
        "resumed": resumed,
        "answered_activity_version_ids": [str(a.activity_version_id) for a in answered_attempts],
        "lesson": serialize_student_lesson(lesson, version),
    }


def submit_activity_attempt(
    *,
    ctx: UserAccessContext,
    activity_version_id: uuid.UUID,
    submitted_answer: dict[str, Any],
    lesson_session_id: uuid.UUID | None = None,
    client_event_id: str | None = None,
    response_time_ms: int = 0,
    is_offline_sync: bool = False,
) -> dict[str, Any]:
    """Authoritatively grades an attempt against the immutable ActivityVersion."""
    av = db.session.get(ActivityVersion, activity_version_id)
    if av is None:
        raise AppError("NOT_FOUND", "Versão de atividade não encontrada.", 404)

    lv = db.session.get(LessonVersion, av.lesson_version_id)
    lesson = db.session.get(Lesson, lv.lesson_id) if lv else None
    if lesson is None:
        raise AppError("NOT_FOUND", "Lição da atividade não encontrada.", 404)

    subject = resolve_lesson_subject(lesson)
    if not ctx.can_view_org(subject.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta atividade.", 403)

    session: LessonSession | None = None
    if lesson_session_id is not None:
        session = db.session.scalar(
            select(LessonSession).where(
                LessonSession.id == lesson_session_id,
                LessonSession.user_id == ctx.user_id,
            )
        )
        if session is None:
            raise AppError("NOT_FOUND", "Sessão de lição não encontrada.", 404)

    event_id = (client_event_id or "").strip() or f"att-{uuid.uuid4()}"
    existing = db.session.scalar(
        select(Attempt).where(
            Attempt.user_id == ctx.user_id,
            Attempt.client_event_id == event_id,
        )
    )
    if existing is not None:
        return {
            "attempt_id": str(existing.id),
            "activity_version_id": str(existing.activity_version_id),
            "idempotent_replay": True,
            "is_correct": existing.is_correct,
            "score": existing.score,
            "feedback_message": existing.feedback_message,
            "correct_answer_summary": _safe_answer_summary(av),
            "xp_awarded": 0,
            "mastery": None,
        }

    grade = grade_activity(
        activity_type=av.activity_type,
        content_payload=av.content_payload,
        answer_key=av.answer_key,
        explanation=av.explanation,
        submitted_answer=submitted_answer,
    )

    xp_awarded = 0
    if grade.is_correct:
        rules = get_active_gamification_rules()
        base_xp = (
            av.xp_reward
            if av.xp_reward is not None
            else int(rules["difficulty_xp"].get(av.difficulty, 15))
        )
        xp_awarded = award_xp_idempotent(
            user_id=ctx.user_id,
            amount=base_xp,
            source_type="activity_correct",
            source_id=str(av.activity_id),
            idempotency_key=f"attempt:{event_id}",
            metadata={"activity_version_id": str(av.id), "difficulty": av.difficulty},
            apply_cooldown=True,
        )

    attempt = Attempt(
        user_id=ctx.user_id,
        lesson_session_id=session.id if session else None,
        activity_id=av.activity_id,
        activity_version_id=av.id,
        client_event_id=event_id,
        submitted_answer=submitted_answer,
        is_correct=grade.is_correct,
        score=grade.score,
        response_time_ms=max(0, response_time_ms),
        feedback_message=grade.feedback_message,
        xp_awarded=xp_awarded,
        is_offline_sync=is_offline_sync,
    )
    db.session.add(attempt)
    db.session.flush()

    if session is not None and session.status == "in_progress":
        session_attempts = db.session.scalars(
            select(Attempt).where(Attempt.lesson_session_id == session.id)
        ).all()
        unique_answered = {a.activity_version_id for a in session_attempts}
        unique_correct = {a.activity_version_id for a in session_attempts if a.is_correct}
        session.current_activity_index = len(unique_answered)
        session.correct_count = len(unique_correct)
        if session.total_activities > 0:
            session.score_pct = round((session.correct_count / session.total_activities) * 100.0, 1)

    mastery = record_learning_evidence(
        user_id=ctx.user_id,
        activity_version=av,
        is_correct=grade.is_correct,
        score=grade.score,
    )
    update_user_streak(ctx.user, enforce_min_xp=True)
    advance_missions_and_achievements(user=ctx.user, xp_delta=xp_awarded)
    db.session.commit()

    return {
        "attempt_id": str(attempt.id),
        "activity_version_id": str(av.id),
        "idempotent_replay": False,
        "is_correct": grade.is_correct,
        "score": grade.score,
        "feedback_message": grade.feedback_message,
        "correct_answer_summary": grade.correct_answer_summary,
        "xp_awarded": xp_awarded,
        "mastery": mastery,
        "session": _serialize_session(session) if session else None,
    }


def complete_lesson_session(
    *,
    ctx: UserAccessContext,
    session_id: uuid.UUID,
) -> dict[str, Any]:
    session = db.session.scalar(
        select(LessonSession).where(
            LessonSession.id == session_id,
            LessonSession.user_id == ctx.user_id,
        )
    )
    if session is None:
        raise AppError("NOT_FOUND", "Sessão de lição não encontrada.", 404)

    already_completed = session.status == "completed"
    now = utcnow()

    session_attempts = db.session.scalars(
        select(Attempt).where(Attempt.lesson_session_id == session.id)
    ).all()
    unique_correct = {a.activity_version_id for a in session_attempts if a.is_correct}
    total = max(1, session.total_activities)
    score_pct = round((len(unique_correct) / total) * 100.0, 1)

    bonus_xp = 0
    newly_unlocked: list[dict[str, Any]] = []

    if not already_completed:
        session.status = "completed"
        session.correct_count = len(unique_correct)
        session.score_pct = score_pct
        session.completed_at = now

        progress = db.session.scalar(
            select(ProgressRecord).where(
                ProgressRecord.user_id == ctx.user_id,
                ProgressRecord.lesson_id == session.lesson_id,
            )
        )
        if progress is None:
            progress = ProgressRecord(
                user_id=ctx.user_id,
                lesson_id=session.lesson_id,
                status="completed",
                best_score_pct=score_pct,
                completions_count=1,
                last_session_id=session.id,
                last_activity_at=now,
                completed_at=now,
            )
            db.session.add(progress)
        else:
            progress.status = "completed"
            progress.best_score_pct = max(progress.best_score_pct, score_pct)
            progress.completions_count += 1
            progress.last_session_id = session.id
            progress.last_activity_at = now
            progress.completed_at = progress.completed_at or now
        db.session.flush()

        lesson_row = db.session.get(Lesson, session.lesson_id)
        rules = get_active_gamification_rules()
        # Idempotent lesson completion bonus (anti-farming cooldown protects against spam replays)
        bonus_xp += award_xp_idempotent(
            user_id=ctx.user_id,
            amount=(
                lesson_row.xp_reward
                if lesson_row is not None and lesson_row.xp_reward is not None
                else int(rules["xp_lesson_complete"])
            ),
            source_type="lesson_complete",
            source_id=str(session.lesson_id),
            idempotency_key=f"lesson_complete:{session.id}",
            apply_cooldown=True,
        )
        if score_pct >= 80.0:
            bonus_xp += award_xp_idempotent(
                user_id=ctx.user_id,
                amount=int(rules["xp_accuracy_bonus"]),
                source_type="lesson_accuracy_bonus",
                source_id=str(session.lesson_id),
                idempotency_key=f"lesson_accuracy:{session.id}",
                apply_cooldown=True,
            )

        update_user_streak(ctx.user, event_utc=now, enforce_min_xp=True)
        completed_lessons_total = (
            db.session.scalar(
                select(func.count(ProgressRecord.id)).where(
                    ProgressRecord.user_id == ctx.user_id,
                    ProgressRecord.status == "completed",
                )
            )
            or 0
        )
        newly_unlocked = advance_missions_and_achievements(
            user=ctx.user,
            xp_delta=bonus_xp,
            lesson_completed=True,
            is_perfect_lesson=score_pct >= 100.0,
            total_completed_lessons=int(completed_lessons_total),
        )
        db.session.commit()

    gamification = get_gamification_profile(ctx.user)
    return {
        "session": _serialize_session(session),
        "already_completed": already_completed,
        "completion_bonus_xp": bonus_xp,
        "newly_unlocked_achievements": newly_unlocked,
        "gamification": gamification,
    }


def _serialize_session(session: LessonSession) -> dict[str, Any]:
    return {
        "id": str(session.id),
        "lesson_id": str(session.lesson_id),
        "lesson_version_id": str(session.lesson_version_id),
        "status": session.status,
        "current_activity_index": session.current_activity_index,
        "correct_count": session.correct_count,
        "total_activities": session.total_activities,
        "score_pct": session.score_pct,
        "started_at": isoformat_utc(session.started_at),
        "completed_at": isoformat_utc(session.completed_at),
    }


def _safe_answer_summary(av: ActivityVersion) -> dict[str, Any]:
    if av.activity_type == "multiple_choice":
        return {"correct_option_ids": av.answer_key.get("correct_option_ids", [])}
    if av.activity_type == "true_false":
        return {"correct": av.answer_key.get("correct")}
    if av.activity_type == "matching":
        return {"pairs": av.answer_key.get("pairs", {})}
    if av.activity_type == "ordering":
        return {"correct_order": av.answer_key.get("correct_order", [])}
    if av.activity_type == "flashcard":
        return {"back": av.answer_key.get("back", "")}
    if av.activity_type == "fill_blank":
        return {
            "accepted_answers": {
                k: v[0] for k, v in av.answer_key.get("accepted_answers", {}).items() if v
            }
        }
    return {}
