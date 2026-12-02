# Main file for the Drishya API backend. This file defines the FastAPI application, sets up middleware, exception handlers, and includes various API routes.
import logging

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.routes import (
    analytics, auth, college, dashboard, institution_academics, institution_registration,
    interviews, job_descriptions, practice, resume, resume_builder, resume_matching, users,
)
from app.core.config import get_settings
from app.core.request_limits import RequestLimits
from app.database.connection import get_db

logger = logging.getLogger(__name__)

app = FastAPI(title="Drishya API", version="0.1.0")

frontend_origins = [
    origin.strip().rstrip("/") for origin in get_settings().frontend_origins.split(",")
    if origin.strip().startswith(("http://", "https://"))
]
allowed_origins = frontend_origins or ["http://localhost:5173", "http://127.0.0.1:5173"]

app.add_middleware(RequestLimits)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(ResponseValidationError)
async def invalid_response(_request: Request, error: ResponseValidationError) -> JSONResponse:
    logger.error("API response validation failed for %s fields", len(error.errors()))
    return JSONResponse({"detail": "The server could not complete the request."}, status_code=500)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, error: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"detail": [{"loc": item["loc"], "msg": item["msg"]} for item in error.errors()]},
    )


app.include_router(auth.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(interviews.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(resume.router, prefix="/api")
app.include_router(resume_builder.router, prefix="/api")
app.include_router(job_descriptions.router, prefix="/api")
app.include_router(resume_matching.router, prefix="/api")
app.include_router(practice.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(institution_registration.router, prefix="/api")
app.include_router(institution_academics.router, prefix="/api")
app.include_router(college.router, prefix="/api")


@app.get("/")
def root():
    return {"message": "Welcome to Drishya API"}


@app.get("/health/ready")
def readiness(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="Storage is temporarily unavailable.") from error
    return {"status": "ready"}
