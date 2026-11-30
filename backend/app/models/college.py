from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base

ROLE_CHECK = "role IN ('admin', 'coordinator', 'mentor', 'student')"


class Institution(Base):
    __tablename__ = "institutions"
    __table_args__ = (
        UniqueConstraint("registered_by", "registration_name", name="uq_institution_registration_name"),
        UniqueConstraint("verified_domain", name="uq_institution_verified_domain"),
        CheckConstraint("trust_status IN ('legacy', 'unverified', 'domain-verified')", name="ck_institution_trust"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150))
    registered_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL", name="fk_institution_registered_by"))
    registration_name: Mapped[str | None] = mapped_column(String(450))
    profile: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    trust_status: Mapped[str] = mapped_column(String(20), server_default="legacy")
    verification_host: Mapped[str | None] = mapped_column(String(253))
    verified_domain: Mapped[str | None] = mapped_column(String(253))
    dns_token: Mapped[str | None] = mapped_column(String(80))
    verification_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InstitutionAudit(Base):
    __tablename__ = "institution_audit"
    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InstitutionAcademicGroup(Base):
    __tablename__ = "institution_academic_groups"
    __table_args__ = (
        UniqueConstraint("institution_id", "id", name="uq_academic_group_owner_id"),
        UniqueConstraint("institution_id", "parent_scope", "kind", "name_key", name="uq_academic_group_name"),
        ForeignKeyConstraint(
            ["institution_id", "parent_id"], ["institution_academic_groups.institution_id", "institution_academic_groups.id"],
            name="fk_academic_group_tenant_parent",
        ),
        CheckConstraint("parent_scope = coalesce(parent_id, 0)", name="ck_academic_group_parent_scope"),
        CheckConstraint(
            "kind IN ('department', 'program', 'course', 'year', 'semester', 'batch', 'division', 'cohort')",
            name="ck_academic_group_kind",
        ),
        CheckConstraint("graduation_year BETWEEN 1900 AND 2200", name="ck_academic_group_year"),
        Index("ix_academic_group_tenant_parent", "institution_id", "parent_id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"))
    parent_id: Mapped[int | None] = mapped_column()
    parent_scope: Mapped[int] = mapped_column()
    kind: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(120))
    name_key: Mapped[str] = mapped_column(String(360))
    graduation_year: Mapped[int | None] = mapped_column()
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InstitutionMember(Base):
    __tablename__ = "institution_members"
    __table_args__ = (
        UniqueConstraint("institution_id", "user_id", name="uq_institution_user"),
        CheckConstraint(ROLE_CHECK, name="ck_institution_member_role"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))
    department: Mapped[str | None] = mapped_column(String(60))
    batch: Mapped[str | None] = mapped_column(String(60))
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InstitutionInvitation(Base):
    __tablename__ = "institution_invitations"
    __table_args__ = (
        UniqueConstraint("institution_id", "email", name="uq_institution_invite_email"),
        CheckConstraint(ROLE_CHECK, name="ck_institution_invitation_role"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    role: Mapped[str] = mapped_column(String(20))
    department: Mapped[str | None] = mapped_column(String(60))
    batch: Mapped[str | None] = mapped_column(String(60))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class InstitutionAssignment(Base):
    __tablename__ = "institution_assignments"
    __table_args__ = (CheckConstraint("kind IN ('interview', 'assessment')", name="ck_institution_assignment_kind"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(150))
    instructions: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(20))
    topic: Mapped[str | None] = mapped_column(String(100))
    department: Mapped[str | None] = mapped_column(String(60))
    batch: Mapped[str | None] = mapped_column(String(60))
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InstitutionCompletion(Base):
    __tablename__ = "institution_completions"
    __table_args__ = (UniqueConstraint("assignment_id", "member_id", name="uq_institution_assignment_member"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("institution_assignments.id", ondelete="CASCADE"), index=True)
    member_id: Mapped[int] = mapped_column(ForeignKey("institution_members.id", ondelete="CASCADE"), index=True)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InstitutionAnnouncement(Base):
    __tablename__ = "institution_announcements"
    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(150))
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
