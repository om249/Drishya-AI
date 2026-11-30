from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, StringConstraints, field_validator, model_validator

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2400)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Template = Literal["classic", "modern", "executive", "minimalist", "technical", "contemporary"]
SectionKind = Literal[
    "summary", "objective", "education", "experience", "internships", "projects",
    "technical-skills", "additional-skills", "certifications", "achievements", "custom",
]


class BuilderModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Link(BuilderModel):
    label: ShortText = ""
    url: Annotated[HttpUrl, Field(max_length=400)]

    @field_validator("url")
    @classmethod
    def disallow_credentials(cls, url: HttpUrl) -> HttpUrl:
        if url.username or url.password:
            raise ValueError("Remove credentials from the link.")
        return url


class Contact(BuilderModel):
    name: ShortText = ""
    headline: ShortText = ""
    email: ShortText = ""
    phone: ShortText = ""
    location: ShortText = ""
    links: list[Link] = Field(default_factory=list, max_length=8)


class Entry(BuilderModel):
    title: ShortText = ""
    organization: ShortText = ""
    dates: ShortText = ""
    location: ShortText = ""
    text: LongText = ""
    bullets: list[LongText] = Field(default_factory=list, max_length=12)


class Section(BuilderModel):
    id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
    kind: SectionKind
    title: Title
    hidden: bool = False
    entries: list[Entry] = Field(default_factory=list, max_length=20)


class Formatting(BuilderModel):
    template: Template = "classic"
    paper: Literal["A4", "Letter"] = "A4"
    font_size: float = Field(default=10.5, ge=9, le=14)
    line_height: float = Field(default=1.25, ge=1.05, le=1.8)
    margin: float = Field(default=0.7, ge=0.45, le=1.1)


class ResumeContent(BuilderModel):
    contact: Contact = Field(default_factory=Contact)
    sections: list[Section] = Field(default_factory=list, max_length=24)
    formatting: Formatting = Field(default_factory=Formatting)

    @model_validator(mode="after")
    def validate_content(self):
        if len({section.id for section in self.sections}) != len(self.sections):
            raise ValueError("Section IDs must be unique.")
        serialized = self.model_dump_json()
        if len(serialized) > 100_000:
            raise ValueError("Resume content is too long.")
        if any(
            (ord(character) < 32 and character not in "\t\n\r")
            or ord(character) in {0xFFFE, 0xFFFF}
            for value in _strings(self.model_dump(mode="json")) for character in value
        ):
            raise ValueError("Resume contains unsupported control characters.")
        return self


def _strings(value):
    if isinstance(value, str):
        yield from value
    elif isinstance(value, dict):
        for item in value.values():
            yield from _strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from _strings(item)


class JobTarget(BuilderModel):
    title: ShortText = ""
    company: ShortText = ""
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30000)]


class DraftCreate(BuilderModel):
    title: Title
    seed_profile: bool = False
    job_id: int | None = Field(default=None, gt=0)
    job: JobTarget | None = None
    content: ResumeContent | None = None

    @model_validator(mode="after")
    def validate_job(self):
        if self.job_id and self.job:
            raise ValueError("Choose a saved job or enter a job description.")
        if self.job and len(self.job.description) < 30:
            raise ValueError("Enter at least 30 characters of job description.")
        return self


class DraftUpdate(BuilderModel):
    revision: int = Field(ge=1)
    title: Title
    content: ResumeContent
    checkpoint: bool = False


class Revision(BuilderModel):
    revision: int = Field(ge=1)


class WritingRequest(BuilderModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=12, max_length=900)]
    intent: Literal["clarity", "concise", "active"]


class WritingResult(BuilderModel):
    suggestion: LongText
