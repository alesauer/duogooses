from __future__ import annotations

from flask import jsonify
from flask_smorest import Blueprint
from sqlalchemy import select

from app.core.security import get_current_access, require_auth
from app.core.time import isoformat_utc
from app.extensions import db
from app.modules.gamification.models import Achievement, UserAchievement
from app.modules.gamification.service import ensure_gamification_catalog, get_gamification_profile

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
        select(Achievement).order_by(Achievement.criteria_threshold.asc())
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
        select(Achievement).order_by(Achievement.criteria_threshold.asc())
    ).all()
    unlocked = {
        ua.achievement_id: ua.unlocked_at
        for ua in db.session.scalars(
            select(UserAchievement).where(UserAchievement.user_id == ctx.user_id)
        ).all()
    }
    return jsonify(
        {
            "items": [
                {
                    "id": str(a.id),
                    "slug": a.slug,
                    "title": a.title,
                    "description": a.description,
                    "icon": a.icon,
                    "xp_reward": a.xp_reward,
                    "unlocked": a.id in unlocked,
                    "unlocked_at": isoformat_utc(unlocked.get(a.id)),
                }
                for a in all_ach
            ]
        }
    ), 200
