from datetime import datetime, timedelta, timezone
from shutil import disk_usage
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser
from app.core.config import get_settings
from app.database.connection import get_db
from app.models.college import Institution
from app.models.interview import Interview
from app.models.platform import PlatformAudit, PlatformFeedback, PlatformOperator
from app.models.practice import AssessmentAttempt
from app.models.resume import ResumeProfile
from app.models.resume_builder import ResumeDraft
from app.models.user import User
from app.services.ai.gemini_provider import get_ai_provider

router = APIRouter(prefix="/platform", tags=["Platform"])
DbSession = Annotated[Session, Depends(get_db)]
Cursor = Annotated[int | None, Query(gt=0)]
Category = Literal["bug", "feature", "usability", "performance", "ai", "institution", "data-export", "account-deletion", "other"]
FeedbackStatus = Literal["submitted", "under-review", "planned", "in-progress", "resolved", "closed"]


class FeedbackCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Category
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=120)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]


class FeedbackUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: FeedbackStatus
    notes: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


def authorize_operator(user: CurrentUser, db: DbSession) -> User:
    if db.get(PlatformOperator, user.id) is None:
        raise HTTPException(403, "Platform operator access is required.")
    return user


Operator = Annotated[User, Depends(authorize_operator)]


def feedback_data(row: PlatformFeedback, *, internal=False) -> dict:
    result = {
        "id": row.id, "category": row.category, "title": row.title, "description": row.description,
        "version": row.version, "status": row.status, "created_at": row.created_at, "updated_at": row.updated_at,
    }
    if internal:
        result.update(reporter_id=row.user_id, notes=row.staff_notes)
    return result


def feedback_page(db, query, before_id, *, internal=False):
    if before_id:
        query = query.where(PlatformFeedback.id < before_id)
    rows = db.scalars(query.order_by(PlatformFeedback.id.desc()).limit(31)).all()
    return {"items": [feedback_data(row, internal=internal) for row in rows[:30]],
            "next_before_id": rows[29].id if len(rows) > 30 else None}


@router.get("/account")
def platform_access(user: CurrentUser, db: DbSession):
    return {"operator": db.get(PlatformOperator, user.id) is not None}


@router.get("/feedback")
def my_feedback(user: CurrentUser, db: DbSession, before_id: Cursor = None):
    return feedback_page(db, select(PlatformFeedback).where(PlatformFeedback.user_id == user.id), before_id)


@router.post("/feedback", status_code=201)
def submit_feedback(payload: FeedbackCreate, user: CurrentUser, db: DbSession):
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    since = datetime.now(timezone.utc) - timedelta(days=1)
    count = db.scalar(select(func.count(PlatformFeedback.id)).where(
        PlatformFeedback.user_id == user.id, PlatformFeedback.created_at >= since,
    ))
    if count >= 10:
        raise HTTPException(429, "The daily feedback limit was reached.")
    item = PlatformFeedback(user_id=user.id, version=get_settings().app_version, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return feedback_data(item)


@router.get("/operator/overview")
def platform_overview(_operator: Operator, db: DbSession):
    interview_counts = dict(db.execute(select(Interview.mode, func.count(Interview.id)).where(
        Interview.status == "completed",
    ).group_by(Interview.mode)).all())

    def count(model, *conditions):
        return db.scalar(select(func.count()).select_from(model).where(*conditions))

    try:
        storage = disk_usage(get_settings().upload_root)
        free = storage.free
    except OSError:
        free = None
    return {
        "users": count(User), "institutions": count(Institution),
        "domain_verified_institutions": count(Institution, Institution.trust_status == "domain-verified"),
        "completed_interviews": interview_counts, "resume_uploads": count(ResumeProfile),
        "resume_drafts": count(ResumeDraft),
        "analyzed_resumes": count(ResumeProfile, ResumeProfile.analyzed_at.is_not(None)),
        "completed_assessments": count(AssessmentAttempt, AssessmentAttempt.submitted_at.is_not(None)),
        "new_feedback": count(PlatformFeedback, PlatformFeedback.status == "submitted"),
        "upload_volume_free_bytes": free, "providers": get_ai_provider().snapshot(),
        "features": get_settings().flags, "maintenance": get_settings().maintenance_mode,
    }


@router.get("/operator/feedback")
def operator_feedback(
    _operator: Operator, db: DbSession, before_id: Cursor = None, status: FeedbackStatus | None = None,
    category: Category | None = None,
):
    query = select(PlatformFeedback)
    if status:
        query = query.where(PlatformFeedback.status == status)
    if category:
        query = query.where(PlatformFeedback.category == category)
    return feedback_page(db, query, before_id, internal=True)


@router.patch("/operator/feedback/{feedback_id}")
def review_feedback(feedback_id: int, payload: FeedbackUpdate, operator: Operator, db: DbSession):
    item = db.scalar(select(PlatformFeedback).where(PlatformFeedback.id == feedback_id).with_for_update())
    if item is None:
        raise HTTPException(404, "Feedback not found.")
    if (item.status, item.staff_notes) != (payload.status, payload.notes):
        item.status, item.staff_notes = payload.status, payload.notes
        db.add(PlatformAudit(actor_id=operator.id, action="feedback-reviewed", object_id=item.id))
        db.commit()
        db.refresh(item)
    return feedback_data(item, internal=True)


@router.get("/operator/audit")
def operator_audit(_operator: Operator, db: DbSession, before_id: Cursor = None):
    query = select(PlatformAudit)
    if before_id:
        query = query.where(PlatformAudit.id < before_id)
    records = db.scalars(query.order_by(PlatformAudit.id.desc()).limit(31)).all()
    return {"items": [{"id": row.id, "actor_id": row.actor_id, "action": row.action,
                       "object_id": row.object_id, "created_at": row.created_at} for row in records[:30]],
            "next_before_id": records[29].id if len(records) > 30 else None}
