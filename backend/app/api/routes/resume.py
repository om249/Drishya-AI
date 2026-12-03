
from io import BytesIO
import logging
import re

import uuid
from pathlib import Path
from zipfile import ZipFile
from starlette.concurrency import run_in_threadpool

from fastapi.responses import FileResponse

from docx import Document
from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from pypdf import PdfReader, apply_configuration
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from typing import Annotated


from datetime import datetime, timezone

from fastapi import Body

from app.schemas.resume_analysis import (
    ResumeAnalysis,
    ResumeAnalysisResponse,
    ResumeAnalyzeRequest,
)
from app.services.resume.analyzer import ResumeAnalyzer


from app.api.dependencies import CurrentUser
from app.core.config import get_settings
from app.database.connection import get_db
from app.models.resume import ResumeProfile
from app.models.user import User
from app.schemas.resume import (
    ResumeDetailResponse,
    ResumeResponse,
    ResumeUploadResponse,
)

RESUME_STORAGE_DIR = get_settings().upload_root

router = APIRouter(prefix="/resumes", tags=["Resumes"])

DbSession = Annotated[Session, Depends(get_db)]

logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 5 * 1024 * 1024
MAX_TEXT_LENGTH = 100_000
MAX_DOCX_EXPANDED_BYTES = 24 * 1024 * 1024
CONTENT_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

ALLOWED_EXTENSIONS = {
    ".pdf": "pdf",
    ".docx": "docx",
}


class ResumeDocumentError(ValueError):
    pass


def extract_pdf_text(file_bytes: bytes) -> str:
    with apply_configuration(
        maximum_declared_stream_length=8_000_000,
        zlib_maximum_output_length=8_000_000,
        stream_decoding_work_maximum_length=28_000_000,
        xform_maximum_invocations_per_extraction=500,
        jbig2dec_binary=None,
    ):
        return read_pdf_pages(file_bytes)


def read_pdf_pages(file_bytes: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(file_bytes), root_object_recovery_limit=1000, xref_stream_maximum_entries=25000)

        if reader.is_encrypted:
            raise ResumeDocumentError("Password-protected PDFs are not supported.")

        extracted = []

        for page in reader.pages:
            extracted.append(page.extract_text() or "")

        return "\n".join(extracted).strip()

    except ResumeDocumentError:
        raise
    except Exception as error:
        raise ResumeDocumentError("Could not read this PDF file.") from error


def extract_docx_text(file_bytes: bytes) -> str:
    try:
        with ZipFile(BytesIO(file_bytes)) as archive:
            entries = archive.infolist()
            names = {entry.filename for entry in entries}
            if (len(entries) > 256 or len(names) != len(entries)
                    or sum(entry.file_size for entry in entries) > MAX_DOCX_EXPANDED_BYTES):
                raise ResumeDocumentError("The DOCX document is too large to process.")
            if not {"[Content_Types].xml", "word/document.xml"} <= names:
                raise ResumeDocumentError("The uploaded file is not a DOCX document.")
        document = Document(BytesIO(file_bytes))

        paragraphs = [
            paragraph.text.strip()
            for paragraph in document.paragraphs
            if paragraph.text.strip()
        ]

        table_text = []

        for table in document.tables:
            for row in table.rows:
                cells = [
                    cell.text.strip()
                    for cell in row.cells
                    if cell.text.strip()
                ]

                if cells:
                    table_text.append(" | ".join(cells))

        text = "\n".join(paragraphs + table_text).strip()
        if len(text) > MAX_TEXT_LENGTH:
            raise ResumeDocumentError("The resume contains too much text.")
        return text

    except ResumeDocumentError:
        raise
    except Exception as error:
        raise ResumeDocumentError("Could not read this DOCX file.") from error


def owned_file_path(path: Path, user_id: int) -> bool:
    root = RESUME_STORAGE_DIR.resolve()
    user_root = (root / str(user_id)).resolve()
    return user_root == root / str(user_id) and path.resolve().is_relative_to(user_root)


def resolve_storage_path(stored: str, owner_id: int) -> Path:
    normalized = stored.replace("\\", "/")
    path = Path(stored)
    if re.fullmatch(rf"{owner_id}/[a-f0-9]{{32}}\.(?:pdf|docx)", normalized):
        return RESUME_STORAGE_DIR / normalized
    if path.is_absolute() and owned_file_path(path, owner_id):
        return path
    legacy = re.search(rf"(?:^|/)private_uploads/resumes/({owner_id}/[a-f0-9]{{32}}\.(?:pdf|docx))$", normalized)
    if legacy:
        return RESUME_STORAGE_DIR / legacy.group(1)
    raise HTTPException(403, "Invalid resume storage location.")


