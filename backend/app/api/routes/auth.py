from typing import Annotated
from datetime import datetime, timedelta, timezone
from secrets import randbelow, token_urlsafe
from functools import lru_cache
import logging

import jwt

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser, bearer_token
from app.core.config import get_settings
from app.core.security import ALGORITHM, create_access_token, hash_password, token_digest, verify_password
from app.database.connection import get_db
from app.models.auth_session import PasswordReset, RevokedSession
from app.models.email_verification import EmailVerification
from app.models.user import User
from app.schemas.auth import ConfirmPasswordReset, EmailRequest, LoginRequest, MessageResponse, RegisterRequest, TokenResponse, VerifyRegistrationRequest
from app.schemas.user import UserResponse
from app.services.email import send_password_reset_otp, send_registration_otp

router = APIRouter(prefix="/auth", tags=["Authentication"])
DbSession = Annotated[Session, Depends(get_db)]
logger = logging.getLogger(__name__)


def utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


@lru_cache
def dummy_password_hash() -> str:
    return hash_password(token_urlsafe(32))


def create_otp() -> str:
    return f"{randbelow(1_000_000):06d}"


def require_registration_access(email: str) -> None:
    if not get_settings().permits_registration(email):
        raise HTTPException(403, "Registration is currently restricted.")


def dispatch_verification(name: str, email: str, password_hash: str, db: Session) -> None:
    pending = db.scalar(select(EmailVerification).where(EmailVerification.email == email).with_for_update())
    now = datetime.now(timezone.utc)
    if pending and utc(pending.expires_at) > now + timedelta(minutes=9):
        raise HTTPException(429, "Wait one minute before requesting another verification code.", headers={"Retry-After": "60"})
    code = create_otp()
    if pending:
        pending.name, pending.password_hash, pending.otp_hash = name, password_hash, hash_password(code)
        pending.expires_at, pending.attempts = now + timedelta(minutes=10), 0
    else:
        db.add(EmailVerification(name=name, email=email, password_hash=password_hash, otp_hash=hash_password(code), expires_at=now + timedelta(minutes=10)))
    db.flush()
    send_registration_otp(email, code)


@router.post("/register", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
def register_user(payload: RegisterRequest, db: DbSession) -> MessageResponse:
    email = str(payload.email).lower()
    require_registration_access(email)
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    try:
        dispatch_verification(payload.name.strip(), email, hash_password(payload.password), db)
        db.commit()
    except HTTPException:
        raise
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Registration is already in progress.") from error
    except Exception as error:
        db.rollback()
        logger.warning("Verification delivery failed (%s)", type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email could not be delivered. Please try again.",
        ) from error
    return MessageResponse(message="Verification code sent to your email")


@router.post("/verify-registration", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def verify_registration(payload: VerifyRegistrationRequest, db: DbSession) -> User:
    email = str(payload.email).lower()
    require_registration_access(email)
    pending = db.scalar(select(EmailVerification).where(EmailVerification.email == email).with_for_update())
    if pending is None or utc(pending.expires_at) < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification code has expired")
    if pending.attempts >= 5:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many invalid attempts")
    if not verify_password(payload.code, pending.otp_hash):
        pending.attempts += 1
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code")
    user = User(name=pending.name, email=pending.email, password_hash=pending.password_hash)
    db.delete(pending)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/resend-verification", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
def resend_verification(payload: EmailRequest, db: DbSession) -> MessageResponse:
    email = str(payload.email).lower()
    require_registration_access(email)
    pending = db.scalar(select(EmailVerification).where(EmailVerification.email == email).with_for_update())
    if pending is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No pending registration found")
    try:
        dispatch_verification(pending.name, pending.email, pending.password_hash, db)
        db.commit()
    except HTTPException:
        raise
    except Exception as error:
        db.rollback()
        logger.warning("Verification resend delivery failed (%s)", type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email could not be delivered. Please try again.",
        ) from error
    return MessageResponse(message="Verification code sent to your email")


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    valid = verify_password(payload.password, user.password_hash if user else dummy_password_hash())
    if user is None or not valid or not get_settings().permits_account(user.email):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenResponse(access_token=create_access_token(str(user.id), auth_version=user.auth_version))


@router.post("/password-reset", response_model=MessageResponse, status_code=202)
def request_reset(payload: EmailRequest, db: DbSession):
    response = MessageResponse(message="If the account exists, a reset code will be sent to your email.")
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()).with_for_update())
    if user is None or not get_settings().permits_account(user.email):
        return response
    reset = db.get(PasswordReset, user.id)
    now = datetime.now(timezone.utc)
    if reset and utc(reset.requested_at) + timedelta(minutes=1) > now:
        return response
    if reset is None:
        reset = PasswordReset(user_id=user.id)
        db.add(reset)
    code = create_otp()
    reset.otp_hash = hash_password(code)
    reset.requested_at = now
    reset.expires_at = now + timedelta(minutes=10)
    reset.attempts = 0
    try:
        db.flush()
        send_password_reset_otp(user.email, code)
        db.commit()
    except Exception as error:
        db.rollback()
        logger.warning("Password reset delivery failed (%s)", type(error).__name__)
    return response


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_reset(payload: ConfirmPasswordReset, db: DbSession):
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()).with_for_update())
    reset = db.get(PasswordReset, user.id) if user else None
    invalid_code = HTTPException(status_code=400, detail="The reset code is invalid or expired.")
    if not reset or not get_settings().permits_account(user.email) or utc(reset.expires_at) <= datetime.now(timezone.utc) or reset.attempts >= 5:
        raise invalid_code
    if not verify_password(payload.code, reset.otp_hash):
        reset.attempts += 1
        db.commit()
        raise invalid_code
    user.password_hash = hash_password(payload.password)
    user.auth_version += 1
    db.delete(reset)
    db.commit()
    return MessageResponse(message="Password updated. Sign in with your new password.")


@router.post("/logout", status_code=204)
def logout(current_user: CurrentUser, token: Annotated[str, Depends(bearer_token)], db: DbSession):
    # The authentication dependency already verified the signature and claims.
    payload = jwt.decode(token, get_settings().secret_key.get_secret_value(), algorithms=[ALGORITHM], options={"verify_exp": False})
    expires_at = datetime.fromtimestamp(int(payload["exp"]), timezone.utc)
    db.execute(delete(RevokedSession).where(RevokedSession.expires_at <= datetime.now(timezone.utc)))
    digest = token_digest(token)
    if db.bind.dialect.name == "postgresql":
        db.execute(postgres_insert(RevokedSession).values(token_digest=digest, expires_at=expires_at).on_conflict_do_nothing())
    elif db.get(RevokedSession, digest) is None:
        db.add(RevokedSession(token_digest=digest, expires_at=expires_at))
    db.commit()
    return Response(status_code=204)
