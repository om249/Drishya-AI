"""Add interview delivery mode and optional source documents."""

import sqlalchemy as sa
from alembic import op

revision = "20261129_11"
down_revision = "20261120_10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("interviews", sa.Column("mode", sa.String(10), nullable=False, server_default="written"))
    for column, table in (("resume_id", "resume_profiles"), ("job_description_id", "job_descriptions")):
        op.add_column("interviews", sa.Column(column, sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_interviews_{column}", "interviews", table, [column], ["id"], ondelete="SET NULL")
        op.create_index(f"ix_interviews_{column}", "interviews", [column])


def downgrade() -> None:
    for column in ("resume_id", "job_description_id"):
        op.drop_index(f"ix_interviews_{column}", table_name="interviews")
        op.drop_constraint(f"fk_interviews_{column}", "interviews", type_="foreignkey")
        op.drop_column("interviews", column)
    op.drop_column("interviews", "mode")
