from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time import utcnow
from app.extensions import Base


class AIProviderSetting(Base):
    """Platform-wide AI provider configuration with encrypted API keys at rest (Ganso IA)."""

    __tablename__ = "ai_provider_settings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scope: Mapped[str] = mapped_column(String(40), nullable=False, unique=True, default="platform")
    active_provider: Mapped[str] = mapped_column(String(40), nullable=False, default="local")
    active_model: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    # Per-provider dictionary keyed by provider slug ("openai", "gemini", "deepseek"):
    # {
    #   "encrypted_api_key": "enc:v1:...",
    #   "api_key_masked": "sk-p••••••9a2f",
    #   "selected_model": "gpt-4o-mini",
    #   "last_check_status": "valid" | "invalid" | "unchecked",
    #   "last_check_message": "...",
    #   "last_checked_at": "ISO-8601" | None,
    # }
    provider_configs_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class AIInteraction(Base):
    """Audit & cost/usage telemetry for AI tutor and author assistance (RF-073)."""

    __tablename__ = "ai_interactions"
    __table_args__ = (Index("ix_ai_interactions_user_created", "user_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    organization_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organizations.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    feature_type: Mapped[str] = mapped_column(String(60), nullable=False)
    provider_mode: Mapped[str] = mapped_column(String(40), nullable=False, default="local_grounded")
    model_name: Mapped[str] = mapped_column(
        String(80), nullable=False, default="pedagogical-local-v1"
    )
    prompt_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    estimated_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="ok")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
