# Drishya project status

Updated 1 December 2026.

## Batch 10 · Nova Live

Implemented the responsive voice/video stage with an original Canvas 2D core and Web Audio microphone meter. Browser speech synthesis, explicit interruption, device checks, dictation consent, interim captions, manual submission and optional silence-based submission share the existing interview session, provider and evaluation infrastructure. Video has three selectable layouts. The existing written interview retains its text workflow.

Implemented five interviewer personalities, cached per-question clarification, and owner-only transcripts. MediaRecorder captures candidate audio for voice and candidate camera plus microphone for video. Explicit consent starts local IndexedDB recording. Users can pause, resume, save, download, rename or delete recordings. Replay includes playable media, chapter links, transcript search and TXT export. Local speech measurements report estimated pace, recognized fillers and pauses when dictation supplies timing.

Revisions through `20261201_19` are applied to the configured local PostgreSQL database and to an isolated test database. Alembic found no pending schema differences. All 28 backend tests passed on SQLite and PostgreSQL. The frontend lint and production build passed. Chrome exercised the virtual microphone and camera, dynamic stage, layout and focus switching, preference recovery on reload, mobile dark mode, interruption, simulated dictation and auto-submission, local audio and video playback, video chapter seeking, a WebM download link, recording deletion and written-mode fallback.

Remaining work includes isolated Nova audio capture, optional composite footage, true background segmentation, broader localization, live-provider and cross-browser device validation, richer transcript export and timing, and transcript or recording management across devices. Recordings are local-only. See [Nova Live architecture and browser requirements](docs/NOVA_LIVE.md).

## Batch 8 and Batch 9

| Batch | Delivered in this update | Remaining |
| --- | --- | --- |
| 8 · Intelligent Resume Builder | Private standard, JD and import flows. Structured editor, six templates, live preview, autosave, manual checkpoints and restoration, archive and duplication, editable DOCX and browser Save as PDF. Owner-scoped analyzer imports, compatibility reporting, reviewed Nova excerpt edits, and explicit Analyzer and interview snapshots. | Live page boundaries and page-count feedback, direct PDF download, multilingual export checks, finer-grained import mapping, JD-level tailoring suggestions by section, richer formatting controls, saved-target changes after draft creation, durable AI caching and authorized drive selection. |
| 9 · Advanced Institution Workspace | Self-registration by verified account, college/university/training institute profiles on creation, explicit trust status, DNS TXT verification, role-gated invitations, per-account registration cap, verification retry interval, and audit events for registration and proof. Admin-managed academic groups with tenant-scoped parents and archive/restore workflows. Existing memberships, invitations, assignments and aggregate reporting retain their established behavior. | Institution profile editing and guided onboarding, academic group membership and transfers, roster or staff management, CSV/XLSX student import, granular staff/TPO permissions, company and recruitment drive management, eligibility, applications, rounds, outcomes, scoped preparation plans, coding and resume assignments, consent and review, notifications, reports and exports, broader audit coverage and exceptional dispute handling. |

Next implementation task for Batch 8 is page-aware preview and PDF rendering validation, followed by reviewable JD tailoring suggestions. Next for Batch 9 is tenant-scoped academic group membership and transfer history. Connect group selectors to invitations and assignments while preserving existing department and batch labels.

Revisions `20261130_16`, `20261130_17` and `20261130_18` were applied to the configured local PostgreSQL database. They add `resume_drafts`, `resume_draft_versions`, `institution_audit` and `institution_academic_groups`, plus institution profile, registration and verification fields. Existing institutions retain the internal `legacy` trust status. Alembic reported no pending schema changes. DNS resolution uses the open-source `dnspython` dependency already installed through email validation and now declared directly. No provider credentials or SMTP configuration were changed.

All 27 backend tests passed with isolated SQLite and a freshly migrated PostgreSQL database. Frontend lint and production build passed. Current verification covered draft ownership and revision conflicts, editable DOCX exports from all six templates, uploaded and Analyzer-owned imports, mocked Nova writing constraints, DNS registration and tenant isolation, and academic group parent and archive rules. Chrome covered desktop editing, autosave and checkpoints, mobile preview in the dark theme, self-registration and the academic group lifecycle. PDF text extraction verified a one-page A4 document and a five-page US Letter document with Latin-accented text, an active hyperlink, and no blank pages. Verification of live DNS and provider responses requires a controlled institutional domain and configured AI providers.

