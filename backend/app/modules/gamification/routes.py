from __future__ import annotations

from flask import jsonify
from flask_smorest import Blueprint
from sqlalchemy import func, select

from app.core.security import get_current_access, require_auth
from app.core.time import isoformat_utc
from app.extensions import db
from app.modules.gamification.models import (
    Achievement,
    StreakRecord,
    UserAchievement,
    XPTransaction,
)
from app.modules.gamification.service import ensure_gamification_catalog, get_gamification_profile
from app.modules.learning.models import LessonSession, ProgressRecord

gamification_blp = Blueprint(
    "gamification",
    __name__,
    url_prefix="/api/v1",
    description="Gamification Engine: XP ledger, levels, streaks, missions and achievements",
)


@gamification_blp.route("/gamification/me", methods=["GET"])
@require_auth
def my_gamification():
    ctx = get_current_access()
    profile = get_gamification_profile(ctx.user)
    db.session.commit()
    return jsonify(profile), 200


@gamification_blp.route("/achievements", methods=["GET"])
@require_auth
def list_achievements():
    ensure_gamification_catalog()
    db.session.commit()
    rows = db.session.scalars(
        select(Achievement)
        .where(Achievement.is_active.is_(True))
        .order_by(Achievement.display_order.asc(), Achievement.criteria_threshold.asc())
    ).all()
    return jsonify(
        {
            "items": [
                {
                    "id": str(a.id),
                    "slug": a.slug,
                    "title": a.title,
                    "description": a.description,
                    "icon": a.icon,
                    "criteria_type": a.criteria_type,
                    "criteria_threshold": a.criteria_threshold,
                    "xp_reward": a.xp_reward,
                }
                for a in rows
            ]
        }
    ), 200


@gamification_blp.route("/users/me/achievements", methods=["GET"])
@require_auth
def my_achievements():
    ctx = get_current_access()
    ensure_gamification_catalog()
    db.session.commit()

    all_ach = db.session.scalars(
        select(Achievement).order_by(
            Achievement.display_order.asc(), Achievement.criteria_threshold.asc()
        )
    ).all()
    unlocked = {
        ua.achievement_id: ua.unlocked_at
        for ua in db.session.scalars(
            select(UserAchievement).where(UserAchievement.user_id == ctx.user_id)
        ).all()
    }
    # Keep already-unlocked achievements even if later deactivated; hide inactive locked ones
    visible_ach = [a for a in all_ach if a.is_active or a.id in unlocked]

    # Read-only metrics for displaying achievement progress without altering XP or unlock rules
    lessons_completed = int(
        db.session.scalar(
            select(func.count(ProgressRecord.id)).where(
                ProgressRecord.user_id == ctx.user_id,
                ProgressRecord.status == "completed",
            )
        )
        or 0
    )
    perfect_lessons = int(
        db.session.scalar(
            select(func.count(LessonSession.id)).where(
                LessonSession.user_id == ctx.user_id,
                LessonSession.status == "completed",
                LessonSession.score_pct >= 100.0,
            )
        )
        or 0
    )
    total_xp = int(
        db.session.scalar(
            select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                XPTransaction.user_id == ctx.user_id
            )
        )
        or 0
    )
    streak_row = db.session.scalar(
        select(StreakRecord).where(StreakRecord.user_id == ctx.user_id)
    )
    best_streak = max(
        int(streak_row.current_streak) if streak_row else 0,
        int(streak_row.longest_streak) if streak_row else 0,
    )

    progress_by_type = {
        "lessons_completed": lessons_completed,
        "perfect_lessons": perfect_lessons,
        "total_xp": total_xp,
        "streak_days": best_streak,
    }
    criteria_labels = {
        "lessons_completed": lambda n: f"Concluir {n} {'lição' if n == 1 else 'lições'}",
        "perfect_lessons": lambda n: (
            f"Concluir {n} {'lição' if n == 1 else 'lições'} com 100% de acerto"
        ),
        "total_xp": lambda n: f"Acumular {n} XP",
        "streak_days": lambda n: (
            f"Manter {n} {'dia seguido' if n == 1 else 'dias seguidos'} de estudo"
        ),
    }

    items = []
    for a in visible_ach:
        is_unlocked = a.id in unlocked
        raw_progress = progress_by_type.get(a.criteria_type, 0)
        current_progress = (
            a.criteria_threshold if is_unlocked else min(raw_progress, a.criteria_threshold)
        )
        label_fn = criteria_labels.get(a.criteria_type)
        condition_label = (
            label_fn(a.criteria_threshold)
            if label_fn
            else f"Alcançar {a.criteria_threshold}"
        )
        items.append(
            {
                "id": str(a.id),
                "slug": a.slug,
                "title": a.title,
                "description": a.description,
                "icon": a.icon,
                "xp_reward": a.xp_reward,
                "criteria_type": a.criteria_type,
                "criteria_threshold": a.criteria_threshold,
                "condition_label": condition_label,
                "current_progress": current_progress,
                "unlocked": is_unlocked,
                "unlocked_at": isoformat_utc(unlocked.get(a.id)),
            }
        )

    return jsonify({"items": items}), 200
