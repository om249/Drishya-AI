# Resume Builder

Open **Resume Builder** from Preparation or **Build a resume** from Career Hub. Start blank or with your account name and email, create a private draft for a saved or imported job description, or review a PDF, DOCX, or UTF-8 resume extraction before creating a draft.

The editor debounces saves. **Save version** records a checkpoint, and **Version history** can download or restore one. The default policy keeps 30 checkpoints per draft. Set the optional backend `RESUME_VERSION_LIMIT` to a value from 5 to 100. A revision mismatch protects edits saved by another tab. Archived resumes can be reopened read-only, duplicated, unarchived or explicitly deleted.

## Implementation

- `resume_drafts` stores the owner, revision, validated contact and section data, formatting, job target snapshot and archive state. `resume_draft_versions` stores bounded checkpoints. PostgreSQL locks the owning draft before comparing revisions and updating history.
- The six templates share the same ordered content. The preview uses local styles and system fonts. Word uses `python-docx` and editable headings, paragraphs, bullets and links. Layout details can vary between Word and the browser.
- **Print / Save PDF** opens the browser print dialog using the same paper content and styles as the preview. Choose **Save as PDF** and disable browser headers and footers if the dialog enables them. Paper sizes are A4 and US Letter. The editor shows a continuous preview, and the browser paginates the output.
- Nova sends the selected description for a writing request after checking it for contact details. The server limits returned edits to existing words and numeric tokens and requires the candidate to review the meaning before applying the suggestion. Compatibility uses the existing resume analyzer and job matcher. The editor excludes the contact section from compatibility requests.
- The **Use this resume** actions upload a private DOCX snapshot through the existing Resume Analyzer route. Analyzer, saved-job matching and interview setup use that snapshot. Later edits require creating a new snapshot if the user wants to use the edited copy.
- Resume and job-document imports use the existing bounded PDF and DOCX readers and accept UTF-8 text. The Builder recognizes common section headings. Candidates review and restructure extracted entries. Scanned documents require text recognition before import.

## Local setup

Apply the additive migration with `python -m alembic upgrade head` from `backend` using the project environment. Start the frontend and backend as described in the [README](../README.md). Nova reuses existing provider settings. Editing, imports, version history and exports work without AI credentials.

See the [API reference](API.md) for endpoints and [production guide](PRODUCTION.md#current-product) for unfinished work.
