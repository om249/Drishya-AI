from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import AwareDatetime, BaseModel, EmailStr, StringConstraints, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser
from app.database.connection import get_db
from app.models.college import (
    Institution, InstitutionAnnouncement, InstitutionAssignment, InstitutionCompletion,
    InstitutionInvitation, InstitutionMember,
)
from app.models.interview import Interview
from app.models.practice import AssessmentAttempt
from app.models.user import User
from app.services.practice_catalog import ASSESSMENT_TOPICS

router = APIRouter(prefix="/college", tags=["College Workspace"])
DbSession = Annotated[Session, Depends(get_db)]
GroupName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=150)]
Instruction = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=2000)]
Topic = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class InviteRequest(BaseModel):
    email: EmailStr
    role: Literal["coordinator", "mentor", "student"]
    department: GroupName | None = None
    batch: GroupName | None = None


class AssignmentRequest(BaseModel):
    title: Title
    instructions: Instruction
    kind: Literal["interview", "assessment"]
    topic: Topic | None = None
    department: GroupName | None = None
    batch: GroupName | None = None
    due_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def validate_topic(self):
        if self.kind == "assessment" and self.topic is not None and self.topic not in ASSESSMENT_TOPICS:
            raise ValueError("Choose a supported assessment topic")
        if self.due_at and self.due_at <= datetime.now(timezone.utc):
            raise ValueError("Choose a future due date")
        return self


class AnnouncementRequest(BaseModel):
    title: Title
    message: Instruction


def ensure_member(db: Session, institution_id: int, user_id: int, *roles: str, lock: bool = False) -> InstitutionMember:
    query = select(InstitutionMember).where(
        InstitutionMember.institution_id == institution_id, InstitutionMember.user_id == user_id,
    )
    member = db.scalar(query.with_for_update() if lock else query)
    if member is None:
        raise HTTPException(status_code=404, detail="Institution not found.")
    if roles and member.role not in roles:
        raise HTTPException(status_code=403, detail="Your institution role does not allow this action.")
    return member


def visible_to(assignment: InstitutionAssignment, member: InstitutionMember) -> bool:
    return (assignment.department is None or assignment.department == member.department) and (
        assignment.batch is None or assignment.batch == member.batch
    )


@router.get("")
def list_institutions(current_user: CurrentUser, db: DbSession):
    members = db.execute(select(Institution, InstitutionMember).join(
        InstitutionMember, InstitutionMember.institution_id == Institution.id,
    ).where(InstitutionMember.user_id == current_user.id).order_by(Institution.name))
    invites = db.execute(select(Institution, InstitutionInvitation).join(
        InstitutionInvitation, InstitutionInvitation.institution_id == Institution.id,
    ).where(
        InstitutionInvitation.email == current_user.email.lower(),
        InstitutionInvitation.expires_at > datetime.now(timezone.utc),
    ).order_by(Institution.name))
    return {
        "institutions": [dict(id=org.id, name=org.name, role=member.role, department=member.department, batch=member.batch, trust_status=org.trust_status) for org, member in members],
        "invitations": [dict(id=invite.id, institution=org.name, role=invite.role, expires_at=invite.expires_at) for org, invite in invites],
    }


@router.post("/invitations/{invite_id}/accept")
def accept_invitation(invite_id: int, current_user: CurrentUser, db: DbSession):
    invite = db.scalar(select(InstitutionInvitation).where(
        InstitutionInvitation.id == invite_id, InstitutionInvitation.email == current_user.email.lower(),
        InstitutionInvitation.expires_at > datetime.now(timezone.utc),
    ).with_for_update())
    if invite is None:
        raise HTTPException(status_code=404, detail="Active invitation not found.")
    member = db.scalar(select(InstitutionMember).where(
        InstitutionMember.institution_id == invite.institution_id, InstitutionMember.user_id == current_user.id,
    ))
    if member is None:
        db.add(InstitutionMember(
            institution_id=invite.institution_id, user_id=current_user.id, role=invite.role,
            department=invite.department, batch=invite.batch,
        ))
    institution_id = invite.institution_id
    db.delete(invite)
    db.commit()
    return {"institution_id": institution_id}


