"""Course-first Studio hierarchy: course image, course teachers, and course-scoped trails.

Revision ID: 0007_course_studio_hierarchy
Revises: 0006_flexible_modules_trails
Create Date: 2026-11-29
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0007_course_studio_hierarchy"
down_revision = "0006_flexible_modules_trails"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "degree_programs",
        sa.Column("image_url", sa.String(length=500), nullable=False, server_default=""),
    )

    op.add_column(
        "learning_paths",
        sa.Column("degree_program_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_learning_paths_degree_program_id",
        "learning_paths",
        "degree_programs",
        ["degree_program_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_learning_paths_degree_program_id", "learning_paths", ["degree_program_id"])

    # Backfill degree_program_id on existing trails from their subject
    op.execute(
        """
        UPDATE learning_paths lp
        SET degree_program_id = s.degree_program_id
        FROM subjects s
        WHERE lp.subject_id = s.id
          AND lp.degree_program_id IS NULL
          AND s.degree_program_id IS NOT NULL
        """
    )

    op.create_table(
        "degree_program_teachers",
        sa.Column(
            "degree_program_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("degree_programs.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )


def downgrade() -> None:
    op.drop_table("degree_program_teachers")
    op.drop_index("ix_learning_paths_degree_program_id", table_name="learning_paths")
    op.drop_constraint("fk_learning_paths_degree_program_id", "learning_paths", type_="foreignkey")
    op.drop_column("learning_paths", "degree_program_id")
    op.drop_column("degree_programs", "image_url")
