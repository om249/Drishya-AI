import json
import logging
import re
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from time import perf_counter
from uuid import uuid4

from alembic.script import ScriptDirectory
from anyio.to_thread import current_default_thread_limiter
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.connection import get_db

router = APIRouter(tags=["Operations"])
logger = logging.getLogger("uvicorn.error")
ASYNC_WORK = re.compile(
    r"^/api/(?:interviews(?:/\d+/(?:start|answer|next-question|questions/\d+/clarification))?"
    r"|resumes/(?:upload|\d+/analyze)|resume-builder/(?:import|job-document|\d+/(?:compatibility|writing))"
    r"|job-descriptions/\d+/(?:match|recommendations)|coding/submissions/\d+/review"
    r"|assessments/attempts|college/registration|college/\d+/verification)$"
)
NEW_WORK = re.compile(
    r"^/api/(?:interviews(?:/\d+/start)?|auth/register|resumes/(?:upload|\d+/analyze)"
    r"|resume-builder(?:/import|/job-document|/\d+/(?:writing|compatibility|duplicate))?"
    r"|job-descriptions/\d+/(?:match|recommendations)|coding/submissions(?:/\d+/review)?"
    r"|assessments/attempts|college/registration|college/\d+/verification)$"
)


def unavailable(path: str, method: str, settings) -> str | None:
    if settings.maintenance_mode and method == "POST" and NEW_WORK.fullmatch(path):
        return settings.maintenance_message
    # Allow saved drafts, active interview turns and existing institutional membership to remain accessible.
    gates = (
        (settings.resume_builder_enabled, path == "/api/resume-builder" or path.startswith("/api/resume-builder/")),
        (settings.resume_export_enabled, path.startswith("/api/resume-builder/") and path.endswith("/docx")),
        (settings.institution_registration_enabled, path == "/api/college/registration"),
        (settings.coding_arena_enabled, path.startswith("/api/coding/")),
        (settings.ai_recommendations_enabled, method == "POST" and (
            path.endswith("/recommendations") or path.endswith("/compatibility") or path.endswith("/writing")
        )),
    )
    return "This feature is temporarily unavailable." if any(matches and not enabled for enabled, matches in gates) else None


def log_event(event: str, **fields) -> None:
    logger.info("%s", json.dumps({"event": event, **fields}, separators=(",", ":")))


@asynccontextmanager
async def lifespan(_app):
    settings = get_settings()
    if settings.deployed:
        verify_upload_storage()
        log_event("application.started", version=settings.app_version, environment=settings.app_environment)
    limiter = current_default_thread_limiter()
    previous_tokens = limiter.total_tokens
    limiter.total_tokens = settings.sync_thread_limit
    try:
        yield
    finally:
        limiter.total_tokens = previous_tokens
        if settings.deployed:
            log_event("application.stopped")


class RequestTelemetry:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id, started = uuid4().hex, perf_counter()
        code = 500
        sent = False

        async def tagged_send(message):
            nonlocal code, sent
            if message["type"] == "http.response.start":
                code = message["status"]
                message["headers"] = [*message.get("headers", []), (b"x-request-id", request_id.encode())]
                sent = True
            await send(message)

        try:
            await self.app(scope, receive, tagged_send)
        except Exception as error:
            if not get_settings().deployed or sent:
                raise
            log_event("request.failed", request_id=request_id, error=type(error).__name__)
            response = JSONResponse({"detail": "The server could not complete the request."}, status_code=500, headers={
                "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
            })
            await response(scope, receive, tagged_send)
        finally:
            if get_settings().deployed:
                route = getattr(scope.get("route"), "path", None) or "unmatched"
                log_event("request.completed", request_id=request_id, route=route, status=code,
                          duration_ms=round((perf_counter() - started) * 1000))


@lru_cache
def expected_revisions() -> set[str]:
    return set(ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic")).get_heads())


def verify_upload_storage() -> None:
    import tempfile
    with tempfile.TemporaryFile(dir=get_settings().upload_root) as probe:
        probe.write(b"ready")
        probe.flush()


@router.get("/health/live", include_in_schema=False)
def liveness():
    return {"status": "alive"}


@router.get("/health")
@router.get("/health/ready")
def readiness(db: Session = Depends(get_db)):
    try:
        if get_settings().deployed:
            if set(db.execute(text("SELECT version_num FROM alembic_version")).scalars()) != expected_revisions():
                return JSONResponse({"status": "unavailable"}, status_code=503)
            verify_upload_storage()
        else:
            db.execute(text("SELECT 1"))
    except (SQLAlchemyError, OSError):
        return JSONResponse({"status": "unavailable"}, status_code=503)
    return {"status": "ready"}


@router.get("/api/version")
def version():
    return {"version": get_settings().app_version}


@router.get("/api/platform/status")
def public_status():
    settings = get_settings()
    return {
        "version": settings.app_version, "features": settings.flags,
        "maintenance": settings.maintenance_mode, "registration": settings.registration_mode,
        "message": settings.maintenance_message if settings.maintenance_mode else None,
    }
