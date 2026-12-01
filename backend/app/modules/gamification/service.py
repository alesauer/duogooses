from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core.time import isoformat_utc, safe_zoneinfo, utcnow
from app.extensions import db
from app.modules.auth.models import User
from app.modules.gamification.models import (
    Achievement,
    GamificationSetting,
    LevelDefinition,
    Mission,
    MissionProgress,
    StreakRecord,
    UserAchievement,
    XPTransaction,
)

DIFFICULTY_BASE_XP: dict[str, int] = {
    "easy": 10,
    "medium": 15,
    "hard": 20,
}
LESSON_COMPLETE_XP = 25
LESSON_ACCURACY_BONUS_XP = 10
ANTI_FARMING_COOLDOWN_HOURS = 12


def get_or_create_gamification_settings() -> GamificationSetting:
    setting = db.session.scalar(
        select(GamificationSetting).where(GamificationSetting.scope == "platform")
    )
    if setting is None:
        setting = GamificationSetting(scope="platform")
        db.session.add(setting)
        db.session.flush()
    return setting


def get_active_gamification_rules() -> dict[str, Any]:
    """Reads admin-configured XP and streak rules with safe fallback defaults."""
    setting = db.session.scalar(
        select(GamificationSetting).where(GamificationSetting.scope == "platform")
    )
    if setting is None:
        return {
            "version": 1,
            "difficulty_xp": dict(DIFFICULTY_BASE_XP),
            "xp_lesson_complete": LESSON_COMPLETE_XP,
            "xp_accuracy_bonus": LESSON_ACCURACY_BONUS_XP,
            "xp_streak_bonus": 15,
            "xp_daily_cap": 500,
            "anti_farming_cooldown_hours": ANTI_FARMING_COOLDOWN_HOURS,
            "default_timezone": "America/Sao_Paulo",
            "streak_min_xp_per_day": 10,
            "streak_default_freezes": 1,
        }
    return {
        "version": setting.version,
        "difficulty_xp": {
            "easy": setting.xp_easy,
            "medium": setting.xp_medium,
            "hard": setting.xp_hard,
        },
        "xp_lesson_complete": setting.xp_lesson_complete,
        "xp_accuracy_bonus": setting.xp_accuracy_bonus,
        "xp_streak_bonus": setting.xp_streak_bonus,
        "xp_daily_cap": setting.xp_daily_cap,
        "anti_farming_cooldown_hours": setting.anti_farming_cooldown_hours,
        "default_timezone": setting.default_timezone,
        "streak_min_xp_per_day": setting.streak_min_xp_per_day,
        "streak_default_freezes": setting.streak_default_freezes,
    }