@router.post("/{institution_id}/invitations", status_code=201)
def create_invitation(institution_id: int, payload: InviteRequest, current_user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, current_user.id, "admin")
    institution = db.scalar(select(Institution).where(Institution.id == institution_id).with_for_update())
    if institution.trust_status == "unverified":
        raise HTTPException(403, "Verify the institution domain before inviting members.")
    email = str(payload.email).lower()
    already_member = db.scalar(select(InstitutionMember.id).join(User, User.id == InstitutionMember.user_id).where(
        InstitutionMember.institution_id == institution_id, User.email == email,
    ))
    if already_member:
        raise HTTPException(status_code=409, detail="This account already belongs to the institution.")
    invite = db.scalar(select(InstitutionInvitation).where(
        InstitutionInvitation.institution_id == institution_id, InstitutionInvitation.email == email,
    ).with_for_update())
    if invite is None:
        invite = InstitutionInvitation(institution_id=institution_id, email=email)
        db.add(invite)
    invite.role, invite.department, invite.batch = payload.role, payload.department, payload.batch
    invite.expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    db.commit()
    return {"id": invite.id, "expires_at": invite.expires_at}


@router.delete("/{institution_id}/invitations/{invite_id}", status_code=204)
def revoke_invitation(institution_id: int, invite_id: int, current_user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, current_user.id, "admin")
    invite = db.scalar(select(InstitutionInvitation).where(
        InstitutionInvitation.institution_id == institution_id, InstitutionInvitation.id == invite_id,
    ).with_for_update())
    if invite is None:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    db.delete(invite)
    db.commit()
    return Response(status_code=204)


@router.get("/{institution_id}")
def workspace(institution_id: int, current_user: CurrentUser, db: DbSession):
    member = ensure_member(db, institution_id, current_user.id)
    org = db.get(Institution, institution_id)
    announcements = db.scalars(select(InstitutionAnnouncement).where(
        InstitutionAnnouncement.institution_id == institution_id,
    ).order_by(InstitutionAnnouncement.id.desc()).limit(30)).all()
    query = select(InstitutionAssignment).where(InstitutionAssignment.institution_id == institution_id)
    if member.role == "student":
        query = query.where(
            or_(InstitutionAssignment.department.is_(None), InstitutionAssignment.department == member.department),
            or_(InstitutionAssignment.batch.is_(None), InstitutionAssignment.batch == member.batch),
        )
    assignments = db.scalars(query.order_by(InstitutionAssignment.id.desc()).limit(40)).all()
    assigned_ids = [item.id for item in assignments]
    completed = {
        item.assignment_id: item.completed_at
        for item in db.scalars(select(InstitutionCompletion).where(
            InstitutionCompletion.member_id == member.id, InstitutionCompletion.assignment_id.in_(assigned_ids),
        ))
    } if member.role == "student" else {}

    invite_rows = []
    if member.role == "admin":
        invites = db.scalars(select(InstitutionInvitation).where(
            InstitutionInvitation.institution_id == institution_id,
            InstitutionInvitation.expires_at > datetime.now(timezone.utc),
        ).order_by(InstitutionInvitation.id.desc()).limit(50))
        invite_rows = [
            dict(id=item.id, email=item.email, role=item.role, department=item.department, batch=item.batch, expires_at=item.expires_at)
            for item in invites
        ]

    reports = {}
    if member.role != "student":
        groups = db.execute(select(InstitutionMember.department, InstitutionMember.batch, func.count()).where(
            InstitutionMember.institution_id == institution_id, InstitutionMember.role == "student",
        ).group_by(InstitutionMember.department, InstitutionMember.batch)).all()
        totals = dict(db.execute(select(InstitutionCompletion.assignment_id, func.count()).join(
            InstitutionMember, InstitutionMember.id == InstitutionCompletion.member_id,
        ).where(
            InstitutionCompletion.assignment_id.in_(assigned_ids), InstitutionMember.institution_id == institution_id,
            InstitutionMember.role == "student",
        ).group_by(InstitutionCompletion.assignment_id)).all())
        for assignment in assignments:
            eligible = sum(count for department, batch, count in groups
                if (assignment.department is None or assignment.department == department)
                and (assignment.batch is None or assignment.batch == batch))
            reports[assignment.id] = {"eligible": eligible, "completed": totals.get(assignment.id, 0)} if eligible >= 3 else None

    return {
        "name": org.name, "role": member.role, "department": member.department, "batch": member.batch,
        "assignments": [
            dict(id=item.id, title=item.title, instructions=item.instructions, kind=item.kind,
                 topic=item.topic, department=item.department, batch=item.batch, due_at=item.due_at,
                 created_at=item.created_at, completed_at=completed.get(item.id), report=reports.get(item.id))
            for item in assignments
        ],
        "announcements": [dict(id=item.id, title=item.title, message=item.message, created_at=item.created_at) for item in announcements],
        "invitations": invite_rows,
    }


