from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe
from typing import Annotated, Literal

import dns.exception
import dns.resolver
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import CurrentUser
from app.api.routes.college import DbSession, ensure_member
from app.models.college import Institution, InstitutionAudit, InstitutionMember
from app.models.user import User

router = APIRouter(prefix="/college", tags=["Institution Registration"])
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
InstitutionType = Literal["college", "university", "training-institute"]
MAX_WORKSPACES = 3
ATTEMPT_INTERVAL = timedelta(seconds=60)
DOMAIN_RECORD_PREFIX = "_drishya."


class InstitutionRegistration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ShortText
    institution_type: InstitutionType
    website: Annotated[HttpUrl, Field(max_length=400)] | None = None
    official_email: EmailStr
    phone: OptionalText = ""
    country: ShortText
    state: OptionalText = ""
    city: OptionalText = ""
    address: OptionalText = ""
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1200)] = ""
    representative: ShortText
    designation: ShortText


def normalized_name(name: str) -> str:
    return " ".join(name.casefold().split())


def verification_data(org: Institution, email: str) -> dict:
    host = org.verification_host
    can_verify = bool(host and org.profile and org.profile["official_email"].casefold() == email and org.dns_token)
    return {
        "status": org.trust_status,
        "domain": org.verified_domain,
        "record": {"name": DOMAIN_RECORD_PREFIX + host, "type": "TXT", "value": org.dns_token}
        if can_verify and org.trust_status == "unverified" else None,
    }


@router.post("/registration", status_code=201)
def register_institution(payload: InstitutionRegistration, user: CurrentUser, db: DbSession):
    # The account email already went through the site's verification flow.
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    count = db.scalar(select(func.count()).select_from(Institution).where(Institution.registered_by == user.id))
    if count >= MAX_WORKSPACES:
        raise HTTPException(429, "This account has reached the self-registration limit.")
    website = payload.website
    official_email = str(payload.official_email).casefold()
    email_domain = official_email.rsplit("@", 1)[-1].encode("idna").decode("ascii")
    host = (website.host or "").removeprefix("www.").casefold() if website else None
    if website and (website.username or website.password):
        raise HTTPException(422, "Enter an institutional website without credentials.")
    if not host or host != email_domain or official_email != user.email.casefold() or len(host) > 240:
        host = None
    if host and db.scalar(select(Institution.id).where(Institution.verified_domain == host)):
        raise HTTPException(409, "An institution already verified this domain. Contact its administrator.")
    org = Institution(
        name=payload.name, registered_by=user.id, registration_name=normalized_name(payload.name),
        trust_status="unverified", profile=payload.model_dump(mode="json"), verification_host=host,
        dns_token="drishya-verification=" + token_urlsafe(24) if host else None,
    )
    try:
        db.add(org)
        db.flush()
        db.add_all([
            InstitutionMember(institution_id=org.id, user_id=user.id, role="admin"),
            InstitutionAudit(institution_id=org.id, actor_id=user.id, action="registered"),
        ])
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "A workspace with this name already exists under your account.") from error
    return {"id": org.id, "name": org.name, "role": "admin", "trust_status": org.trust_status}


@router.get("/{institution_id}/verification")
def get_verification(institution_id: int, user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, user.id, "admin")
    return verification_data(db.get(Institution, institution_id), user.email.casefold())


def dns_has_token(host: str, expected: str) -> bool:
    try:
        records = dns.resolver.resolve(DOMAIN_RECORD_PREFIX + host + ".", "TXT", lifetime=4, search=False)
        return any(b"".join(record.strings) == expected.encode("ascii") for record in records)
    except (dns.resolver.NoAnswer, dns.resolver.NXDOMAIN):
        return False
    except dns.exception.DNSException as error:
        raise HTTPException(503, "DNS is temporarily unavailable. Try again in a minute.") from error


@router.post("/{institution_id}/verification")
def verify_institution(institution_id: int, user: CurrentUser, db: DbSession):
    ensure_member(db, institution_id, user.id, "admin")
    org = db.scalar(select(Institution).where(Institution.id == institution_id).with_for_update())
    email, actor = user.email.casefold(), user.id
    result = verification_data(org, email)
    if org.trust_status == "domain-verified":
        return result
    if not result["record"]:
        raise HTTPException(409, "Verification requires an official website and the same verified institution email on your account.")
    now = datetime.now(timezone.utc)
    if org.verification_attempt_at and now - org.verification_attempt_at.replace(tzinfo=timezone.utc) < ATTEMPT_INTERVAL:
        raise HTTPException(429, "Wait one minute before checking DNS again.")
    host, token = org.verification_host, org.dns_token
    org.verification_attempt_at = now
    db.commit()
    if not dns_has_token(host, token):
        raise HTTPException(422, "The expected TXT record was not found. Confirm the record and allow time for DNS propagation.")
    ensure_member(db, institution_id, actor, "admin")
    org = db.scalar(select(Institution).where(Institution.id == institution_id).with_for_update().execution_options(populate_existing=True))
    if org.trust_status == "domain-verified":
        return verification_data(org, email)
    if org.dns_token != token or org.verification_host != host:
        raise HTTPException(409, "The verification challenge changed. Reload verification details.")
    org.verified_domain, org.trust_status, org.dns_token = host, "domain-verified", None
    db.add(InstitutionAudit(institution_id=org.id, actor_id=actor, action="domain-verified"))
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Another workspace has already verified this domain.") from error
    return verification_data(org, email)
