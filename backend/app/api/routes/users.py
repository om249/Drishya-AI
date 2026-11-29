from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, StringConstraints
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser
from app.database.connection import get_db
from app.schemas.user import UserResponse

router = APIRouter(prefix="/users", tags=["Users"])


class UpdateProfile(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


@router.get("/me", response_model=UserResponse)
def get_me(current_user: CurrentUser):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(payload: UpdateProfile, current_user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    current_user.name = payload.name
    db.commit()
    db.refresh(current_user)
    return current_user
