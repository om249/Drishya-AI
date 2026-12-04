from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import ALGORITHM, token_digest
from app.database.connection import get_db
from app.models.auth_session import RevokedSession
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def bearer_token(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]) -> str:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Could not validate credentials", headers={"WWW-Authenticate": "Bearer"})
    return credentials.credentials


def get_current_user(
    token: Annotated[str, Depends(bearer_token)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.secret_key.get_secret_value(), algorithms=[ALGORITHM], options={"require": ["sub", "exp"]})
        user_id = payload.get("sub")
        if not isinstance(user_id, str):
            raise credentials_error
    except jwt.PyJWTError as error:
        raise credentials_error from error

    user = db.scalar(select(User).where(User.id == int(user_id))) if user_id.isascii() and user_id.isdigit() and len(user_id) <= 10 and int(user_id) <= 2147483647 else None
    if user is None or not settings.permits_account(user.email) or user.auth_version != payload.get("av", 0) or db.get(RevokedSession, token_digest(token)):
        raise credentials_error
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
