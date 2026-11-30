import re
from io import BytesIO

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.shared import Inches, Pt, RGBColor

from app.schemas.resume_builder import ResumeContent, Section, Entry

DEFAULT_SECTIONS = {
    "summary": "Summary",
    "objective": "Objective",
    "education": "Education",
    "experience": "Experience",
    "internships": "Internships",
    "projects": "Projects",
    "technical-skills": "Technical Skills",
    "additional-skills": "Additional Skills",
    "certifications": "Certifications",
    "achievements": "Achievements",
    "custom": "Additional Information",
}

# Export colors are independent of the workspace theme.
TEMPLATES = {
    "classic": ("Arial", "222222", 24, False, False),
    "modern": ("Calibri", "174E6B", 29, False, True),
    "executive": ("Georgia", "542D3D", 27, True, True),
    "minimalist": ("Calibri", "414141", 26, False, False),
    "technical": ("Consolas", "205842", 23, False, False),
    "contemporary": ("Arial", "3C3981", 30, True, False),
}


def standard_sections() -> list[Section]:
    return [
        Section(id=kind, kind=kind, title=DEFAULT_SECTIONS[kind], entries=[Entry()])
        for kind in ("summary", "experience", "education", "projects", "technical-skills")
    ]


def draft_text(content: ResumeContent) -> str:
    # Contact fields are intentionally excluded from AI preparation.
    paragraphs = []
    for section in content.sections:
        if section.hidden:
            continue
        lines = [
            text
            for entry in section.entries
            for text in (entry.title, entry.organization, entry.dates, entry.location, entry.text, *entry.bullets)
            if text
        ]
        if lines:
            paragraphs.extend((section.title, *lines))
    return "\n".join(paragraphs)


def import_content(raw: str) -> ResumeContent:
    aliases = {title.casefold(): kind for kind, title in DEFAULT_SECTIONS.items()}
    aliases.update({"work experience": "experience", "skills": "technical-skills", "professional summary": "summary"})
    blocks = {"custom": []}
    kind = "custom"
    for line in raw.splitlines():
        cleaned = line.strip()
        if not cleaned:
            continue
        heading = aliases.get(cleaned.casefold().rstrip(":"))
        if heading:
            kind = heading
            blocks.setdefault(kind, [])
        else:
            blocks[kind].append(cleaned)
    sections = []
    for kind, lines in blocks.items():
        if not lines:
            continue
        combined = "\n".join(lines)
        entries = []
        while combined:
            end = len(combined) if len(combined) <= 2400 else combined.rfind("\n", 0, 2400)
            if end < 1800 and len(combined) > 2400:
                end = 2400
            entries.append(Entry(text=combined[:end]))
            combined = combined[end:].lstrip("\n")
        title = "Imported details" if kind == "custom" else DEFAULT_SECTIONS[kind]
        sections.append(Section(id=kind, kind=kind, title=title, entries=entries))
    return ResumeContent(sections=sections)


def clean_import(raw: str) -> str:
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", raw).strip()


def add_link(paragraph, label: str, url: str) -> None:
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), paragraph.part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
    run = OxmlElement("w:r")
    props = OxmlElement("w:rPr")
    style = OxmlElement("w:rStyle")
    style.set(qn("w:val"), "Hyperlink")
    props.append(style)
    run.append(props)
    text = OxmlElement("w:t")
    text.text = label
    run.append(text)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def render_docx(content: ResumeContent) -> bytes:
    document = Document()
    settings = content.formatting
    font, accent, title_size, centered, ruled = TEMPLATES[settings.template]
    page = document.sections[0]
    page.page_width, page.page_height = (
        (Inches(8.27), Inches(11.69)) if settings.paper == "A4" else (Inches(8.5), Inches(11))
    )
    page.left_margin = page.right_margin = page.top_margin = page.bottom_margin = Inches(settings.margin)
    color = RGBColor.from_string(accent)
    for key in ("Normal", "Title", "Subtitle", "Heading 1", "Heading 2", "List Bullet"):
        style = document.styles[key]
        style.font.name = font
        style.font.size = Pt(settings.font_size)
        style.font.color.rgb = color if key != "Normal" and key != "List Bullet" else RGBColor.from_string("222222")
        style.paragraph_format.line_spacing = settings.line_height
        style.paragraph_format.space_after = Pt(4)
    title = document.styles["Title"]
    title.font.size = Pt(title_size)
    title.font.bold = True
    document.styles["Heading 1"].font.size = Pt(settings.font_size + 2)
    if ruled:
        props = document.styles["Heading 1"].element.get_or_add_pPr()
        borders = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        for key, value in {"val": "single", "sz": "4", "color": accent}.items():
            bottom.set(qn("w:" + key), value)
        borders.append(bottom)
        props.append(borders)
    if "Hyperlink" not in document.styles:
        link_style = document.styles.add_style("Hyperlink", WD_STYLE_TYPE.CHARACTER)
        link_style.font.color.rgb = color
        link_style.font.underline = True

    contact = content.contact
    rows = [(contact.name, "Title"), (contact.headline, "Subtitle")]
    rows.append((" · ".join(filter(None, [contact.email, contact.phone, contact.location])), "Normal"))
    for line, style_name in rows:
        if line:
            paragraph = document.add_paragraph(line, style=style_name)
            if centered:
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if contact.links:
        paragraph = document.add_paragraph()
        if centered:
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        for index, link in enumerate(contact.links):
            if index:
                paragraph.add_run(" · ")
            add_link(paragraph, link.label or str(link.url), str(link.url))
    for section in content.sections:
        if section.hidden or not any(any(entry.model_dump().values()) for entry in section.entries):
            continue
        document.add_heading(section.title, level=1)
        for entry in section.entries:
            heading = " · ".join(filter(None, [entry.title, entry.organization]))
            if heading:
                document.add_heading(heading, level=2)
            metadata = " · ".join(filter(None, [entry.dates, entry.location]))
            if metadata:
                document.add_paragraph(metadata)
            for line in entry.text.splitlines():
                if line.strip():
                    document.add_paragraph(line)
            for bullet in filter(None, entry.bullets):
                document.add_paragraph(bullet, style="List Bullet")
    output = BytesIO()
    document.save(output)
    return output.getvalue()
