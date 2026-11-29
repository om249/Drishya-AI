"""Add interview creation idempotency and resume match score history."""

from alembic import op
import sqlalchemy as sa

revision = "20261129_15"
down_revision = "20261129_14"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("interviews", sa.Column("client_request_id", sa.String(36)))
    op.create_unique_constraint("uq_interview_user_request", "interviews", ["user_id", "client_request_id"])
    op.create_index("ix_interviews_user_status_completed", "interviews", ["user_id", "status", "completed_at"])
    op.create_table(
        "resume_match_snapshots",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("match_id", sa.Integer(), sa.ForeignKey("resume_job_matches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("job_title", sa.String(150), nullable=False),
        sa.Column("score", sa.Float()),
        sa.Column("matched_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_match_snapshots_user_date", "resume_match_snapshots", ["user_id", "matched_at"])
    op.create_index("ix_resume_match_snapshots_match_id", "resume_match_snapshots", ["match_id"])
    op.execute("""
        INSERT INTO resume_match_snapshots (user_id, match_id, job_title, score, matched_at)
        SELECT m.user_id, m.id, j.title,
               CASE WHEN json_typeof(m.report_json -> 'match_score') = 'number'
                    THEN CAST(m.report_json ->> 'match_score' AS double precision)
                    ELSE NULL END,
               m.matched_at
        FROM resume_job_matches AS m
        JOIN job_descriptions AS j ON j.id = m.job_description_id AND j.user_id = m.user_id
        JOIN resume_profiles AS r ON r.id = m.resume_id AND r.user_id = m.user_id
    """)


def downgrade() -> None:
    op.drop_table("resume_match_snapshots")
    op.drop_index("ix_interviews_user_status_completed", table_name="interviews")
    op.drop_constraint("uq_interview_user_request", "interviews", type_="unique")
    op.drop_column("interviews", "client_request_id")
