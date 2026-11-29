"""Flexible optional units/direct modules and independent learning trails.

Revision ID: 0006_flexible_modules_trails
Revises: 0005_studio_lesson_settings
Create Date: 2026-11-29
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0006_flexible_modules_trails"
down_revision = "0005_studio_lesson_settings"
branch_labels = None
depends_on = None


def _drop_fk_for_column(table: str, column: str) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    for fk in insp.get_foreign_keys(table):
        if fk.get("constrained_columns") == [column] and fk.get("name"):
            op.drop_constraint(fk["name"], table, type_="foreignkey")


def upgrade() -> None:
    # 1. Subject cover image
    op.add_column(
        "subjects",
        sa.Column("image_url", sa.String(length=500), nullable=False, server_default=""),
    )

    # 2. Modules gain direct subject_id (required) and optional unit_id
    op.add_column(
        "modules",
        sa.Column("subject_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "modules",
        sa.Column("unit_id", postgresql.UUID(as_uuid=True), nullable=True),
    )

    # Backfill subject_id and unit_id from existing learning_paths without data loss
    op.execute(
        """
        UPDATE modules m
        SET subject_id = lp.subject_id,
            unit_id = lp.unit_id
        FROM learning_paths lp
        WHERE m.learning_path_id = lp.id
          AND m.subject_id IS NULL
        """
    )

    op.alter_column("modules", "subject_id", nullable=False)
    op.create_foreign_key(
        "fk_modules_subject_id",
        "modules",
        "subjects",
        ["subject_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_modules_unit_id",
        "modules",
        "units",
        ["unit_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_modules_subject_id", "modules", ["subject_id"])
    op.create_index("ix_modules_unit_id", "modules", ["unit_id"])
    op.create_index("ix_modules_subject_unit_pos", "modules", ["subject_id", "unit_id", "position"])

    # Make modules.learning_path_id nullable + ON DELETE SET NULL so deleting a trail never deletes modules
    _drop_fk_for_column("modules", "learning_path_id")
    op.alter_column("modules", "learning_path_id", nullable=True)
    op.create_foreign_key(
        "fk_modules_learning_path_id",
        "modules",
        "learning_paths",
        ["learning_path_id"],
        ["id"],
        ondelete="SET NULL",
    )

    # 3. Evolve learning_paths into independent trails (preserving IDs and metadata)
    _drop_fk_for_column("learning_paths", "unit_id")
    op.alter_column("learning_paths", "unit_id", nullable=True)
    op.create_foreign_key(
        "fk_learning_paths_unit_id",
        "learning_paths",
        "units",
        ["unit_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.alter_column("learning_paths", "subject_id", nullable=True)

    op.add_column(
        "learning_paths",
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "learning_paths",
        sa.Column("image_url", sa.String(length=500), nullable=False, server_default=""),
    )
    op.add_column(
        "learning_paths",
        sa.Column("objective", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "learning_paths",
        sa.Column("target_audience", sa.String(length=180), nullable=False, server_default=""),
    )
    op.add_column(
        "learning_paths",
        sa.Column("difficulty", sa.String(length=20), nullable=False, server_default="medium"),
    )
    op.create_foreign_key(
        "fk_learning_paths_org_id",
        "learning_paths",
        "organizations",
        ["organization_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index("ix_learning_paths_org_id", "learning_paths", ["organization_id"])
    op.create_index("ix_learning_paths_subject_pos", "learning_paths", ["subject_id", "position"])

    op.execute(
        """
        UPDATE learning_paths lp
        SET organization_id = s.organization_id
        FROM subjects s
        WHERE lp.subject_id = s.id
          AND lp.organization_id IS NULL
        """
    )

    # 4. Create learning_path_items for non-duplicating trail composition
    op.create_table(
        "learning_path_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "learning_path_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("learning_paths.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("item_type", sa.String(length=20), nullable=False),
        sa.Column(
            "module_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("modules.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "lesson_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lessons.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "(item_type = 'module' AND module_id IS NOT NULL AND lesson_id IS NULL) OR "
            "(item_type = 'lesson' AND lesson_id IS NOT NULL AND module_id IS NULL)",
            name="ck_lp_items_type_target",
        ),
        sa.UniqueConstraint("learning_path_id", "module_id", name="uq_lp_item_module"),
        sa.UniqueConstraint("learning_path_id", "lesson_id", name="uq_lp_item_lesson"),
    )
    op.create_index("ix_lp_items_learning_path_id", "learning_path_items", ["learning_path_id"])
    op.create_index("ix_lp_items_module_id", "learning_path_items", ["module_id"])
    op.create_index("ix_lp_items_lesson_id", "learning_path_items", ["lesson_id"])
    op.create_index("ix_lp_items_path_pos", "learning_path_items", ["learning_path_id", "position"])

    # 5. Convert existing LearningPath -> Module hierarchy into learning_path_items references
    op.execute(
        """
        INSERT INTO learning_path_items (
            id, learning_path_id, item_type, module_id, lesson_id, position, created_at
        )
        SELECT
            md5(random()::text || clock_timestamp()::text || m.id::text)::uuid,
            m.learning_path_id,
            'module',
            m.id,
            NULL,
            m.position,
            NOW()
        FROM modules m
        WHERE m.learning_path_id IS NOT NULL
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_table("learning_path_items")
    op.drop_index("ix_learning_paths_subject_pos", table_name="learning_paths")
    op.drop_index("ix_learning_paths_org_id", table_name="learning_paths")
    op.drop_constraint("fk_learning_paths_org_id", "learning_paths", type_="foreignkey")
    op.drop_column("learning_paths", "difficulty")
    op.drop_column("learning_paths", "target_audience")
    op.drop_column("learning_paths", "objective")
    op.drop_column("learning_paths", "image_url")
    op.drop_column("learning_paths", "organization_id")

    op.drop_index("ix_modules_subject_unit_pos", table_name="modules")
    op.drop_index("ix_modules_unit_id", table_name="modules")
    op.drop_index("ix_modules_subject_id", table_name="modules")
    op.drop_constraint("fk_modules_unit_id", "modules", type_="foreignkey")
    op.drop_constraint("fk_modules_subject_id", "modules", type_="foreignkey")
    op.drop_column("modules", "unit_id")
    op.drop_column("modules", "subject_id")

    op.drop_column("subjects", "image_url")
