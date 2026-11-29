from datetime import datetime

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Float,
    Index,
    String,
    JSON,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class ResumeJobMatch(Base):
    __tablename__ = "resume_job_matches"

    __table_args__ = (
        UniqueConstraint(
            "resume_id",
            "job_description_id",
            name="uq_resume_job_match_pair",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    resume_id: Mapped[int] = mapped_column(
        ForeignKey("resume_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    job_description_id: Mapped[int] = mapped_column(
        ForeignKey("job_descriptions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    report_json: Mapped[dict] = mapped_column(
        JSON,
        nullable=False,
    )

    matched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

class ResumeMatchSnapshot(Base):
    __tablename__ = "resume_match_snapshots"
    __table_args__ = (Index("ix_match_snapshots_user_date", "user_id", "matched_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    match_id: Mapped[int] = mapped_column(ForeignKey("resume_job_matches.id", ondelete="CASCADE"), index=True)
    job_title: Mapped[str] = mapped_column(String(150))
    score: Mapped[float | None] = mapped_column(Float)
    matched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