See the [Resume Builder guide](docs/RESUME_BUILDER.md), [API reference](docs/API.md), and [local setup and role matrix](README.md#college-workspace).

## Repository audit

The starting repository used React 19, Vite, FastAPI, SQLAlchemy and PostgreSQL. It already implemented written interviews with adaptive questions, account verification, original resume uploads, structured resume analysis, job descriptions and persisted matching. Coding, assessments, roadmaps, career, analytics and college navigation mostly opened preview screens. The starting PostgreSQL revision was `20261120_10`.

The audit found provider errors and authentication errors that could surface internal details, unconstrained document processing, interview request races, unused legacy dependencies and lint warnings. Existing tests covered models, email and interview service logic. The baseline had 12 backend tests passing and a successful Vite build.

## Implemented workflows

| Module | Current behavior |
| --- | --- |
| Nova | Written, voice and video interview modes. Select owned source documents, target role, difficulty, focus and question count. Nova uses relevant documents, history and prior answers. Interview state survives reload, duplicate requests reuse existing work, and results show per-question feedback. |
| Resume Intelligence | Owned PDF/DOCX uploads, guarded text extraction and preview, separate internship and achievement analysis, cached deterministic match scores and career plans, and source-linked interview setup. Score history preserves prior matches. |
| Coding Arena | Searchable six-problem starter library, difficulty and topic filters, five languages, solution editor, sample and custom cases, submission history, curated hints and complexity, and cached Nova static review. |
| Assessments | Curated and Nova-generated quizzes, server-enforced deadlines, saved selections, server-side grading, attempt history and post-submission explanations. |
| Learning | Ten tracks with milestones, prerequisites, exercises, estimated hours, resources and persisted progress. Personalized focus uses the latest valid match and recent interview weaknesses. |
| Career Hub | Manually entered applications, saved job description links, status, interview dates, notes and preparation checklists. |
| Performance | Interview trends and difficulty distribution, topic scores, match snapshots, assessment averages, coding and roadmap activity, and next steps based on account data. |
| College | Institution-admin invitations, coordinator assignments, department and batch targeting, announcements, verified practice completion and staff aggregate reporting. Faculty and mentors have reporting access. |
| Accounts | Registration and verification, expiring JWTs, password reset with hashed OTP and attempt limits, server-side session revocation, and profile and theme preferences. |

## Implementation decisions

- Retained the existing stack, PostgreSQL schema history, JWT client and provider order. Match caching is bound to the current source documents and analysis. Historical score snapshots omit the original text.
- Browser media is opt-in. Preview and playback stay in the tab. Nova processes submitted text through configured AI providers. Typed answers are available in every interview mode.
- App throttling and AI cooldowns run per worker. Deployments with multiple workers should configure shared throttling at the reverse proxy. Provider keys, model selection, SMTP and origin allowlists remain operator settings.
- College staff see aggregates for cohorts of at least three. Staff access covers announcements and assignment completion. Candidate content and individual scores remain private.
- The visual refresh keeps the React workspace and replaces the violet palette with shared neutral and teal tokens, accessible focus styles, reduced-motion support, and persistent light and dark themes.

## Migrations

| Revision | Change |
| --- | --- |
| `20261129_11` | Added interview mode and optional owned-source references. Existing sessions default to written. |
| `20261129_12` | Added personal assessment, coding, roadmap, and job application records. |
| `20261129_13` | Added institution roles, invites, announcements, assignments and verified completions. |
| `20261129_14` | Added account token versions, reset codes and revoked-session lookup. |
| `20261129_15` | Added interview creation idempotency, an interview analytics index, and match-score snapshots with a backfill. |

Reviewed the upgrade SQL and applied it to a fresh isolated PostgreSQL database and the configured local database. Before Batches 8 and 9, local PostgreSQL was at `20261129_15`. Counts in seven pre-existing tables were preserved. Aligned ORM metadata with historical constraints and nullable upload paths. `alembic check` reported no pending upgrade operations.

## Verification

- 22 backend tests passed with isolated SQLite fixtures and the same 22 passed against migrated PostgreSQL. Workflows cover verified registration, login, password reset, sign-out, private document access, analysis, matching, career-plan invalidation, interview retries and recovery, account and institution isolation, server-side assessment grading, analytics and request limits. SMTP and AI are mocked.
- Four concurrent interview-creation requests with one request ID returned the same interview.
- Verified backend startup with Uvicorn and PostgreSQL through `/health/ready`. `pip check`, frontend lint and production build passed.
- Chrome desktop and mobile smoke tests covered sign-in, Coding Arena, roadmaps, analytics, video preview and audio controls with virtual devices, interview recovery and results, institution empty state and theme persistence. A separate Chrome run passed DOCX upload and preview, resume analysis, matching, career plans, resume-linked voice setup, simulated dictation and microphone denial, and an assessment through graded results.
- The initial Vite JavaScript entry bundle decreased from about 432 kB to 218 kB before gzip. Practice pages and the DOCX renderer load on demand.

## Source and dependency changes

- New API routes in `backend/app/api/routes` cover analytics, personal practice and college workspaces. New models in `backend/app/models` cover assessment attempts, code submissions, roadmaps, applications, institutions and account sessions. `backend/app/manage_college.py` provisions a verified first admin.
- The core changes extend `interviews.py`, `resume.py`, `resume_matching.py`, `dashboard.py`, `auth.py` and the shared AI providers. Request limits and private-text reduction live in `backend/app/core/request_limits.py` and `backend/app/services/ai/privacy.py`.
- Frontend additions include the screens in `frontend/src/components/practice`, `InterviewMedia.jsx`, an error boundary and `workspace.css`. The app shell, authentication, dashboard, resume tools and Nova setup, room and results use the revised design and APIs.
- `backend/requirements.txt` now declares the FastAPI, Uvicorn, Alembic, SQLAlchemy, psycopg, JWT and password-hashing dependencies explicitly. Removed unused Flask, MongoDB, Windows-only document conversion dependencies and duplicate PDF entries. Dev requirements declare pytest and its HTTP test client. Frontend dependencies are unchanged.
- New delivery documentation includes `README.md`, `docs/API.md`, `CHANGELOG.md` and the frontend environment template. The backend environment template lists optional providers and SMTP settings.

## Remaining limits

- Coding execution requires an approved isolated runner with process, network, files, CPU, memory, wall-clock and output limits. Coding submissions and static review are available.
- Live SMTP and AI model behavior are outside the mocked test runs. Microphone, camera and vendor dictation need a physical-device check across representative browsers.
- Resume extraction requires a text-based document. Nova-generated content and compatibility explanations should be reviewed for accuracy.
- Production release requires a controlled HTTPS deployment. No remote deployment is recorded for this change.

## Manual verification

1. Use a dedicated test address for live SMTP. Register, verify, recover the password and sign in with the new credentials.
2. In staging, use an anonymized resume and job description. Confirm each configured provider returns valid structured outputs and that a temporarily unavailable primary falls back to the next provider. Confirm that refresh and repeated requests reuse valid match reports and plans.
3. In current desktop and mobile browsers, verify written practice and real voice/video devices. Confirm permission denial leaves the editable answer available. Try automated read-aloud, microphone recording, pause and resume, playback, and browser dictation using consented test speech.
4. Review focus order, dialog closure, keyboard navigation, contrast and reduced motion on desktop and mobile. Verify PDF preview under the deployed Content Security Policy and DOCX preview in its restricted frame.
5. Rehearse database and upload backup restoration before external deployment. Use the [setup](README.md) and [API guide](docs/API.md) for provisioning and verification commands.

## Premium interface redesign

Implemented 29 November 2026. The public landing page explains the free workspace and previews Nova’s three interview modes. Sign-in, registration, verification and password recovery now have focused layouts. The authenticated shell has a collapsible desktop sidebar, a keyboard-accessible mobile drawer, page search and an account menu.

The design system uses warm ivory, espresso and burnt copper for light mode, and graphite, soft ivory and copper for dark mode. System mode follows the device preference. The theme is applied before React renders. Shared CSS covers buttons, fields, focus, semantic statuses, charts, overlays, progress and skeletons. Manrope, Inter and JetBrains Mono are preferred with local system fallbacks. Supporting text shades were adjusted for accessible contrast.

- The dashboard uses interview scores, resume compatibility, coding practice, learning progress and activity from the analytics API.
- Nova’s written, voice and video rooms use a shared mark, clearer media states, interim dictation and a local audio level indicator during recording. Interview results show score charts and expandable feedback.
- Resume Intelligence groups documents, saved jobs and reports. Coding Arena has a split problem library and editor. Assessments show answered-question progress and question navigation. Learning Roadmaps use milestones. Career Hub and College Workspace use role-appropriate sections and paginated tables. Analytics and profile settings follow the same system.
- New frontend sources include `Landing.jsx`, `Brand.jsx`, `ThemeControl.jsx`, `ScoreChart.jsx`, `DataTable.jsx`, `useTheme.js`, `modules.css` and `public/theme-init.js`. Major edits cover `App.jsx`, the workspace shell, `Auth.jsx`, `Dashboard.jsx`, Nova’s interview components, Resume Analyzer and the practice modules.
- Authentication, the API proxy, provider configuration and college permissions continue to use the existing backend. The redesign uses the existing dependencies. The initial JavaScript bundle is approximately 213 kB before gzip. Authentication, the dashboard and workspace features load on demand.
- Sampled normal-text contrast reached at least 4.63:1 in light mode and 4.65:1 in dark mode. Sampled focus contrast reached at least 4.99:1 and 7.17:1 respectively. Browser checks use test fixtures and virtual media. Live email delivery, browser-provider dictation, physical devices and a full assistive-technology audit remain manual checks. [Web Audio input analysis](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getByteTimeDomainData)

### Redesign verification

- Frontend lint and the Vite production build passed. All 22 backend tests passed with isolated fixtures.
- Chrome rendered the landing page, the overview and all ten workspace views in both themes at 360, 390, 768, 1024, 1440, and 1920 pixels. No page-wide horizontal overflow was observed. Tables scroll within labeled regions at narrow widths.
- Checked registration and verification, workspace search, mobile navigation, resume matching and interview setup, written feedback, virtual camera and microphone controls, coding submissions and review, timed assessment grading, career filters and pagination, college role views and live system appearance changes. API responses came from test fixtures. The localhost authentication proxy was checked separately against the running API.
