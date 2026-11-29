import re

EMAIL = re.compile(r"(?i)\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b")
PHONE = re.compile(r"(?<!\w)(?:\+?\d[\d ().-]{7,}\d)(?!\w)")
URL = re.compile(r"(?i)\b(?:https?://|www\.)[^\s<>]+")


def redact_contact(text: str) -> str:
    text = EMAIL.sub("[email omitted]", text)
    text = PHONE.sub("[number omitted]", text)
    return URL.sub("[link omitted]", text)