def validate_file_signature(
    extension: str,
    file_bytes: bytes,
) -> bool:
    if extension == ".pdf":
        return file_bytes.startswith(b"%PDF-")

    if extension == ".docx":
        return file_bytes.startswith(b"PK\x03\x04")

    return False


@router.post(
    "/upload",
    response_model=ResumeUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_resume(
    current_user: CurrentUser,
    db: DbSession,
    file: Annotated[UploadFile, File(...)],
):
    filename = (file.filename or "").replace("\\", "/").split("/")[-1]
    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF and DOCX resumes are supported.",
        )

    if file.content_type not in (None, "application/octet-stream", CONTENT_TYPES[extension]):
        raise HTTPException(status_code=415, detail="The file type does not match the selected document.")
    file_bytes = await file.read(MAX_FILE_SIZE + 1)

    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )

    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Resume file must not exceed 5 MB.",
        )

    if not validate_file_signature(extension, file_bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file does not match its file extension.",
        )

    try:
        if extension == ".pdf":
            extracted_text = await run_in_threadpool(extract_pdf_text, file_bytes)
        else:
            extracted_text = await run_in_threadpool(extract_docx_text, file_bytes)

    except ResumeDocumentError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    if len(extracted_text.strip()) < 50:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Could not extract enough text from this resume. "
                "Please upload a text-based PDF or DOCX file."
            ),
        )

    
    owner_id = current_user.id
    db.execute(select(User.id).where(User.id == owner_id).with_for_update())
    if db.scalar(select(func.count(ResumeProfile.id)).where(ResumeProfile.user_id == owner_id)) >= get_settings().resume_upload_limit:
        raise HTTPException(409, "Your resume upload library is full. Remove an old upload before adding another.")
    user_directory = RESUME_STORAGE_DIR / str(owner_id)
    safe_filename = f"{uuid.uuid4().hex}{extension}"
    file_path = user_directory / safe_filename

    file_created = False
    try:
        user_directory.mkdir(parents=True, exist_ok=True)
        if user_directory.resolve() != RESUME_STORAGE_DIR.resolve() / str(current_user.id):
            raise OSError("Invalid upload directory")
        with file_path.open("xb") as upload:
            file_created = True
            upload.write(file_bytes)

        resume = ResumeProfile(
            user_id=current_user.id,
            filename=filename[:255],
            file_type=ALLOWED_EXTENSIONS[extension],
            extracted_text=extracted_text,
            storage_path=f'{owner_id}/{safe_filename}',
        )

        db.add(resume)
        db.flush()
        db.refresh(resume)
        db.commit()

    except Exception as error:
        db.rollback()

        if file_created:
            try:
                file_path.unlink(missing_ok=True)
            except OSError:
                logger.warning("Could not remove incomplete resume upload")

        logger.warning("Resume upload storage failed (%s)", type(error).__name__)

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save the resume.",
        ) from error

    response = ResumeResponse(
        id=resume.id,
        filename=resume.filename,
        file_type=resume.file_type,
        character_count=len(resume.extracted_text),
        created_at=resume.created_at,
    )

    return ResumeUploadResponse(
        message="Resume uploaded successfully.",
        resume=response,
    )

@router.get(
    "",
    response_model=list[ResumeResponse],
)
def list_resumes(
    current_user: CurrentUser,
    db: DbSession,
):
    statement = (
        select(ResumeProfile)
        .where(ResumeProfile.user_id == current_user.id)
        .order_by(ResumeProfile.created_at.desc())
    )

    resumes = list(db.scalars(statement))

    return [
        ResumeResponse(
            id=resume.id,
            filename=resume.filename,
            file_type=resume.file_type,
            character_count=len(resume.extracted_text),
            created_at=resume.created_at,
        )
        for resume in resumes
    ]


@router.get(
    "/{resume_id}",
    response_model=ResumeDetailResponse,
)
def get_resume(
    resume_id: int,
    current_user: CurrentUser,
    db: DbSession,
):
    resume = db.scalar(
        select(ResumeProfile).where(
            ResumeProfile.id == resume_id,
            ResumeProfile.user_id == current_user.id,
        )
    )

    if resume is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume not found.",
        )

    return ResumeDetailResponse(
        id=resume.id,
        filename=resume.filename,
        file_type=resume.file_type,
        character_count=len(resume.extracted_text),
        created_at=resume.created_at,
        extracted_text=resume.extracted_text,
    )