@router.post("/{institution_id}/assignments", status_code=201)
def create_assignment(institution_id: int, payload: AssignmentRequest, current_user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, current_user.id, "coordinator")
    assignment = InstitutionAssignment(institution_id=institution_id, **payload.model_dump())
    db.add(assignment)
    db.commit()
    return {"id": assignment.id}


@router.post("/{institution_id}/assignments/{assignment_id}/complete")
def complete_assignment(institution_id: int, assignment_id: int, current_user: CurrentUser, db: DbSession):
    member = ensure_member(db, institution_id, current_user.id, "student", lock=True)
    assignment = db.scalar(select(InstitutionAssignment).where(
        InstitutionAssignment.id == assignment_id, InstitutionAssignment.institution_id == institution_id,
    ))
    if not assignment or not visible_to(assignment, member):
        raise HTTPException(status_code=404, detail="Assignment not found.")
    completed = db.scalar(select(InstitutionCompletion).where(
        InstitutionCompletion.assignment_id == assignment.id, InstitutionCompletion.member_id == member.id,
    ))
    if completed:
        return {"completed_at": completed.completed_at}
    if assignment.kind == "assessment":
        topic = AssessmentAttempt.topic
        query = select(AssessmentAttempt.selected_answers).where(
            AssessmentAttempt.user_id == current_user.id, AssessmentAttempt.submitted_at >= assignment.created_at,
        )
    else:
        topic = Interview.subject
        query = select(Interview.id).where(
            Interview.user_id == current_user.id, Interview.status == "completed",
            Interview.completed_at >= assignment.created_at,
        )
    if assignment.topic:
        query = query.where(func.lower(topic) == assignment.topic.casefold())
    if assignment.due_at is not None:
        completed_at = AssessmentAttempt.submitted_at if assignment.kind == "assessment" else Interview.completed_at
        query = query.where(completed_at <= assignment.due_at)
    if assignment.kind == "assessment":
        has_evidence = any(
            answers and any(answer is not None for answer in answers)
            for answers in db.scalars(query.order_by(AssessmentAttempt.submitted_at.desc()).limit(100))
        )
    else:
        has_evidence = db.scalar(query.limit(1)) is not None
    if not has_evidence:
        raise HTTPException(status_code=409, detail="Complete matching practice within the assignment window.")
    completed = InstitutionCompletion(assignment_id=assignment.id, member_id=member.id)
    db.add(completed)
    db.commit()
    return {"completed_at": completed.completed_at}


@router.post("/{institution_id}/announcements", status_code=201)
def create_announcement(institution_id: int, payload: AnnouncementRequest, current_user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, current_user.id, "admin", "coordinator")
    notice = InstitutionAnnouncement(institution_id=institution_id, **payload.model_dump())
    db.add(notice)
    db.commit()
    return {"id": notice.id}
