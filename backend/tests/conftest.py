from __future__ import annotations

import os
import uuid
from collections.abc import Generator
from typing import Any

import pytest
from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import select, text

from app import create_app
from app.core.security import ensure_system_roles
from app.extensions import Base, db
from app.modules.auth.models import User, UserRole


@pytest.fixture()
def app() -> Generator[Flask, None, None]:
    test_db_url = os.getenv(
        "TEST_DATABASE_URL",
        os.getenv(
            "DATABASE_URL",
            "postgresql+psycopg://duogooses:duogooses_dev_password@127.0.0.1:5439/duogooses",
        ),
    )
    flask_app = create_app(
        {
            "TESTING": True,
            "APP_ENV": "test",
            "DATABASE_URL": test_db_url,
            "RATELIMIT_ENABLED": False,
            "REDIS_URL": "",
        }
    )
    with flask_app.app_context():
        assert db.engine is not None
        Base.metadata.create_all(db.engine)
        # Clean data between tests while preserving schema
        table_names = [t.name for t in reversed(Base.metadata.sorted_tables)]
        if table_names:
            quoted = ", ".join(f'"{name}"' for name in table_names)
            db.session.execute(text(f"TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE"))
            db.session.commit()
        ensure_system_roles()
        db.session.commit()
    yield flask_app


@pytest.fixture()
def client(app: Flask) -> FlaskClient:
    return app.test_client()


@pytest.fixture()
def auth_helpers(app: Flask, client: FlaskClient):
    class Helpers:
        def register(
            self,
            email: str,
            password: str = "SenhaForte123!",
            full_name: str = "Pessoa Teste",
            timezone: str = "America/Sao_Paulo",
        ) -> dict[str, Any]:
            resp = client.post(
                "/api/v1/auth/register",
                json={
                    "email": email,
                    "password": password,
                    "full_name": full_name,
                    "timezone": timezone,
                },
                headers={"X-Client-Platform": "api-test"},
            )
            assert resp.status_code == 201, resp.get_json()
            return resp.get_json()

        def login(self, email: str, password: str = "SenhaForte123!") -> dict[str, Any]:
            resp = client.post(
                "/api/v1/auth/login",
                json={"email": email, "password": password},
                headers={"X-Client-Platform": "api-test"},
            )
            assert resp.status_code == 200, resp.get_json()
            return resp.get_json()

        def set_global_roles(self, user_id: str, roles: list[str]) -> None:
            with app.app_context():
                roles_map = ensure_system_roles()
                uid = uuid.UUID(user_id)
                existing = db.session.scalars(select(UserRole).where(UserRole.user_id == uid)).all()
                for row in existing:
                    db.session.delete(row)
                db.session.flush()
                for slug in roles:
                    db.session.add(UserRole(user_id=uid, role_id=roles_map[slug].id))
                db.session.commit()

        def auth_headers(self, token: str) -> dict[str, str]:
            return {"Authorization": f"Bearer {token}"}

        def get_user(self, email: str) -> User | None:
            with app.app_context():
                return db.session.scalar(select(User).where(User.email == email))

    return Helpers()
