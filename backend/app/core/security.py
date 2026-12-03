from datetime import datetime, timedelta, timezone

from hashlib import sha256
from uuid import uuid4

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

password_hash = PasswordHash.recommended()
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return password_hash.verify(plain_password, hashed_password)


def create_access_token(subject: str, expires_delta: timedelta | None = None, *, auth_version: int = 0) -> str:
    settings = get_settings()
    expires_at = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    return jwt.encode({"sub": subject, "exp": expires_at, "av": auth_version, "jti": uuid4().hex}, settings.secret_key.get_secret_value(), algorithm=ALGORITHM)


def token_digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()
