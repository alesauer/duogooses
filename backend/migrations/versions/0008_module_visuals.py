"""Add optional visual identity fields (emoji, preset illustration, image URL) to modules.

Revision ID: 0008_module_visuals
Revises: 0007_course_studio_hierarchy
Create Date: 2026-11-29
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0008_module_visuals"
down_revision = "0007_course_studio_hierarchy"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "modules",
        sa.Column("emoji", sa.String(length=16), nullable=False, server_default=""),
    )
    op.add_column(
        "modules",
        sa.Column("illustration_key", sa.String(length=60), nullable=False, server_default=""),
    )
    op.add_column(
        "modules",
        sa.Column("image_url", sa.String(length=500), nullable=False, server_default=""),
    )


def downgrade() -> None:
    op.drop_column("modules", "image_url")
    op.drop_column("modules", "illustration_key")
    op.drop_column("modules", "emoji")