def ensure_gamification_catalog() -> None:
    if db.session.scalar(select(func.count(LevelDefinition.level))) == 0:
        levels = [
            (1, "Calouro Explorador", 0, "sprout"),
            (2, "Estudante Curioso", 100, "book-open"),
            (3, "Pesquisador Iniciante", 250, "compass"),
            (4, "Monitor Dedicado", 450, "sparkles"),
            (5, "Acadêmico Consistente", 700, "flame"),
            (6, "Analista de Conceitos", 1000, "brain"),
            (7, "Estrategista de Estudos", 1400, "target"),
            (8, "Especialista em Trilha", 1900, "medal"),
            (9, "Mestre de Fundamentos", 2500, "award"),
            (10, "Referência Acadêmica", 3200, "crown"),
        ]
        for lvl, name, min_xp, icon in levels:
            db.session.add(LevelDefinition(level=lvl, name=name, min_xp=min_xp, badge_icon=icon))

    if db.session.scalar(select(func.count(Achievement.id))) == 0:
        achievements = [
            (
                "first_lesson",
                "Primeira Lição!",
                "Concluiu sua primeira lição na plataforma.",
                "rocket",
                "lessons_completed",
                1,
                20,
            ),
            (
                "five_lessons",
                "Ritmo de Graduação",
                "Concluiu 5 lições completas.",
                "book-check",
                "lessons_completed",
                5,
                40,
            ),
            (
                "streak_3",
                "Constância 3 Dias",
                "Manteve 3 dias seguidos de estudo.",
                "flame",
                "streak_days",
                3,
                30,
            ),
            (
                "streak_7",
                "Semana Imparável",
                "Manteve 7 dias seguidos de estudo.",
                "zap",
                "streak_days",
                7,
                75,
            ),
            ("xp_100", "Centena de XP", "Alcançou 100 XP acumulados.", "star", "total_xp", 100, 15),
            ("xp_500", "Meio Milhar", "Alcançou 500 XP acumulados.", "trophy", "total_xp", 500, 50),
            (
                "perfect_lesson",
                "Precisão Máxima",
                "Concluiu uma lição com 100% de acerto.",
                "sparkles",
                "perfect_lessons",
                1,
                30,
            ),
        ]
        for slug, title, desc, icon, ctype, thresh, xp in achievements:
            db.session.add(
                Achievement(
                    slug=slug,
                    title=title,
                    description=desc,
                    icon=icon,
                    criteria_type=ctype,
                    criteria_threshold=thresh,
                    xp_reward=xp,
                )
            )

    if db.session.scalar(select(func.count(Mission.id))) == 0:
        missions = [
            ("daily_xp_50", "Ganhe 50 XP hoje", "daily", "xp_earned", 50, 15),
            ("daily_lesson_1", "Conclua 1 lição hoje", "daily", "lessons_completed", 1, 20),
            (
                "weekly_lessons_5",
                "Conclua 5 lições na semana",
                "weekly",
                "lessons_completed",
                5,
                60,
            ),
        ]
        for slug, title, period, metric, target, xp in missions:
            db.session.add(
                Mission(
                    slug=slug,
                    title=title,
                    period=period,
                    metric=metric,
                    target_value=target,
                    xp_reward=xp,
                )
            )
    db.session.flush()


def award_xp_idempotent(
    *,
    user_id: uuid.UUID,
    amount: int,
    source_type: str,
    source_id: str | None,
    idempotency_key: str,
    metadata: dict[str, Any] | None = None,
    apply_cooldown: bool = False,
) -> int:
    """Appends an immutable XP transaction idempotently. Never duplicates on replay."""
    if amount <= 0:
        return 0

    existing = db.session.scalar(
        select(XPTransaction).where(
            XPTransaction.user_id == user_id,
            XPTransaction.idempotency_key == idempotency_key,
        )
    )
    if existing is not None:
        return 0

    # Anti-farming repetition rule (RF-056): block rapid XP farming on the same source
    if apply_cooldown and source_id:
        rules = get_active_gamification_rules()
        cooldown_hours = max(0, int(rules["anti_farming_cooldown_hours"]))
        if cooldown_hours > 0:
            cutoff = utcnow() - timedelta(hours=cooldown_hours)
            recent = db.session.scalar(
                select(XPTransaction.id).where(
                    XPTransaction.user_id == user_id,
                    XPTransaction.source_type == source_type,
                    XPTransaction.source_id == source_id,
                    XPTransaction.created_at >= cutoff,
                )
            )
            if recent is not None:
                return 0

    tx = XPTransaction(
        user_id=user_id,
        amount=amount,
        source_type=source_type,
        source_id=source_id,
        idempotency_key=idempotency_key,
        metadata_json=metadata or {},
    )
    try:
        with db.session.begin_nested():
            db.session.add(tx)
            db.session.flush()
    except IntegrityError:
        return 0
    return amount


