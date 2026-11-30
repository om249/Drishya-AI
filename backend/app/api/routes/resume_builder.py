import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import PurePath
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import CurrentUser
from app.api.routes.resume import (
    MAX_FILE_SIZE, ResumeDocumentError, extract_docx_text, extract_pdf_text, validate_file_signature,
)
from app.core.config import get_settings
from app.database.connection import get_db
from app.models.job_description import JobDescription
from app.models.resume import ResumeProfile
from app.models.resume_builder import ResumeDraft, ResumeDraftVersion
from app.schemas.resume_builder import (
    Contact, DraftCreate, DraftUpdate, JobTarget, ResumeContent, Revision, WritingRequest, WritingResult,
)
from app.services.ai.gemini_provider import get_ai_provider
from app.services.ai.privacy import redact_contact
from app.services.resume.analyzer import ResumeAnalyzer
from app.services.resume.builder import clean_import, draft_text, import_content, render_docx, standard_sections
from app.services.resume.matcher import ResumeJobMatcher

router = APIRouter(prefix="/resume-builder", tags=["Resume Builder"])
DbSession = Annotated[Session, Depends(get_db)]
MAX_IMPORT_TEXT = 35_000
DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def owned_draft(db: Session, user_id: int, draft_id: int, *, lock=False) -> ResumeDraft:
    query = select(ResumeDraft).where(ResumeDraft.id == draft_id, ResumeDraft.user_id == user_id)
    draft = db.scalar(query.with_for_update() if lock else query)
    if draft is None:
        raise HTTPException(404, "Resume draft not found.")
    return draft


def version_data(version: ResumeDraftVersion) -> dict:
    return {
        "id": version.id, "title": version.title, "revision": version.revision,
        "reason": version.reason, "created_at": version.created_at,
    }


def draft_data(draft: ResumeDraft, *, include_content=False) -> dict:
    data = {
        "id": draft.id, "title": draft.title, "revision": draft.revision,
        "archived_at": draft.archived_at, "updated_at": draft.updated_at,
    }
    if include_content:
        data.update(content=draft.content, job=draft.job)
    return data


def checkpoint(db: Session, draft: ResumeDraft, reason: str) -> None:
    existing = db.scalar(select(ResumeDraftVersion.id).where(
        ResumeDraftVersion.draft_id == draft.id, ResumeDraftVersion.revision == draft.revision,
    ))
    if existing is not None:
        return
    db.add(ResumeDraftVersion(
        draft_id=draft.id, revision=draft.revision, title=draft.title, content=draft.content, reason=reason,
    ))
    db.flush()
    old_ids = list(db.scalars(select(ResumeDraftVersion.id).where(
        ResumeDraftVersion.draft_id == draft.id,
    ).order_by(ResumeDraftVersion.revision.desc()).offset(get_settings().resume_version_limit)))
    if old_ids:
        db.execute(delete(ResumeDraftVersion).where(ResumeDraftVersion.id.in_(old_ids)))


def commit_draft(db: Session, draft: ResumeDraft) -> dict:
    db.commit()
    db.refresh(draft)
    return draft_data(draft, include_content=True)


def check_revision(draft: ResumeDraft, revision: int) -> None:
    if draft.revision != revision:
        raise HTTPException(409, "This resume changed in another session. Copy any unsaved changes before reopening it.")


