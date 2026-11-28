from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager

from flask import Flask, g
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_smorest import Api
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


class DatabaseManager:
    def __init__(self) -> None:
        self.engine: Engine | None = None
        self.session_factory: sessionmaker[Session] | None = None

    def init_app(self, app: Flask) -> None:
        database_url = app.config["DATABASE_URL"]
        engine_kwargs: dict = {
            "pool_pre_ping": True,
            "future": True,
        }
        if not database_url.startswith("sqlite"):
            engine_kwargs["pool_size"] = int(app.config.get("DB_POOL_SIZE", 10))
            engine_kwargs["max_overflow"] = int(app.config.get("DB_MAX_OVERFLOW", 20))

        self.engine = create_engine(database_url, **engine_kwargs)
        self.session_factory = sessionmaker(
            bind=self.engine,
            autoflush=False,
            expire_on_commit=False,
        )

        @app.teardown_appcontext
        def close_db_session(_exception: BaseException | None = None) -> None:
            session: Session | None = g.pop("db_session", None)
            if session is not None:
                session.close()

    @property
    def session(self) -> Session:
        if "db_session" not in g:
            if self.session_factory is None:
                raise RuntimeError("DatabaseManager is not initialized.")
            g.db_session = self.session_factory()
        return g.db_session

    @contextmanager
    def session_scope(self) -> Generator[Session, None, None]:
        if self.session_factory is None:
            raise RuntimeError("DatabaseManager is not initialized.")
        session = self.session_factory()
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()


db = DatabaseManager()
jwt = JWTManager()
cors = CORS()
limiter = Limiter(key_func=get_remote_address)
api = Api()