def update_user_streak(user: User, event_utc: datetime | None = None) -> StreakRecord:
    """Timezone-aware daily streak update (RF-052 / Critical Case #9)."""
    now_utc = event_utc or utcnow()
    tz = safe_zoneinfo(user.timezone)
    local_today = now_utc.astimezone(tz).date()

    record = db.session.get(StreakRecord, user.id)
    if record is None:
        record = StreakRecord(
            user_id=user.id,
            current_streak=1,
            longest_streak=1,
            last_active_local_date=local_today,
            freeze_tokens=1,
        )
        db.session.add(record)
        db.session.flush()
        return record

    if record.last_active_local_date == local_today:
        return record

    if record.last_active_local_date is None:
        record.current_streak = 1
    else:
        delta_days = (local_today - record.last_active_local_date).days
        if delta_days == 1:
            record.current_streak += 1
        elif delta_days == 2 and record.freeze_tokens > 0:
            # Consume 1 streak freeze gracefully without punishing the learner
            record.freeze_tokens -= 1
            record.current_streak += 1
        elif delta_days > 1:
            record.current_streak = 1

    record.longest_streak = max(record.longest_streak, record.current_streak)
    record.last_active_local_date = local_today
    db.session.flush()
    return record


def advance_missions_and_achievements(
    *,
    user: User,
    xp_delta: int = 0,
    lesson_completed: bool = False,
    is_perfect_lesson: bool = False,
    total_completed_lessons: int = 0,
) -> list[dict[str, Any]]:
    """Updates daily/weekly missions and unlocks achievements idempotently."""
    ensure_gamification_catalog()
    tz = safe_zoneinfo(user.timezone)
    local_now = utcnow().astimezone(tz)
    daily_key = local_now.strftime("%Y-%m-%d")
    iso_year, iso_week, _ = local_now.isocalendar()
    weekly_key = f"{iso_year}-W{iso_week:02d}"

    missions = db.session.scalars(select(Mission)).all()
    for m in missions:
        period_key = daily_key if m.period == "daily" else weekly_key
        inc = 0
        if m.metric == "xp_earned" and xp_delta > 0:
            inc = xp_delta
        elif m.metric == "lessons_completed" and lesson_completed:
            inc = 1
        if inc <= 0:
            continue

        mp = db.session.scalar(
            select(MissionProgress).where(
                MissionProgress.user_id == user.id,
                MissionProgress.mission_id == m.id,
                MissionProgress.period_key == period_key,
            )
        )
        if mp is None:
            mp = MissionProgress(
                user_id=user.id,
                mission_id=m.id,
                period_key=period_key,
                current_value=0,
            )
            db.session.add(mp)
            db.session.flush()

        mp.current_value += inc
        if mp.completed_at is None and mp.current_value >= m.target_value:
            mp.completed_at = utcnow()
            award_xp_idempotent(
                user_id=user.id,
                amount=m.xp_reward,
                source_type="mission_bonus",
                source_id=str(m.id),
                idempotency_key=f"mission:{m.slug}:{period_key}",
            )

    # Evaluate achievements
    total_xp = (
        db.session.scalar(
            select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                XPTransaction.user_id == user.id
            )
        )
        or 0
    )
    streak = db.session.get(StreakRecord, user.id)
    streak_days = streak.current_streak if streak else 0

    existing_ids = set(
        db.session.scalars(
            select(UserAchievement.achievement_id).where(UserAchievement.user_id == user.id)
        ).all()
    )
    all_achievements = db.session.scalars(select(Achievement)).all()
    newly_unlocked: list[dict[str, Any]] = []

    for ach in all_achievements:
        if ach.id in existing_ids:
            continue
        unlocked = False
        if (
            (
                ach.criteria_type == "lessons_completed"
                and total_completed_lessons >= ach.criteria_threshold
            )
            or ach.criteria_type == "streak_days"
            and streak_days >= ach.criteria_threshold
            or ach.criteria_type == "total_xp"
            and total_xp >= ach.criteria_threshold
            or ach.criteria_type == "perfect_lessons"
            and is_perfect_lesson
        ):
            unlocked = True

        if unlocked:
            db.session.add(UserAchievement(user_id=user.id, achievement_id=ach.id))
            award_xp_idempotent(
                user_id=user.id,
                amount=ach.xp_reward,
                source_type="achievement_bonus",
                source_id=str(ach.id),
                idempotency_key=f"achievement:{ach.slug}",
            )
            newly_unlocked.append(
                {
                    "slug": ach.slug,
                    "title": ach.title,
                    "description": ach.description,
                    "icon": ach.icon,
                    "xp_reward": ach.xp_reward,
                }
            )

    db.session.flush()
    return newly_unlocked