@router.get("")
def list_drafts(
    user: CurrentUser, db: DbSession, archived: bool = False,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    status = ResumeDraft.archived_at.is_not(None) if archived else ResumeDraft.archived_at.is_(None)
    drafts = db.scalars(select(ResumeDraft).where(
        ResumeDraft.user_id == user.id, status,
    ).order_by(ResumeDraft.updated_at.desc(), ResumeDraft.id.desc()).offset(offset).limit(51)).all()
    return {"items": [draft_data(draft) for draft in drafts[:50]], "has_more": len(drafts) > 50}


@router.post("", status_code=201)
def create_draft(payload: DraftCreate, user: CurrentUser, db: DbSession):
    job = payload.job
    if payload.job_id is not None:
        saved = db.scalar(select(JobDescription).where(
            JobDescription.id == payload.job_id, JobDescription.user_id == user.id,
        ))
        if saved is None:
            raise HTTPException(404, "Job description not found.")
        job = JobTarget(title=saved.title, company=saved.company or "", description=saved.description)
    content = payload.content or ResumeContent(
        contact=Contact(name=user.name, email=user.email) if payload.seed_profile else Contact(),
        sections=standard_sections(),
    )
    draft = ResumeDraft(
        user_id=user.id, title=payload.title, content=content.model_dump(mode="json"),
        job=job.model_dump(mode="json") if job else None,
    )
    db.add(draft)
    db.flush()
    checkpoint(db, draft, "Created")
    return commit_draft(db, draft)


def import_preview(raw: str):
    raw = clean_import(raw)
    if len(raw) < 15:
        raise HTTPException(422, "No readable text was found. Use a text-based file or start with a blank resume.")
    if len(raw) > MAX_IMPORT_TEXT:
        raise HTTPException(422, "The extracted text exceeds the 35,000-character import limit.")
    return {"content": import_content(raw)}


async def read_document(file: UploadFile) -> str:
    extension = PurePath(file.filename or "").suffix.casefold()
    if extension not in {".pdf", ".docx", ".txt"}:
        raise HTTPException(415, "Choose a PDF, DOCX, or UTF-8 text file.")
    try:
        raw = await file.read(MAX_FILE_SIZE + 1)
    finally:
        await file.close()
    if len(raw) > MAX_FILE_SIZE:
        raise HTTPException(413, "The file must be 5 MB or smaller.")
    try:
        if extension == ".txt":
            return raw.decode("utf-8-sig")
        if not validate_file_signature(extension, raw):
            raise HTTPException(422, "The file contents do not match the file extension.")
        extract = extract_pdf_text if extension == ".pdf" else extract_docx_text
        return await run_in_threadpool(extract, raw)
    except (ResumeDocumentError, UnicodeError) as error:
        raise HTTPException(422, "The document could not be read. Check its format or use a UTF-8 text file.") from error


@router.post("/import")
async def extract_import(_user: CurrentUser, file: Annotated[UploadFile, File()]):
    return import_preview(await read_document(file))


@router.post("/job-document")
async def extract_job_document(_user: CurrentUser, file: Annotated[UploadFile, File()]):
    description = clean_import(await read_document(file))
    if not 30 <= len(description) <= 30000:
        raise HTTPException(422, "The job description must contain 30–30,000 readable characters.")
    return {"description": description}


@router.get("/import/{resume_id}")
def from_analyzer(resume_id: int, user: CurrentUser, db: DbSession):
    raw = db.scalar(select(ResumeProfile.extracted_text).where(
        ResumeProfile.id == resume_id, ResumeProfile.user_id == user.id,
    ))
    if raw is None:
        raise HTTPException(404, "Resume not found.")
    return import_preview(raw)


@router.get("/{draft_id}")
def get_draft(draft_id: int, user: CurrentUser, db: DbSession):
    return draft_data(owned_draft(db, user.id, draft_id), include_content=True)


@router.put("/{draft_id}")
def save_draft(draft_id: int, payload: DraftUpdate, user: CurrentUser, db: DbSession):
    draft = owned_draft(db, user.id, draft_id, lock=True)
    check_revision(draft, payload.revision)
    if draft.archived_at:
        raise HTTPException(409, "Restore the resume before editing.")
    content = payload.content.model_dump(mode="json")
    if draft.title != payload.title or draft.content != content:
        draft.title, draft.content = payload.title, content
        draft.revision += 1
    if payload.checkpoint:
        checkpoint(db, draft, "Manual save")
    return commit_draft(db, draft)


@router.post("/{draft_id}/duplicate", status_code=201)
def duplicate_draft(draft_id: int, user: CurrentUser, db: DbSession):
    original = owned_draft(db, user.id, draft_id)
    draft = ResumeDraft(
        user_id=user.id, title=f"{original.title[:113]} (copy)", content=original.content, job=original.job,
    )
    db.add(draft)
    db.flush()
    checkpoint(db, draft, "Duplicated")
    return commit_draft(db, draft)


@router.put("/{draft_id}/archive")
def archive_draft(draft_id: int, payload: Revision, user: CurrentUser, db: DbSession, archived: bool = True):
    draft = owned_draft(db, user.id, draft_id, lock=True)
    check_revision(draft, payload.revision)
    if bool(draft.archived_at) != archived:
        draft.archived_at = datetime.now(timezone.utc) if archived else None
        draft.revision += 1
    return commit_draft(db, draft)


@router.delete("/{draft_id}", status_code=204)
def delete_draft(draft_id: int, revision: Annotated[int, Query(ge=1)], user: CurrentUser, db: DbSession):
    draft = owned_draft(db, user.id, draft_id, lock=True)
    check_revision(draft, revision)
    if draft.archived_at is None:
        raise HTTPException(409, "Archive the resume before permanently deleting it.")
    db.delete(draft)
    db.commit()
    return Response(status_code=204)


@router.get("/{draft_id}/versions")
def list_versions(draft_id: int, user: CurrentUser, db: DbSession):
    owned_draft(db, user.id, draft_id)
    versions = db.scalars(select(ResumeDraftVersion).where(
        ResumeDraftVersion.draft_id == draft_id,
    ).order_by(ResumeDraftVersion.revision.desc()))
    return [version_data(version) for version in versions]


@router.post("/{draft_id}/versions/{version_id}/restore")
def restore_version(draft_id: int, version_id: int, payload: Revision, user: CurrentUser, db: DbSession):
    draft = owned_draft(db, user.id, draft_id, lock=True)
    check_revision(draft, payload.revision)
    if draft.archived_at:
        raise HTTPException(409, "Restore the resume before restoring a version.")
    version = db.scalar(select(ResumeDraftVersion).where(
        ResumeDraftVersion.id == version_id, ResumeDraftVersion.draft_id == draft_id,
    ))
    if version is None:
        raise HTTPException(404, "Resume version not found.")
    checkpoint(db, draft, "Before restore")
    draft.title, draft.content = version.title, version.content
    draft.revision += 1
    checkpoint(db, draft, "Restored")
    return commit_draft(db, draft)


@router.get("/{draft_id}/docx")
def export_docx(
    draft_id: int, user: CurrentUser, db: DbSession, version_id: Annotated[int | None, Query(gt=0)] = None,
):
    draft = owned_draft(db, user.id, draft_id)
    source = draft
    if version_id is not None:
        source = db.scalar(select(ResumeDraftVersion).where(
            ResumeDraftVersion.id == version_id, ResumeDraftVersion.draft_id == draft.id,
        ))
        if source is None:
            raise HTTPException(404, "Resume version not found.")
    content = ResumeContent.model_validate(source.content)
    filename = quote(f"{source.title}.docx", safe="")
    return Response(render_docx(content), media_type=DOCX_MEDIA_TYPE, headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{filename}",
    })


