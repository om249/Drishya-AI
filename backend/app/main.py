# Main file for the Drishya API backend. This file defines the FastAPI application, sets up middleware, exception handlers, and includes various API routes.
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.routes import (
    analytics, auth, college, dashboard, institution_academics, institution_registration,
    interviews, job_descriptions, platform, practice, resume, resume_builder, resume_matching, users,
)
from app.core.config import get_settings
from app.core import operations
from app.core.request_limits import RequestLimits

logger = logging.getLogger(__name__)

settings = get_settings()
app = FastAPI(
    title="Drishya API", version=settings.app_version, lifespan=operations.lifespan,
    docs_url=None if settings.deployed else "/docs",
    redoc_url=None if settings.deployed else "/redoc",
    openapi_url=None if settings.deployed else "/openapi.json",
)

app.add_middleware(RequestLimits)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Request-ID", "Retry-After"],
)
if settings.hosts:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.hosts, www_redirect=False)
app.add_middleware(operations.RequestTelemetry)
app.include_router(operations.router)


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
app.include_router(platform.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(institution_registration.router, prefix="/api")
app.include_router(institution_academics.router, prefix="/api")
app.include_router(college.router, prefix="/api")


@app.get("/")
def root():
    return {"message": "Welcome to Drishya API"}