def get_gamification_profile(user: User) -> dict[str, Any]:
    ensure_gamification_catalog()
    total_xp = (
        db.session.scalar(
            select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                XPTransaction.user_id == user.id
            )
        )
        or 0
    )

    levels = db.session.scalars(
        select(LevelDefinition).order_by(LevelDefinition.min_xp.asc())
    ).all()
    current_lvl = levels[0]
    next_lvl = None
    for idx, lvl in enumerate(levels):
        if total_xp >= lvl.min_xp:
            current_lvl = lvl
            next_lvl = levels[idx + 1] if idx + 1 < len(levels) else None

    # Compute XP earned today in the user's explicit IANA timezone
    tz = safe_zoneinfo(user.timezone)
    local_now = utcnow().astimezone(tz)
    local_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    utc_start = local_start.astimezone(safe_zoneinfo("UTC"))
    today_xp = (
        db.session.scalar(
            select(func.coalesce(func.sum(XPTransaction.amount), 0)).where(
                XPTransaction.user_id == user.id,
                XPTransaction.created_at >= utc_start,
            )
        )
        or 0
    )

    streak = db.session.get(StreakRecord, user.id)
    local_today = local_now.date()
    active_today = bool(streak and streak.last_active_local_date == local_today)

    # Missions for current daily/weekly period
    daily_key = local_now.strftime("%Y-%m-%d")
    iso_year, iso_week, _ = local_now.isocalendar()
    weekly_key = f"{iso_year}-W{iso_week:02d}"

    missions = db.session.scalars(select(Mission)).all()
    progress_rows = db.session.scalars(
        select(MissionProgress).where(
            MissionProgress.user_id == user.id,
            MissionProgress.period_key.in_([daily_key, weekly_key]),
        )
    ).all()
    prog_map = {(p.mission_id, p.period_key): p for p in progress_rows}

    missions_out = []
    for m in missions:
        pkey = daily_key if m.period == "daily" else weekly_key
        mp = prog_map.get((m.id, pkey))
        missions_out.append(
            {
                "id": str(m.id),
                "slug": m.slug,
                "title": m.title,
                "period": m.period,
                "target_value": m.target_value,
                "current_value": min(mp.current_value, m.target_value) if mp else 0,
                "completed": bool(mp and mp.completed_at is not None),
                "xp_reward": m.xp_reward,
            }
        )

    recent_tx = db.session.scalars(
        select(XPTransaction)
        .where(XPTransaction.user_id == user.id)
        .order_by(XPTransaction.created_at.desc())
        .limit(10)
    ).all()

    return {
        "total_xp": int(total_xp),
        "level": {
            "current": current_lvl.level,
            "name": current_lvl.name,
            "badge_icon": current_lvl.badge_icon,
            "min_xp": current_lvl.min_xp,
            "next_level_xp": next_lvl.min_xp if next_lvl else None,
            "xp_to_next": max(0, next_lvl.min_xp - int(total_xp)) if next_lvl else 0,
        },
        "daily_goal": {
            "target_xp": user.daily_goal_xp,
            "earned_today_xp": int(today_xp),
            "completed": int(today_xp) >= user.daily_goal_xp,
            "timezone": user.timezone,
        },
        "streak": {
            "current": streak.current_streak if streak else 0,
            "longest": streak.longest_streak if streak else 0,
            "active_today": active_today,
            "freeze_tokens": streak.freeze_tokens if streak else 1,
            "last_active_date": (
                streak.last_active_local_date.isoformat()
                if streak and streak.last_active_local_date
                else None
            ),
        },
        "missions": missions_out,
        "recent_xp": [
            {
                "id": str(t.id),
                "amount": t.amount,
                "source_type": t.source_type,
                "created_at": isoformat_utc(t.created_at),
            }
            for t in recent_tx
        ],
    }
