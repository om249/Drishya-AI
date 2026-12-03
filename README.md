# Drishya

Drishya is a free interview and career practice workspace. Nova tailors written, voice, and video interviews to a candidate’s target role and gives feedback on submitted answers. Drishya also includes resume compatibility reports, career plans, coding practice, timed assessments, roadmaps, an application tracker, and institution-scoped placement preparation.

## Local setup

The verified environment used Python 3.13, Node.js 24 with npm 11, and PostgreSQL 18. Set up a PostgreSQL database and a role with permission to migrate it. Run backend commands from `backend` so the settings loader can find its `.env`. Use the existing repository-root `venv` if it is already configured.

```powershell
python -m venv venv
Set-Location backend
..\venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` and generate a random `SECRET_KEY` with the command in the example file. Configure SMTP and at least one structured-output AI model for the full workflow.

```powershell
..\venv\Scripts\python.exe -m alembic current
..\venv\Scripts\python.exe -m alembic upgrade head
..\venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

In a second terminal, from `frontend`, run the following commands.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:5173`. Vite forwards same-origin requests under `/api` to FastAPI on port 8000. A frontend dev tunnel uses the same proxy, so the API can keep listening on loopback. FastAPI provides interactive documentation at `http://localhost:8000/docs` and an OpenAPI document at `http://localhost:8000/openapi.json`.

## Configuration

| Setting | Use |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL with the `postgresql+psycopg` driver. URL-encode special characters in the password. |
| `SECRET_KEY` | Bearer-token signing secret. Use at least 32 bytes of entropy and keep it server-side. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime. The default is 1,440 minutes. |
| `FRONTEND_ORIGINS` | Comma-separated exact frontend origins. An empty value allows the local Vite origins. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Primary provider. Both values enable it. |
| `GROQ_API_KEY`, `GROQ_MODEL` | First fallback. Both values enable it. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Second fallback. Both values enable it. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` | STARTTLS SMTP relay for registration, recovery, and completion emails. |
| `VITE_API_URL` | Defaults to `/api`. Set a public URL ending in `/api` for a separately hosted backend. Existing localhost port 8000 defaults use the same-origin proxy. |
| `DRISHYA_API_PROXY_TARGET` | Vite-only backend origin. Defaults to `http://127.0.0.1:8000`. Set it in `frontend/.env` if FastAPI uses a different port. |

Free AI quotas and supported models vary by provider. Select a structured-output model available through your provider account. If all providers are unavailable, AI operations return a retriable error. Curated quizzes, roadmaps, coding drafts, applications and college administration remain available. For email failures, check the relay’s authorized sender, STARTTLS port, and authentication settings.

## Nova Live

Open **Mock Interviews** and choose **Nova Voice** or **Nova Video** to test devices, set up the interviewer, and optionally record practice in your browser. See the [Nova Live guide](docs/NOVA_LIVE.md).

## Resume Builder

Open **Resume Builder** under Preparation. Create a standard draft, target a job description or review an existing resume import. Use **Save version** for checkpoints, **Download DOCX** for an editable document, and **Print / Save PDF** for browser PDF output. See the [Resume Builder guide](docs/RESUME_BUILDER.md).

## College Workspace

Sign up or sign in with your verified Drishya account. Open **College Workspace** and select **Create institution workspace**. Choose college, university or training institute. The account that creates the workspace becomes its Institution Admin.

For domain verification, register with the same official email on your Drishya account and a website on that domain. Publish the displayed `_drishya` TXT record and select **Check DNS record**. New unverified workspaces can configure academic groups. Invitations unlock after successful domain proof. Existing workspaces keep their existing access. DNS verification uses the configured resolver. [dnspython resolver documentation](https://dnspython.readthedocs.io/en/stable/resolver-class.html)

The operator can also provision legacy institutions through the existing backend command. Run this from `backend`.

```powershell
..\venv\Scripts\python.exe -m app.manage_college --name "Example College" --admin-email "admin@example.org"
```

| Role | Current permissions |
| --- | --- |
| Institution Admin | Configure academic groups, manage invitations after domain verification or in a legacy workspace, post announcements, review aggregates. |
| Placement coordinator | Publish interview and assessment assignments by department or batch, post announcements, review aggregates. |
| Faculty or mentor | View announcements, assignments and aggregate reports. |
| Student | Accept invitations, view targeted assignments and verify completion with qualifying practice activity during the assignment window. |

Invitees accept in College Workspace within seven days using the email on their Drishya account. Staff reports show aggregate counts for cohorts of at least three. Resumes, answers, recordings and individual scores remain private. The new academic group catalog supports parent groups and archiving. Existing invitation and assignment targeting still uses department and batch labels.

## Database and tests

Back up PostgreSQL and private uploads before upgrading a deployed instance. Inspect the pending SQL starting from the deployed revision and apply the reviewed upgrades before starting new application workers. Rehearse the upgrade and restore on a staging copy.

```powershell
..\venv\Scripts\python.exe -m alembic upgrade 20261120_10:head --sql
..\venv\Scripts\python.exe -m alembic upgrade head
..\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
```

Tests use isolated SQLite fixtures by default. The workflow suite also accepts `DRISHYA_TEST_DATABASE_URL` for a separately migrated PostgreSQL database on localhost with a name beginning with `drishya_test`. SMTP and AI are mocked. From `frontend`, run `npm.cmd run lint` and `npm.cmd run build`. See the [release guide](docs/PRODUCTION.md#release-and-rollback) for live-service and browser verification.

## Self-hosted deployment

See the [production and release guide](docs/PRODUCTION.md) for container preparation, staging configuration, backups, rollback and launch requirements.

Build and serve `frontend/dist` behind HTTPS. Set `VITE_API_URL=/api` for same-origin hosting and route `/api` to Uvicorn. Run the API under a dedicated service identity. Use a secret store for backend settings and persist `backend/private_uploads/resumes` on private storage restricted to that identity.

Enforce a 6 MiB request limit at the reverse proxy. Configure trusted proxy addresses, HTTPS security headers and rate limits there for multi-worker deployments. Application authentication throttling and AI cooldowns run per worker. Set an asset and API Content Security Policy on the frontend and allow `blob:` and same-origin frames for document previews. Validate the policy with both PDF and DOCX. Remove development origins from production CORS. Check alerting, backup recovery, and deployment rollbacks in staging.

## Data handling and current scope

- Resume compatibility estimates documented alignment with job requirements. Skills, experience and education receive weights of 70%, 20% and 10%. The backend excludes inapplicable dimensions. Required and preferred skills receive 80% and 20% of the skill weight when both groups apply.
- Resume and interview workflows send relevant text to configured AI providers. Prompts omit detected contact details where practical. Review AI-generated questions, summaries and recommendations for accuracy.
- Camera preview and local audio playback stay in the tab. Drishya stores submitted transcripts. Browser dictation may use the browser vendor’s speech service. Users can type answers in every mode. Camera access requires HTTPS or localhost. [Media capture documentation](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- Uploads support text-based PDF and DOCX. Scanned documents require a text-based copy. Word previews run in a restricted frame. [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- Coding Arena saves code and test cases and offers Nova static review. Execution requires a dedicated, isolated runtime.
- See the [API guide](docs/API.md), [production guide](docs/PRODUCTION.md), and [changelog](CHANGELOG.md).
