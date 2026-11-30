"""Add self-registration and domain proof without changing existing memberships."""

import sqlalchemy as sa
from alembic import op

revision = "20261130_17"
down_revision = "20261130_16"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("institutions", sa.Column("registered_by", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_institution_registered_by", "institutions", "users", ["registered_by"], ["id"], ondelete="SET NULL")
    op.add_column("institutions", sa.Column("registration_name", sa.String(450), nullable=True))
    op.add_column("institutions", sa.Column("profile", sa.JSON(), nullable=True))
    op.add_column("institutions", sa.Column("trust_status", sa.String(20), server_default="legacy", nullable=False))
    op.add_column("institutions", sa.Column("verification_host", sa.String(253), nullable=True))
    op.add_column("institutions", sa.Column("verified_domain", sa.String(253), nullable=True))
    op.add_column("institutions", sa.Column("dns_token", sa.String(80), nullable=True))
    op.add_column("institutions", sa.Column("verification_attempt_at", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint("uq_institution_registration_name", "institutions", ["registered_by", "registration_name"])
    op.create_unique_constraint("uq_institution_verified_domain", "institutions", ["verified_domain"])
    op.create_check_constraint("ck_institution_trust", "institutions", "trust_status IN ('legacy', 'unverified', 'domain-verified')")
    op.create_table(
        "institution_audit",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("institution_id", sa.Integer(), sa.ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_institution_audit_institution_id", "institution_audit", ["institution_id"])


def downgrade() -> None:
    op.drop_table("institution_audit")
    op.drop_constraint("ck_institution_trust", "institutions", type_="check")
    op.drop_constraint("uq_institution_verified_domain", "institutions", type_="unique")
    op.drop_constraint("uq_institution_registration_name", "institutions", type_="unique")
    op.drop_constraint("fk_institution_registered_by", "institutions", type_="foreignkey")
    for name in ("registration_name", "registered_by", "profile", "trust_status", "verification_host", "verified_domain", "dns_token", "verification_attempt_at"):
        op.drop_column("institutions", name)
