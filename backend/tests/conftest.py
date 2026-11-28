from __future__ import annotations

import os
from collections.abc import Generator

import pytest
from flask import Flask
from flask.testing import FlaskClient

from app import create_app


@pytest.fixture()
def app() -> Generator[Flask, None, None]:
    test_db_url = os.getenv(
        "TEST_DATABASE_URL",
        os.getenv("DATABASE_URL", "sqlite+pysqlite:///:memory:"),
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
    yield flask_app


@pytest.fixture()
def client(app: Flask) -> FlaskClient:
    return app.test_client()
