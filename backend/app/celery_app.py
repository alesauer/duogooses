from __future__ import annotations

from celery import Celery, Task

from app import create_app


def make_celery() -> Celery:
    flask_app = create_app()

    class FlaskTask(Task):
        def __call__(self, *args, **kwargs):
            with flask_app.app_context():
                return self.run(*args, **kwargs)

    celery = Celery(
        flask_app.import_name,
        broker=flask_app.config["CELERY_BROKER_URL"],
        backend=flask_app.config["CELERY_RESULT_BACKEND"],
        task_cls=FlaskTask,
    )
    celery.conf.update(
        task_serializer="json",
        accept_content=["json"],
        result_serializer="json",
        timezone="UTC",
        enable_utc=True,
    )
    return celery


celery_app = make_celery()


@celery_app.task(name="duogooses.health_ping")
def health_ping() -> dict[str, str]:
    return {"status": "pong"}
