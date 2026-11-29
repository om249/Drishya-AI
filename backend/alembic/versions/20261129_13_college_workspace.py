"""Add institution memberships, invitations and placement assignments."""

from alembic import op
import sqlalchemy as sa

revision = "20261129_13"
down_revision = "20261129_12"
branch_labels = None
depends_on = None
ROLE_CHECK = "role IN ('admin', 'coordinator', 'mentor', 'student')"


def id_column():
    return sa.Column("id", sa.Integer(), primary_key=True)


def institution_column():
    return sa.Column("institution_id", sa.Integer(), sa.ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False)


def created(name):
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())


def upgrade() -> None:
    op.create_table("institutions", id_column(), sa.Column("name", sa.String(150), nullable=False))
    op.create_table(
        "institution_members", id_column(), institution_column(),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("department", sa.String(60)), sa.Column("batch", sa.String(60)),
        created("joined_at"), sa.UniqueConstraint("institution_id", "user_id", name="uq_institution_user"),
        sa.CheckConstraint(ROLE_CHECK, name="ck_institution_member_role"),
    )
    op.create_table(
        "institution_invitations", id_column(), institution_column(),
        sa.Column("email", sa.String(320), nullable=False), sa.Column("role", sa.String(20), nullable=False),
        sa.Column("department", sa.String(60)), sa.Column("batch", sa.String(60)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("institution_id", "email", name="uq_institution_invite_email"),
        sa.CheckConstraint(ROLE_CHECK, name="ck_institution_invitation_role"),
    )
    op.create_table(
        "institution_assignments", id_column(), institution_column(),
        sa.Column("title", sa.String(150), nullable=False), sa.Column("instructions", sa.Text(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False), sa.Column("topic", sa.String(100)),
        sa.Column("department", sa.String(60)), sa.Column("batch", sa.String(60)),
        sa.Column("due_at", sa.DateTime(timezone=True)), created("created_at"),
        sa.CheckConstraint("kind IN ('interview', 'assessment')", name="ck_institution_assignment_kind"),
    )
    op.create_table(
        "institution_completions", id_column(),
        sa.Column("assignment_id", sa.Integer(), sa.ForeignKey("institution_assignments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("member_id", sa.Integer(), sa.ForeignKey("institution_members.id", ondelete="CASCADE"), nullable=False),
        created("completed_at"), sa.UniqueConstraint("assignment_id", "member_id", name="uq_institution_assignment_member"),
    )
    op.create_table(
        "institution_announcements", id_column(), institution_column(),
        sa.Column("title", sa.String(150), nullable=False), sa.Column("message", sa.Text(), nullable=False),
        created("created_at"),
    )
    for table, columns in {
        "institution_members": ("institution_id", "user_id"),
        "institution_invitations": ("institution_id", "email"),
        "institution_assignments": ("institution_id",),
        "institution_completions": ("assignment_id", "member_id"),
        "institution_announcements": ("institution_id",),
    }.items():
        for column in columns:
            op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade() -> None:
    for table in ("institution_completions", "institution_assignments", "institution_announcements",
                  "institution_invitations", "institution_members", "institutions"):
        op.drop_table(table)
