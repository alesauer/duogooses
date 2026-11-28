"""Central SQLAlchemy model registry for Alembic autogenerate and metadata setup."""

from app.modules.auth.models import (  # noqa: F401
    AuditLog,
    ClassRoom,
    Enrollment,
    Organization,
    OrganizationMembership,
    PasswordResetToken,
    RefreshToken,
    Role,
    User,
    UserRole,
)
