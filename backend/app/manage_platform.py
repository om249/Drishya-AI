"""Grant or revoke operator access from an authorized deployment console."""

from argparse import ArgumentParser

from sqlalchemy import select

from app.database.connection import SessionLocal
from app.models.platform import PlatformAudit, PlatformOperator
from app.models.user import User


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["grant", "revoke"])
    parser.add_argument("--email", required=True)
    args = parser.parse_args()
    with SessionLocal.begin() as db:
        user = db.scalar(select(User).where(User.email == args.email.strip().lower()).with_for_update())
        if user is None:
            parser.error("The account must already exist through the verified registration flow.")
        access = db.get(PlatformOperator, user.id)
        if args.action == "grant" and access is None:
            db.add(PlatformOperator(user_id=user.id))
        elif args.action == "revoke" and access is not None:
            db.delete(access)
        else:
            print("Operator access is already in the requested state.")
            return
        db.add(PlatformAudit(action="operator-" + args.action, object_id=user.id))
    print("Operator access updated.")


if __name__ == "__main__":
    main()