@router.post("/{draft_id}/compatibility")
def compatibility(draft_id: int, user: CurrentUser, db: DbSession):
    draft = owned_draft(db, user.id, draft_id)
    raw = draft_text(ResumeContent.model_validate(draft.content))
    if not draft.job or len(raw.strip()) < 50:
        raise HTTPException(422, "Add a job target and at least 50 characters of resume experience or skills.")
    description = redact_contact(draft.job["description"])
    db.rollback()
    try:
        analysis = ResumeAnalyzer().analyze(raw)
        matcher = ResumeJobMatcher()
        return matcher.evaluate_match(analysis, matcher.extract_requirements(description), raw)
    except RuntimeError as error:
        raise HTTPException(503, "Nova could not check compatibility. Try again shortly.") from error


def writing_tokens(value: str) -> Counter:
    return Counter(re.findall(r"\w+(?:[.,'-]\w+)*|[%+/#@]", value.casefold(), flags=re.UNICODE))


@router.post("/{draft_id}/writing")
def suggest_edit(draft_id: int, payload: WritingRequest, user: CurrentUser, db: DbSession):
    owned_draft(db, user.id, draft_id)
    db.rollback()
    original = payload.text
    if redact_contact(original) != original:
        raise HTTPException(422, "Remove contact details from this excerpt before asking Nova.")
    try:
        suggestion = get_ai_provider().generate_structured(
            "Rearrange or trim the candidate's existing words for the requested writing goal. "
            "Retain the meaning, negation, and original facts. Do not add words, skills, roles, "
            "organizations, dates, metrics, or other details. Return one edit."
            f"\nGoal: {payload.intent}\nExcerpt: {json.dumps(original, ensure_ascii=False)}",
            WritingResult,
        ).suggestion
    except RuntimeError as error:
        raise HTTPException(503, "Nova suggestions are temporarily unavailable.") from error
    # Restrict automated edits to the words and numeric tokens the user supplied.
    if not suggestion or writing_tokens(suggestion) - writing_tokens(original):
        raise HTTPException(422, "Nova could not suggest an edit using only the supplied wording. Try another excerpt.")
    source_numbers = [word for word in writing_tokens(original).elements() if any(letter.isdigit() for letter in word)]
    result_numbers = [word for word in writing_tokens(suggestion).elements() if any(letter.isdigit() for letter in word)]
    if Counter(source_numbers) != Counter(result_numbers) or suggestion == original:
        raise HTTPException(422, "Nova could not produce a factual revision for this excerpt.")
    return {"suggestion": suggestion}
