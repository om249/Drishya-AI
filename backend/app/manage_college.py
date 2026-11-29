"""Local provisioning command for a new college workspace."""
import argparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.connection import engine
from app.models.college import Institution, InstitutionMember
from app.models.user import User


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True)
    parser.add_argument("--admin-email", required=True)
    args = parser.parse_args()
    name = args.name.strip()
    if not 3 <= len(name) <= 150:
        parser.error("Institution names must contain between 3 and 150 characters.")
    with Session(engine) as db, db.begin():
        admin_id = db.scalar(select(User.id).where(User.email == args.admin_email.strip().lower()))
        if admin_id is None:
            parser.error("The admin must have a verified Drishya account.")
        institution = Institution(name=name)
        db.add(institution)
        db.flush()
        db.add(InstitutionMember(institution_id=institution.id, user_id=admin_id, role="admin"))
        institution_id = institution.id
    print(f"Created institution {institution_id}.")


if __name__ == "__main__":
    main()
