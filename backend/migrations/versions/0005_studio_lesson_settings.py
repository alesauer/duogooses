"""studio: lesson settings, prerequisites, competencies, subject teachers, xp overrides

Revision ID: 0005_studio_lesson_settings
Revises: 0004_sync_ai_analytics
Create Date: 2026-11-28 22:30:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005_studio_lesson_settings"
down_revision = "0004_sync_ai_analytics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "lessons",
        sa.Column("difficulty", sa.String(20), nullable=False, server_default="medium"),
    )
    op.add_column("lessons", sa.Column("xp_reward", sa.Integer(), nullable=True))
    op.add_column(
        "lessons",
        sa.Column("availability", sa.String(20), nullable=False, server_default="available"),
    )
    op.add_column(
        "lessons", sa.Column("available_from", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "lessons",
        sa.Column(
            "learning_objectives",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.add_column(
        "lessons",
        sa.Column(
            "content_changed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.add_column("activities", sa.Column("xp_reward", sa.Integer(), nullable=True))
    op.add_column("activity_versions", sa.Column("xp_reward", sa.Integer(), nullable=True))

    op.create_table(
        "lesson_prerequisites",
        sa.Column(
            "lesson_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "prerequisite_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_table(
        "lesson_competencies",
        sa.Column(
            "lesson_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "competency_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("competencies.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_table(
        "subject_teachers",
        sa.Column(
            "subject_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("subjects.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )


def downgrade() -> None:
    op.drop_table("subject_teachers")
    op.drop_table("lesson_competencies")
    op.drop_table("lesson_prerequisites")
    op.drop_column("activity_versions", "xp_reward")
    op.drop_column("activities", "xp_reward")
    for col in (
        "content_changed_at",
        "learning_objectives",
        "available_from",
        "availability",
        "xp_reward",
        "difficulty",
    ):
        op.drop_column("lessons", col)
