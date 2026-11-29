from sqlalchemy import UniqueConstraint

from app.models.user import User


def test_user_table_schema() -> None:
    columns = User.__table__.c
    assert User.__tablename__ == "users"
    assert any(
        isinstance(constraint, UniqueConstraint) and tuple(constraint.columns.keys()) == ("email",)
        for constraint in User.__table__.constraints
    )
    assert any(tuple(index.columns.keys()) == ("email",) for index in User.__table__.indexes)
    assert columns.password_hash.nullable is False
