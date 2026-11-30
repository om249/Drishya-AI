from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import CurrentUser
from app.api.routes.college import DbSession, ensure_member
from app.api.routes.institution_registration import normalized_name
from app.models.college import Institution, InstitutionAcademicGroup, InstitutionAudit

router = APIRouter(prefix="/college", tags=["Institution Academics"])
GroupName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
GroupKind = Literal["department", "program", "course", "year", "semester", "batch", "division", "cohort"]
PARENTS = {
    "department": set(),
    "program": {"department"},
    "course": {"program", "department"},
    "year": set(),
    "semester": {"year", "program", "course"},
    "batch": {"year", "program", "course"},
    "division": {"semester", "batch", "cohort"},
    "cohort": {"year", "program", "course"},
}


class GroupCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: GroupName
    kind: GroupKind
    parent_id: int | None = Field(default=None, gt=0)
    graduation_year: int | None = Field(default=None, ge=1900, le=2200)


class GroupUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: GroupName
    archived: bool
    graduation_year: int | None = Field(default=None, ge=1900, le=2200)


def group_data(group: InstitutionAcademicGroup) -> dict:
    return {
        "id": group.id, "kind": group.kind, "name": group.name, "parent_id": group.parent_id,
        "graduation_year": group.graduation_year, "archived_at": group.archived_at,
    }


def own_group(db: DbSession, institution_id: int, group_id: int) -> InstitutionAcademicGroup:
    group = db.scalar(select(InstitutionAcademicGroup).where(
        InstitutionAcademicGroup.id == group_id, InstitutionAcademicGroup.institution_id == institution_id,
    ))
    if group is None:
        raise HTTPException(404, "Academic group not found.")
    return group


def lock_organization(db: DbSession, institution_id: int) -> None:
    db.execute(select(Institution.id).where(Institution.id == institution_id).with_for_update())


def save_group(db: DbSession, group: InstitutionAcademicGroup, actor_id: int, action: str) -> dict:
    db.add(InstitutionAudit(institution_id=group.institution_id, actor_id=actor_id, action=action))
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "An academic group of this type and name already exists under this parent.") from error
    return group_data(group)


@router.get("/{institution_id}/academic-groups")
def list_groups(institution_id: int, user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, user.id, "admin")
    return [group_data(group) for group in db.scalars(select(InstitutionAcademicGroup).where(
        InstitutionAcademicGroup.institution_id == institution_id,
    ).order_by(InstitutionAcademicGroup.archived_at.is_not(None), InstitutionAcademicGroup.kind, InstitutionAcademicGroup.name))]


@router.post("/{institution_id}/academic-groups", status_code=201)
def create_group(institution_id: int, payload: GroupCreate, user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, user.id, "admin")
    lock_organization(db, institution_id)
    if payload.parent_id:
        parent = own_group(db, institution_id, payload.parent_id)
        if parent.archived_at or parent.kind not in PARENTS[payload.kind]:
            raise HTTPException(422, "Select an active parent group with a compatible type.")
    group = InstitutionAcademicGroup(
        institution_id=institution_id, kind=payload.kind, name=payload.name,
        name_key=normalized_name(payload.name), parent_id=payload.parent_id,
        parent_scope=payload.parent_id or 0, graduation_year=payload.graduation_year,
    )
    db.add(group)
    return save_group(db, group, user.id, "academic-group-created")


@router.put("/{institution_id}/academic-groups/{group_id}")
def update_group(institution_id: int, group_id: int, payload: GroupUpdate, user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, user.id, "admin")
    lock_organization(db, institution_id)
    group = own_group(db, institution_id, group_id)
    action = "academic-group-updated"
    if payload.archived and group.archived_at is None:
        active_child = db.scalar(select(InstitutionAcademicGroup.id).where(
            InstitutionAcademicGroup.institution_id == institution_id,
            InstitutionAcademicGroup.parent_id == group.id, InstitutionAcademicGroup.archived_at.is_(None),
        ).limit(1))
        if active_child:
            raise HTTPException(409, "Archive the active child groups first.")
        group.archived_at = datetime.now(timezone.utc)
        action = "academic-group-archived"
    if not payload.archived and group.archived_at is not None:
        if group.parent_id and own_group(db, institution_id, group.parent_id).archived_at:
            raise HTTPException(409, "Restore the parent group first.")
        group.archived_at = None
        action = "academic-group-restored"
    group.name, group.name_key, group.graduation_year = (
        payload.name, normalized_name(payload.name), payload.graduation_year,
    )
    return save_group(db, group, user.id, action)
