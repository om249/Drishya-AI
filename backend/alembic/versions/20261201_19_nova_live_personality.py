"""Persist interviewer style and cached question clarification."""

import sqlalchemy as sa
from alembic import op

revision = "20261201_19"
down_revision = "20261130_18"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("interviews", sa.Column("personality", sa.String(24), nullable=False, server_default="professional"))
    op.add_column("questions", sa.Column("clarification", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_interview_personality", "interviews",
        "personality IN ('professional', 'technical', 'hr', 'mentor', 'challenging')",
    )


def downgrade() -> None:
    op.drop_column("questions", "clarification")
    op.drop_constraint("ck_interview_personality", "interviews", type_="check")
    op.drop_column("interviews", "personality")
