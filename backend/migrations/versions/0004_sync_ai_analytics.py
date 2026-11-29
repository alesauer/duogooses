"""offline sync receipts and ai usage tracking

Revision ID: 0004_sync_ai_analytics
Revises: 0003_learning_engines
Create Date: 2026-11-28 20:45:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004_sync_ai_analytics"
down_revision = "0003_learning_engines"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sync_event_receipts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("client_event_id", sa.String(128), nullable=False),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column(
            "response_payload",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("user_id", "client_event_id", name="uq_sync_receipt_user_event"),
    )
    op.create_index("ix_sync_event_receipts_user_id", "sync_event_receipts", ["user_id"])

    op.create_table(
        "ai_interactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "organization_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("feature_type", sa.String(60), nullable=False),
        sa.Column("provider_mode", sa.String(40), nullable=False, server_default="local_grounded"),
        sa.Column(
            "model_name", sa.String(80), nullable=False, server_default="pedagogical-local-v1"
        ),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completion_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("estimated_cost_usd", sa.Float(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(30), nullable=False, server_default="ok"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_ai_interactions_user_created", "ai_interactions", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_table("ai_interactions")
    op.drop_table("sync_event_receipts")