@router.delete("/{resume_id}")
def delete_resume(
    resume_id: int,
    current_user: CurrentUser,
    db: DbSession,
):
    resume = db.scalar(
        select(ResumeProfile).where(
            ResumeProfile.id == resume_id,
            ResumeProfile.user_id == current_user.id,
        )
    )

    if resume is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume not found.",
        )

    try:
        storage_path = resolve_storage_path(resume.storage_path, current_user.id) if resume.storage_path else None
    except HTTPException:
        storage_path = None

    db.delete(resume)
    db.commit()

    if storage_path and owned_file_path(storage_path, current_user.id):
        try:
            storage_path.unlink(missing_ok=True)
        except OSError:
            logger.warning("Could not delete original resume file")

    return {"message": "Resume deleted successfully."}


@router.get("/{resume_id}/file")
def get_resume_file(
    resume_id: int,
    current_user: CurrentUser,
    db: DbSession,
):
    resume = db.scalar(
        select(ResumeProfile).where(
            ResumeProfile.id == resume_id,
            ResumeProfile.user_id == current_user.id,
        )
    )

    if resume is None or not resume.storage_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Original resume file not found.",
        )

    file_path = resolve_storage_path(resume.storage_path, current_user.id).resolve()

    if not owned_file_path(file_path, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid resume storage location.",
        )

    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Original resume file is missing.",
        )

    media_type = (
        "application/pdf"
        if resume.file_type == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )

    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=resume.filename,
        content_disposition_type="inline",
    )



@router.post(
    "/{resume_id}/analyze",
    response_model=ResumeAnalysisResponse,
)
def analyze_resume(
    resume_id: int,
    current_user: CurrentUser,
    db: DbSession,
    request: ResumeAnalyzeRequest = Body(
        default=ResumeAnalyzeRequest()
    ),
):
    resume = db.scalar(
        select(ResumeProfile).where(
            ResumeProfile.id == resume_id,
            ResumeProfile.user_id == current_user.id,
        ).with_for_update()
    )

    if resume is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume not found.",
        )

    # Return saved analysis unless a refresh is requested.
    if resume.analysis_json and not request.force_refresh:
        try:
            saved_analysis = ResumeAnalysis.model_validate(
                resume.analysis_json
            )

            return ResumeAnalysisResponse(
                resume_id=resume.id,
                filename=resume.filename,
                analysis=saved_analysis,
                analyzed_at=resume.analyzed_at,
            )
        except Exception:
            logger.warning(
                "Saved resume analysis is invalid. Re-analyzing resume %s.",
                resume.id,
            )

    try:
        analyzer = ResumeAnalyzer()

        analysis = analyzer.analyze(
            resume.extracted_text
        )

        resume.analysis_json = analysis.model_dump()
        resume.analyzed_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(resume)

        return ResumeAnalysisResponse(
            resume_id=resume.id,
            filename=resume.filename,
            analysis=analysis,
            analyzed_at=resume.analyzed_at,
        )

    except Exception as error:
        db.rollback()

        logger.warning(
            "AI resume analysis failed for resume ID %s (%s)",
            resume_id, type(error).__name__,
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Resume analysis is temporarily unavailable. "
                "Please try again later."
            ),
        ) from error


@router.get(
    "/{resume_id}/analysis",
    response_model=ResumeAnalysisResponse,
)
def get_resume_analysis(
    resume_id: int,
    current_user: CurrentUser,
    db: DbSession,
):
    resume = db.scalar(
        select(ResumeProfile).where(
            ResumeProfile.id == resume_id,
            ResumeProfile.user_id == current_user.id,
        )
    )

    if resume is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume not found.",
        )

    if not resume.analysis_json or not resume.analyzed_at:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This resume has not been analyzed yet.",
        )

    try:
        analysis = ResumeAnalysis.model_validate(
            resume.analysis_json
        )

        return ResumeAnalysisResponse(
            resume_id=resume.id,
            filename=resume.filename,
            analysis=analysis,
            analyzed_at=resume.analyzed_at,
        )

    except Exception as error:
        logger.exception(
            "Could not load saved analysis for resume ID %s",
            resume_id,
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not load the saved resume analysis.",
        ) from error
