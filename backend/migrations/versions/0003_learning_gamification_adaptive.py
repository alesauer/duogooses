"""learning sessions, attempts, gamification ledger, mastery and spaced repetition

Revision ID: 0003_learning_engines
Revises: 0002_content_builder
Create Date: 2026-11-28 20:40:00
"""

from __future__ import annotations

import uuid

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003_learning_engines"
down_revision = "0002_content_builder"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "lesson_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lesson_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lesson_version_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lesson_versions.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("status", sa.String(30), nullable=False, server_default="in_progress"),
        sa.Column("current_activity_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("correct_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_activities", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("score_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column(
            "started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index(
        "ix_lesson_sessions_user_lesson_status",
        "lesson_sessions",
        ["user_id", "lesson_id", "status"],
    )

    op.create_table(
        "attempts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lesson_session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lesson_sessions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "activity_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("activities.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "activity_version_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("activity_versions.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("client_event_id", sa.String(128), nullable=False),
        sa.Column(
            "submitted_answer",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("response_time_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("feedback_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("xp_awarded", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_offline_sync", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", "client_event_id", name="uq_attempts_user_client_event"),
    )
    op.create_index("ix_attempts_user_created", "attempts", ["user_id", "created_at"])
    op.create_index("ix_attempts_session", "attempts", ["lesson_session_id"])

    op.create_table(
        "progress_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lesson_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.String(30), nullable=False, server_default="in_progress"),
        sa.Column("best_score_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("completions_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "last_session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lesson_sessions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "last_activity_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", "lesson_id", name="uq_progress_user_lesson"),
    )

    op.create_table(
        "xp_transactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("source_type", sa.String(50), nullable=False),
        sa.Column("source_id", sa.String(128), nullable=True),
        sa.Column("idempotency_key", sa.String(180), nullable=False),
        sa.Column(
            "metadata_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", "idempotency_key", name="uq_xp_tx_user_idempotency"),
    )
    op.create_index("ix_xp_tx_user_created", "xp_transactions", ["user_id", "created_at"])

    op.create_table(
        "level_definitions",
        sa.Column("level", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("min_xp", sa.Integer(), nullable=False),
        sa.Column("badge_icon", sa.String(60), nullable=False, server_default="award"),
    )

    op.create_table(
        "streak_records",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("current_streak", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("longest_streak", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_active_local_date", sa.Date(), nullable=True),
        sa.Column("freeze_tokens", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )

    op.create_table(
        "achievements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("icon", sa.String(60), nullable=False, server_default="trophy"),
        sa.Column("criteria_type", sa.String(60), nullable=False),
        sa.Column("criteria_threshold", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("xp_reward", sa.Integer(), nullable=False, server_default="20"),
    )

    op.create_table(
        "user_achievements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "achievement_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("achievements.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "unlocked_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", "achievement_id", name="uq_user_achievements_pair"),
    )

    op.create_table(
        "missions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("period", sa.String(20), nullable=False, server_default="daily"),
        sa.Column("metric", sa.String(40), nullable=False),
        sa.Column("target_value", sa.Integer(), nullable=False),
        sa.Column("xp_reward", sa.Integer(), nullable=False, server_default="20"),
    )

    op.create_table(
        "mission_progress",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "mission_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("missions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("period_key", sa.String(24), nullable=False),
        sa.Column("current_value", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", "mission_id", "period_key", name="uq_mission_prog_period"),
    )

    op.create_table(
        "mastery_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "competency_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("competencies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "subject_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("subjects.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("mastery_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("evidence_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("correct_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("consecutive_correct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stage", sa.String(30), nullable=False, server_default="novice"),
        sa.Column(
            "last_practiced_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", "competency_id", name="uq_mastery_user_competency"),
    )
    op.create_index("ix_mastery_user_subject", "mastery_records", ["user_id", "subject_id"])

    op.create_table(
        "review_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "activity_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("activities.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "activity_version_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("activity_versions.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "competency_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("competencies.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("interval_days", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("ease_factor", sa.Float(), nullable=False, server_default="2.5"),
        sa.Column("repetitions", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("lapses", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "next_review_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("last_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", "activity_id", name="uq_review_items_user_activity"),
    )
    op.create_index("ix_review_items_user_due", "review_items", ["user_id", "next_review_at"])

    # Seed base level definitions & platform achievements (mechanics metadata, NOT academic content)
    lvl_tbl = sa.table(
        "level_definitions",
        sa.column("level", sa.Integer),
        sa.column("name", sa.String),
        sa.column("min_xp", sa.Integer),
        sa.column("badge_icon", sa.String),
    )
    op.bulk_insert(
        lvl_tbl,
        [
            {"level": 1, "name": "Calouro Explorador", "min_xp": 0, "badge_icon": "sprout"},
            {"level": 2, "name": "Estudante Curioso", "min_xp": 100, "badge_icon": "book-open"},
            {"level": 3, "name": "Pesquisador Iniciante", "min_xp": 250, "badge_icon": "compass"},
            {"level": 4, "name": "Monitor Dedicado", "min_xp": 450, "badge_icon": "sparkles"},
            {"level": 5, "name": "Acadêmico Consistente", "min_xp": 700, "badge_icon": "flame"},
            {"level": 6, "name": "Analista de Conceitos", "min_xp": 1000, "badge_icon": "brain"},
            {"level": 7, "name": "Estrategista de Estudos", "min_xp": 1400, "badge_icon": "target"},
            {"level": 8, "name": "Especialista em Trilha", "min_xp": 1900, "badge_icon": "medal"},
            {"level": 9, "name": "Mestre de Fundamentos", "min_xp": 2500, "badge_icon": "award"},
            {"level": 10, "name": "Referência Acadêmica", "min_xp": 3200, "badge_icon": "crown"},
        ],
    )

    ach_tbl = sa.table(
        "achievements",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("slug", sa.String),
        sa.column("title", sa.String),
        sa.column("description", sa.Text),
        sa.column("icon", sa.String),
        sa.column("criteria_type", sa.String),
        sa.column("criteria_threshold", sa.Integer),
        sa.column("xp_reward", sa.Integer),
    )
    op.bulk_insert(
        ach_tbl,
        [
            {
                "id": uuid.uuid4(),
                "slug": "first_lesson",
                "title": "Primeira Lição!",
                "description": "Concluiu sua primeira lição na plataforma.",
                "icon": "rocket",
                "criteria_type": "lessons_completed",
                "criteria_threshold": 1,
                "xp_reward": 20,
            },
            {
                "id": uuid.uuid4(),
                "slug": "five_lessons",
                "title": "Ritmo de Graduação",
                "description": "Concluiu 5 lições completas.",
                "icon": "book-check",
                "criteria_type": "lessons_completed",
                "criteria_threshold": 5,
                "xp_reward": 40,
            },
            {
                "id": uuid.uuid4(),
                "slug": "streak_3",
                "title": "Constância 3 Dias",
                "description": "Manteve 3 dias seguidos de estudo.",
                "icon": "flame",
                "criteria_type": "streak_days",
                "criteria_threshold": 3,
                "xp_reward": 30,
            },
            {
                "id": uuid.uuid4(),
                "slug": "streak_7",
                "title": "Semana Imparável",
                "description": "Manteve 7 dias seguidos de estudo.",
                "icon": "zap",
                "criteria_type": "streak_days",
                "criteria_threshold": 7,
                "xp_reward": 75,
            },
            {
                "id": uuid.uuid4(),
                "slug": "xp_100",
                "title": "Centena de XP",
                "description": "Alcançou 100 XP acumulados.",
                "icon": "star",
                "criteria_type": "total_xp",
                "criteria_threshold": 100,
                "xp_reward": 15,
            },
            {
                "id": uuid.uuid4(),
                "slug": "xp_500",
                "title": "Meio Milhar",
                "description": "Alcançou 500 XP acumulados.",
                "icon": "trophy",
                "criteria_type": "total_xp",
                "criteria_threshold": 500,
                "xp_reward": 50,
            },
            {
                "id": uuid.uuid4(),
                "slug": "perfect_lesson",
                "title": "Precisão Máxima",
                "description": "Concluiu uma lição com 100% de acerto.",
                "icon": "sparkles",
                "criteria_type": "perfect_lessons",
                "criteria_threshold": 1,
                "xp_reward": 30,
            },
        ],
    )


def downgrade() -> None:
    op.drop_table("review_items")
    op.drop_table("mastery_records")
    op.drop_table("mission_progress")
    op.drop_table("missions")
    op.drop_table("user_achievements")
    op.drop_table("achievements")
    op.drop_table("streak_records")
    op.drop_table("level_definitions")
    op.drop_table("xp_transactions")
    op.drop_table("progress_records")
    op.drop_table("attempts")
    op.drop_table("lesson_sessions")
