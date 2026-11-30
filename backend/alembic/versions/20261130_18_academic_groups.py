"""Add tenant-scoped academic groups with preserved archive history."""

from alembic import op
import sqlalchemy as sa

revision = "20261130_18"
down_revision = "20261130_17"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "institution_academic_groups",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("institution_id", sa.Integer(), sa.ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("parent_id", sa.Integer()),
        sa.Column("parent_scope", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("name_key", sa.String(360), nullable=False),
        sa.Column("graduation_year", sa.Integer()),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("institution_id", "id", name="uq_academic_group_owner_id"),
        sa.UniqueConstraint("institution_id", "parent_scope", "kind", "name_key", name="uq_academic_group_name"),
        sa.ForeignKeyConstraint(
            ["institution_id", "parent_id"], ["institution_academic_groups.institution_id", "institution_academic_groups.id"],
            name="fk_academic_group_tenant_parent",
        ),
        sa.CheckConstraint("parent_scope = coalesce(parent_id, 0)", name="ck_academic_group_parent_scope"),
        sa.CheckConstraint(
            "kind IN ('department', 'program', 'course', 'year', 'semester', 'batch', 'division', 'cohort')",
            name="ck_academic_group_kind",
        ),
        sa.CheckConstraint("graduation_year BETWEEN 1900 AND 2200", name="ck_academic_group_year"),
    )
    op.create_index("ix_academic_group_tenant_parent", "institution_academic_groups", ["institution_id", "parent_id"])


def downgrade() -> None:
    op.drop_table("institution_academic_groups")
