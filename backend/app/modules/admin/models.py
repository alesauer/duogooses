from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time import utcnow
from app.extensions import Base


class PlatformSetting(Base):
    """Centralized platform settings (general, security, AI limits/routing, learning defaults)."""

    __tablename__ = "platform_settings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scope: Mapped[str] = mapped_column(String(40), nullable=False, unique=True, default="platform")
    platform_name: Mapped[str] = mapped_column(String(120), nullable=False, default="DuoGooses")
    logo_url: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    primary_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#58CC02")
    institutional_info: Mapped[str] = mapped_column(Text, nullable=False, default="")
    password_min_length: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    session_max_days: Mapped[int] = mapped_column(Integer, nullable=False, default=14)
    allow_self_registration: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    ai_daily_user_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    ai_feature_routing_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict
    )
    learning_defaults_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class IntegrationConfig(Base):
    """Prepared domain for external integrations (Kiwify, SMTP, S3)."""

    __tablename__ = "integration_configs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider: Mapped[str] = mapped_column(String(60), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="planned")
    config_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    webhook_secret_encrypted: Mapped[str] = mapped_column(Text, nullable=False, default="")
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class CommercialProductMapping(Base):
    """Conceptual commercial bridge: Kiwify Product -> DuoGooses Course (DegreeProgram)."""

    __tablename__ = "commercial_product_mappings"
    __table_args__ = (
        UniqueConstraint("provider", "external_product_id", name="uq_comm_mapping_provider_prod"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider: Mapped[str] = mapped_column(String(60), nullable=False, default="kiwify")
    external_product_id: Mapped[str] = mapped_column(String(120), nullable=False)
    external_product_name: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    degree_program_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("degree_programs.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
