from __future__ import annotations

from typing import Any, Literal

from flask import jsonify, request
from flask_smorest import Blueprint
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import get_current_access, parse_uuid, require_auth
from app.core.time import isoformat_utc, utcnow
from app.extensions import db
from app.modules.content.models import ActivityVersion, Lesson, LessonVersion
from app.modules.content.service import resolve_lesson_subject, serialize_student_lesson
from app.modules.gamification.service import get_gamification_profile
from app.modules.learning.service import complete_lesson_session, submit_activity_attempt
from app.modules.sync.models import SyncEventReceipt

sync_blp = Blueprint(
    "sync",
    __name__,
    url_prefix="/api/v1",
    description="PWA offline explicit download bundles and idempotent batch synchronization",
)


class OfflineSyncEvent(BaseModel):
    client_event_id: str = Field(min_length=4, max_length=128)
    event_type: Literal["attempt", "complete_session"]
    activity_version_id: str | None = None
    lesson_session_id: str | None = None
    submitted_answer: dict[str, Any] | None = None
    response_time_ms: int = Field(default=0, ge=0, le=3_600_000)


class SyncBatchRequest(BaseModel):
    events: list[OfflineSyncEvent] = Field(min_length=1, max_length=100)


@sync_blp.route("/lessons/<lesson_id>/offline-bundle", methods=["GET"])
@require_auth
def get_offline_lesson_bundle(lesson_id: str):
    """RF-092: Explicit sanitized lesson download for PWA IndexedDB (ZERO answer keys)."""
    ctx = get_current_access()
    lid = parse_uuid(lesson_id, "lesson_id")
    lesson = db.session.get(Lesson, lid)
    if lesson is None or lesson.status != "published" or lesson.published_version_id is None:
        raise AppError("NOT_FOUND", "Lição publicada não encontrada para download offline.", 404)
    subject = resolve_lesson_subject(lesson)
    if not ctx.can_view_org(subject.organization_id):
        raise AppError("FORBIDDEN", "Acesso negado a esta lição.", 403)

    version = db.session.scalar(
        select(LessonVersion)
        .options(selectinload(LessonVersion.activity_versions))
        .where(LessonVersion.id == lesson.published_version_id)
    )
    if version is None:
        raise AppError("NOT_FOUND", "Versão publicada não encontrada.", 404)

    return jsonify(
        {
            "downloaded_at": isoformat_utc(utcnow()),
            "subject_id": str(subject.id),
            "subject_title": subject.title,
            "lesson": serialize_student_lesson(lesson, version),
        }
    ), 200


@sync_blp.route("/sync/batch", methods=["POST"])
@require_auth
def sync_offline_batch():
    """RF-094/095 / Critical Case #5: Idempotent authoritative server sync without data loss."""
    ctx = get_current_access()
    payload = SyncBatchRequest.model_validate(request.get_json(silent=True) or {})

    results: list[dict[str, Any]] = []
    counts = {"accepted": 0, "duplicates": 0, "conflicts": 0, "rejected": 0}

    for ev in payload.events:
        receipt = db.session.scalar(
            select(SyncEventReceipt).where(
                SyncEventReceipt.user_id == ctx.user_id,
                SyncEventReceipt.client_event_id == ev.client_event_id,
            )
        )
        if receipt is not None:
            counts["duplicates"] += 1
            results.append(
                {
                    "client_event_id": ev.client_event_id,
                    "status": "duplicate",
                    "result": {**receipt.response_payload, "xp_awarded": 0},
                }
            )
            continue

        try:
            if ev.event_type == "attempt":
                if not ev.activity_version_id or ev.submitted_answer is None:
                    raise AppError(
                        "INVALID_EVENT",
                        "Evento 'attempt' exige activity_version_id e submitted_answer.",
                        422,
                    )
                av_id = parse_uuid(ev.activity_version_id, "activity_version_id")
                av = db.session.get(ActivityVersion, av_id)
                if av is None:
                    raise AppError("NOT_FOUND", "Versão de atividade não encontrada.", 404)

                # Detect version conflict without losing the student's offline answer (RNF-053)!
                lv = db.session.get(LessonVersion, av.lesson_version_id)
                lesson = db.session.get(Lesson, lv.lesson_id) if lv else None
                outdated_version = bool(lesson and lv and lesson.published_version_id != lv.id)

                res = submit_activity_attempt(
                    ctx=ctx,
                    activity_version_id=av_id,
                    submitted_answer=ev.submitted_answer,
                    lesson_session_id=(
                        parse_uuid(ev.lesson_session_id, "lesson_session_id")
                        if ev.lesson_session_id
                        else None
                    ),
                    client_event_id=ev.client_event_id,
                    response_time_ms=ev.response_time_ms,
                    is_offline_sync=True,
                )
                status = "conflict" if outdated_version else "accepted"
                if outdated_version:
                    counts["conflicts"] += 1
                    res["conflict_info"] = {
                        "reason": "lesson_republished_while_offline",
                        "preserved_version_number": lv.version_number if lv else None,
                        "latest_version_number": lesson.version_number if lesson else None,
                    }
                else:
                    counts["accepted"] += 1

                db.session.add(
                    SyncEventReceipt(
                        user_id=ctx.user_id,
                        client_event_id=ev.client_event_id,
                        event_type=ev.event_type,
                        status=status,
                        response_payload=res,
                    )
                )
                db.session.commit()
                results.append(
                    {"client_event_id": ev.client_event_id, "status": status, "result": res}
                )

            elif ev.event_type == "complete_session":
                if not ev.lesson_session_id:
                    raise AppError(
                        "INVALID_EVENT",
                        "Evento 'complete_session' exige lesson_session_id.",
                        422,
                    )
                res = complete_lesson_session(
                    ctx=ctx,
                    session_id=parse_uuid(ev.lesson_session_id, "lesson_session_id"),
                )
                counts["accepted"] += 1
                db.session.add(
                    SyncEventReceipt(
                        user_id=ctx.user_id,
                        client_event_id=ev.client_event_id,
                        event_type=ev.event_type,
                        status="accepted",
                        response_payload={
                            "session": res["session"],
                            "completion_bonus_xp": res["completion_bonus_xp"],
                        },
                    )
                )
                db.session.commit()
                results.append(
                    {
                        "client_event_id": ev.client_event_id,
                        "status": "accepted",
                        "result": res,
                    }
                )
        except AppError as exc:
            db.session.rollback()
            counts["rejected"] += 1
            results.append(
                {
                    "client_event_id": ev.client_event_id,
                    "status": "rejected",
                    "error": {"code": exc.code, "message": exc.message},
                }
            )

    return jsonify(
        {
            "summary": counts,
            "results": results,
            "gamification": get_gamification_profile(ctx.user),
        }
    ), 200
