"""Evolve platform administration: user status/invites, rich orgs, gamification & platform settings, integrations.

Revision ID: 0010_admin_platform_evolution
Revises: 0009_ai_provider_settings
Create Date: 2026-12-01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0010_admin_platform_evolution"
down_revision = "0009_ai_provider_settings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Users: administrative status & last_login_at
    op.add_column(
        "users",
        sa.Column("status", sa.String(length=30), nullable=False, server_default="active"),
    )
    op.add_column(
        "users",
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_users_status_created", "users", ["status", "created_at"])

    # 2. Organizations: institutional metadata, status, settings
    op.add_column(
        "organizations",
        sa.Column("trade_name", sa.String(length=160), nullable=False, server_default=""),
    )
    op.add_column(
        "organizations",
        sa.Column("identifier", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "organizations",
        sa.Column("cnpj", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "organizations",
        sa.Column("logo_url", sa.String(length=512), nullable=False, server_default=""),
    )
    op.add_column(
        "organizations",
        sa.Column("contact_email", sa.String(length=255), nullable=False, server_default=""),
    )
    op.add_column(
        "organizations",
        sa.Column("contact_phone", sa.String(length=40), nullable=False, server_default=""),
    )
    op.add_column(
        "organizations",
        sa.Column("status", sa.String(length=30), nullable=False, server_default="active"),
    )
    op.add_column(
        "organizations",
        sa.Column(
            "settings_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.create_index("ix_organizations_identifier", "organizations", ["identifier"], unique=True)
    op.create_index("ix_organizations_status", "organizations", ["status"])

    # 3. User invites table (passwordless onboarding with temporary token)
    op.create_table(
        "user_invites",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "organization_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="SET NULL"),
            nullable=True,
            index=True,
        ),
        sa.Column("email", sa.String(length=255), nullable=False, index=True),
        sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
        sa.Column(
            "invited_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="pending"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_user_invites_status_expires", "user_invites", ["status", "expires_at"])

    # 4. Gamification metadata & centralized settings
    op.add_column(
        "level_definitions",
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "achievements",
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column(
        "achievements",
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "gamification_settings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("scope", sa.String(length=40), nullable=False, server_default="platform"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("xp_easy", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("xp_medium", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("xp_hard", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("xp_lesson_complete", sa.Integer(), nullable=False, server_default="25"),
        sa.Column("xp_accuracy_bonus", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("xp_streak_bonus", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("xp_daily_cap", sa.Integer(), nullable=False, server_default="500"),
        sa.Column("anti_farming_cooldown_hours", sa.Integer(), nullable=False, server_default="12"),
        sa.Column(
            "default_timezone",
            sa.String(length=64),
            nullable=False,
            server_default="America/Sao_Paulo",
        ),
        sa.Column("streak_min_xp_per_day", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("streak_default_freezes", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "updated_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("scope", name="uq_gamification_settings_scope"),
    )

    # 5. Platform-wide settings
    op.create_table(
        "platform_settings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("scope", sa.String(length=40), nullable=False, server_default="platform"),
        sa.Column(
            "platform_name", sa.String(length=120), nullable=False, server_default="DuoGooses"
        ),
        sa.Column("logo_url", sa.String(length=512), nullable=False, server_default=""),
        sa.Column("primary_color", sa.String(length=32), nullable=False, server_default="#58CC02"),
        sa.Column("institutional_info", sa.Text(), nullable=False, server_default=""),
        sa.Column("password_min_length", sa.Integer(), nullable=False, server_default="8"),
        sa.Column("session_max_days", sa.Integer(), nullable=False, server_default="14"),
        sa.Column("allow_self_registration", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("ai_daily_user_limit", sa.Integer(), nullable=False, server_default="50"),
        sa.Column(
            "ai_feature_routing_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "learning_defaults_json",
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
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("scope", name="uq_platform_settings_scope"),
    )

    # 6. Integrations & Commercial product mapping foundation (Kiwify-ready)
    op.create_table(
        "integration_configs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("provider", sa.String(length=60), nullable=False, unique=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="planned"),
        sa.Column(
            "config_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("webhook_secret_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "updated_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )

    op.create_table(
        "commercial_product_mappings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("provider", sa.String(length=60), nullable=False, server_default="kiwify"),
        sa.Column("external_product_id", sa.String(length=120), nullable=False),
        sa.Column("external_product_name", sa.String(length=200), nullable=False, server_default=""),
        sa.Column(
            "degree_program_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("degree_programs.id", ondelete="SET NULL"),
            nullable=True,
            index=True,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("provider", "external_product_id", name="uq_comm_mapping_provider_prod"),
    )


def downgrade() -> None:
    op.drop_table("commercial_product_mappings")
    op.drop_table("integration_configs")
    op.drop_table("platform_settings")
    op.drop_table("gamification_settings")

    op.drop_column("achievements", "display_order")
    op.drop_column("achievements", "is_active")
    op.drop_column("level_definitions", "description")

    op.drop_index("ix_user_invites_status_expires", table_name="user_invites")
    op.drop_table("user_invites")

    op.drop_index("ix_organizations_status", table_name="organizations")
    op.drop_index("ix_organizations_identifier", table_name="organizations")
    op.drop_column("organizations", "settings_json")
    op.drop_column("organizations", "status")
    op.drop_column("organizations", "contact_phone")
    op.drop_column("organizations", "contact_email")
    op.drop_column("organizations", "logo_url")
    op.drop_column("organizations", "cnpj")
    op.drop_column("organizations", "identifier")
    op.drop_column("organizations", "trade_name")

    op.drop_index("ix_users_status_created", table_name="users")
    op.drop_column("users", "last_login_at")
    op.drop_column("users", "status")
