"""Add ai_provider_settings table for Ganso IA platform configuration with encrypted API keys.

Revision ID: 0009_ai_provider_settings
Revises: 0008_module_visuals
Create Date: 2026-11-30
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0009_ai_provider_settings"
down_revision = "0008_module_visuals"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_provider_settings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("scope", sa.String(length=40), nullable=False, server_default="platform"),
        sa.Column("active_provider", sa.String(length=40), nullable=False, server_default="local"),
        sa.Column("active_model", sa.String(length=100), nullable=False, server_default=""),
        sa.Column(
            "provider_configs_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "updated_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("scope", name="uq_ai_provider_settings_scope"),
    )


def downgrade() -> None:
    op.drop_table("ai_provider_settings")
