# Drishya API

Interactive OpenAPI documentation is available at `/docs`. Protected routes under `/api` accept the bearer token from `POST /api/auth/login`. Use JSON bodies except for the multipart resume upload.

| Workflow | Endpoints and behavior |
| --- | --- |
| Accounts | POST `/auth/register`, `/auth/verify-registration`, `/auth/resend-verification`, `/auth/login`, `/auth/logout`, `/auth/password-reset`, and `/auth/password-reset/confirm`. GET `/users/me` shows the profile, and PATCH updates the display name. |
| Interviews | POST `/interviews` accepts `mode`, owned `resume_id` and `job_description_id`, and an optional UUID `client_request_id` for retries. POST `/interviews/{id}/start`, `/interviews/{id}/answer`, and `/interviews/{id}/complete` drive the session. POST `/interviews/{id}/cancel` ends an unfinished session. GET `/interviews/{id}/state` recovers questions and feedback. POST `/interviews/{id}/next-question?after_question_id={current_id}` advances safely on retry. |
| Resumes and jobs | POST `/resumes/upload` accepts a multipart `file`. GET `/resumes/{id}/file` returns the private original. POST `/resumes/{id}/analyze` extracts structured evidence. Saved jobs use `/job-descriptions`. POST `/job-descriptions/{id}/match` and `/job-descriptions/{id}/recommendations` accept `resume_id` and optional `force_refresh`. A career plan requires a current resume match. |
| Assessments | GET `/assessments/catalog`. POST `/assessments/attempts` accepts topic, difficulty, duration and source. GET `/assessments/attempts/{id}` returns questions and saved selections. PATCH `/assessments/attempts/{id}/draft` saves an indexed choice. POST `/assessments/attempts/{id}/submit` grades the attempt, using saved choices after expiry. |
| Coding | GET `/coding/problems` returns the library and execution availability. GET and POST `/coding/submissions` list and save code and custom cases. POST `/coding/submissions/{id}/review` generates or returns a saved static review. |
| Roadmaps and applications | GET `/roadmaps`, PUT `/roadmaps/{path}/stages/{stage}`, GET `/applications/checklist`, GET and POST `/applications`, PUT and DELETE `/applications/{id}`. Use ISO timestamps with offsets for appointments. |
| Analytics | GET `/dashboard` shows the interview overview. GET `/analytics` shows cross-module activity. GET `/analytics/learning-focus` uses the current compatible match and interview history. |
| Institutions | GET `/college` lists memberships and invitations. POST `/college/invitations/{id}/accept` accepts an invitation. GET `/college/{id}` returns role-filtered data. Admins use `/college/{id}/invitations`. Coordinators use `/college/{id}/assignments`. Students verify work through POST `/college/{id}/assignments/{assignment_id}/complete`. |

Errors use 401 for invalid or revoked sessions, 404 for resources outside the account or institution, 409 for incompatible state transitions, 413 for oversized requests, and 429 for authentication throttling. Provider failures return 502 or 503. Validation responses include field locations and messages. Internal errors and request data stay out of public error details.

GET `/health/ready` checks the PostgreSQL connection without returning connection details.
