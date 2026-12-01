from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


class Interview(Base):
    __tablename__ = "interviews"
    __table_args__ = (
        UniqueConstraint("user_id", "client_request_id", name="uq_interview_user_request"),
        CheckConstraint("personality IN ('professional', 'technical', 'hr', 'mentor', 'challenging')", name="ck_interview_personality"),
        Index("ix_interviews_user_status_completed", "user_id", "status", "completed_at"),
    )


    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    type: Mapped[str] = mapped_column(String(30), nullable=False)
    role: Mapped[str] = mapped_column(String(100), nullable=False)
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    difficulty: Mapped[str] = mapped_column(String(30), nullable=False)
    client_request_id: Mapped[str | None] = mapped_column(String(36))
    mode: Mapped[str] = mapped_column(String(10), server_default="written", default="written")
    personality: Mapped[str] = mapped_column(String(24), server_default="professional", default="professional")
    resume_id: Mapped[int | None] = mapped_column(ForeignKey("resume_profiles.id", ondelete="SET NULL"), index=True)
    job_description_id: Mapped[int | None] = mapped_column(ForeignKey("job_descriptions.id", ondelete="SET NULL"), index=True)

    # Batch 4: personalized session settings
    experience_level: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="fresher",
        server_default=text("'fresher'"),
    )
    target_company: Mapped[str | None] = mapped_column(
        String(120),
        nullable=True,
    )
    focus_areas: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    question_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=5,
        server_default=text("5"),
    )

    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="created",
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    overall_score: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    user: Mapped["User"] = relationship(back_populates="interviews")
