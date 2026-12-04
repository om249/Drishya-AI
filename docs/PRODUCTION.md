# Production readiness and release guide

For the public OCI deployment, follow the [Batch 12.2 launch runbook](PUBLIC_PRODUCTION.md).

See [Batch 12.1 staging](STAGING.md) for the current provider recommendation, private Compose overlay and staging approval gates.

Batch 11 prepares Drishya for a restricted staging deployment. Public launch requires a selected host and domain, verified infrastructure and service limits, approved policies, and explicit release authorization. Bookkeeping records and existing user data stay on their current database during local development.

## Current product

| Area | Available | Open work |
| --- | --- | --- |
| Nova | Written, voice and video interviews, role and source personalization, evaluation, client-side recording, replay and transcript TXT. | Physical-device and cross-browser validation, composite capture, isolated Nova audio and advanced transcript formats. |
| Resumes | Private Analyzer uploads, matching, structured Builder drafts, version restore, DOCX and browser PDF output. | Live page boundaries, direct PDF download and section-level job tailoring. |
| Personal practice | Coding exercises with static review, assessments, roadmaps, career tracking and analytics. | Executing untrusted submissions requires a purpose-built, isolated runner. |
| Institutions | Self-registration, DNS proof, academic groups, invitations, interview and assessment assignments and aggregate reporting. | Recruitment drives, student import, group membership transfers, resume reviews and broader placement reporting. |
| Operations | Deployment recipes, health and status routes, per-worker monitoring, flags, maintenance, local feedback queue, platform operators and audit records. | Incident alert integration, persistent operator-editable flags, scheduled maintenance controls, broader account and institution enforcement, and automated privacy fulfillment. |

## Hosting decision

The recommended starting architecture is one Linux host for Caddy, FastAPI and PostgreSQL with persistent volumes and encrypted off-host backups. Use an existing host or verified free capacity. Keep staging credentials, database, upload volume, origin and backups isolated from production. Availability depends on host capacity and operator coverage. A single free node has a single point of failure.

| Option reviewed 3 December 2026 | Practical use |
| --- | --- |
| Existing Linux host or OCI Always Free VM | Supports a same-origin deployment and persistent volumes. Verify provisioning capacity, eligibility, idle-resource rules, permitted use and outbound email reachability. Choose the site's approved location. [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) |
| Cloudflare Pages | Suitable for separately hosted static files. The free tier documents 500 builds per month. The API and private upload volume need separate hosting. Use an explicit HTTPS API origin for a split deployment. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) |
| Render free web service and Postgres | Useful for disposable prototypes. Free web services have an ephemeral filesystem, and free Postgres databases expire after 30 days. [Render free service limits](https://render.com/docs/free) |
| Neon or Supabase | Evaluate as separate PostgreSQL services. Verify project compute, storage, connection, inactivity and backup restrictions at provisioning. Supabase lists 500 MB database space, 5 GB egress and pausing after one week of inactivity on its free tier. Provider object storage requires a separate authorization-aware adapter. [Neon plans](https://neon.com/docs/introduction/plans) · [Supabase pricing](https://supabase.com/pricing) |

## Environments and deploy

1. Keep the existing native development workflow in the README. On staging and production, set `APP_ENVIRONMENT`, a unique random `SECRET_KEY`, `ALLOWED_HOSTS`, a persistent absolute `UPLOAD_ROOT` and the environment's PostgreSQL DSN. Set an explicit short JWT lifetime for production. Same-origin hosting uses an empty `FRONTEND_ORIGINS`. A split frontend uses an exact HTTPS origin.
2. On an authorized Docker host, copy `deploy/.env.example` to a private Compose interpolation file. Copy the three service templates to `deploy/secrets/database.env`, `api.env` and `migration.env`. Restrict file permissions. Generate independent database owner, runtime and bootstrap passwords. Put the owner DSN in the migration file and the runtime DSN in the API file. Keep startup secrets in the deployment environment. Configure SMTP and free Nova provider settings in the API environment.
3. After validating the checkout, build tagged artifacts, start PostgreSQL, apply migrations once, and start the API and edge. The API runs as UID 10001. Both PostgreSQL and uploads have persistent named volumes. For bind mounts, grant the runtime write access to the upload directory and keep the directory outside public static roots.

```sh
docker compose --env-file /secure/drishya-compose.env config --quiet
docker compose --env-file /secure/drishya-compose.env build api web
docker compose --env-file /secure/drishya-compose.env up -d db
docker compose --env-file /secure/drishya-compose.env run --rm migrate
docker compose --env-file /secure/drishya-compose.env up -d api web
```

Point DNS to the selected host and allow TCP 80/443 and UDP 443 as needed. Caddy handles certificate issuance and redirects on a public hostname. Only trusted Caddy traffic can supply forwarded client IPs to Uvicorn. Keep the API and database ports private. The included private subnet is `172.29.42.0/24`. If it conflicts with the host, change the subnet, the Caddy address and `FORWARDED_ALLOW_IPS` together. Indexing defaults to `noindex`; set `DRISHYA_ROBOTS` to `index, follow` only after launch approval. Add the selected canonical origin and sitemap once DNS is final. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

The initial PostgreSQL script installs separate migration and API roles on a new empty volume. For imported databases, have the operator assign table and sequence grants explicitly. After migrating, revoke API write access on `platform_operators` and `alembic_version` while preserving select access. Preserve the App's insert access to `platform_audit`. Keep managed Postgres connections encrypted with provider-recommended certificate verification.

## Release and rollback

Use the repository's existing default branch and a short-lived feature branch. Protect the release branch and require review and CI. Keep application version, deployment tag and changelog synchronized. Build from the reviewed commit and record image digests and the expected Alembic revision. CI checks PostgreSQL migrations and tests, lint, the web build and dependency advisories. The manually triggered deployment-candidate CI workflow builds and smoke-tests containers with isolated fixture secrets. The production promotion step is manual and requires explicit operator authorization. GitHub plan and repository visibility affect availability of environment approvals. [GitHub environment rules](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

Enable maintenance before a release, let existing interviews finish, take a consistent database and uploads backup, and record the previous config and image digests. Apply the additive migration once. Check readiness, registration and password recovery, a Nova interview, private resume upload/download, and feedback. Check the staging proxy's TLS, CORS and CSP in actual browsers before promoting.

Use a previous frontend artifact for a client-only rollback when it remains API-compatible. Prefer a forward-compatible API fix after a schema advance. Readiness enforces the application's expected schema head, so roll the API back with the earlier database only after rehearsing the coordinated restore and reviewing the data written since the backup. Use an isolated restore target, verify it, and switch traffic deliberately. Avoid destructive downgrade commands against the live database.

## Backups and recovery

Quiesce API writers before copying both database and files. Use the same or a newer major PostgreSQL client, an operator-managed credential store or `PGPASSFILE`, and an empty backup destination on an encrypted filesystem. Run the helper against the actual private upload root on the host or a secure volume mount.

```sh
python deploy/backup.py create /encrypted/backups/drishya-2026-12-03 --uploads /private/resumes
python deploy/backup.py verify /encrypted/backups/drishya-2026-12-03
python deploy/backup.py unpack-resumes /encrypted/backups/drishya-2026-12-03 --target /recovery/resumes
pg_restore --dbname drishya_recovery --single-transaction --exit-on-error --no-owner --no-acl /encrypted/backups/drishya-2026-12-03/database.dump
```

Restore into a separately created empty database using the recovery role. Check the manifest hashes, migration revision, representative table counts, and a private download. Browser-local recordings are outside server backups. Decide retention with the operator before launch. Arrange scheduled encrypted off-host copies and recurring restore drills. The helper creates and checks bundles; the operator supplies storage, encryption and retention.

## Verification on 3 December 2026

- All 32 backend tests passed with SQLite and the isolated PostgreSQL 18 cluster. A clean migration and the upgrade from `20261201_19` both succeeded. The configured local database is at `20261203_20`. Alembic reported no schema drift.
- Staging settings started Uvicorn with the database runtime role. During an isolated database outage, liveness stayed 200 and readiness returned 503. Readiness returned 200 after PostgreSQL restarted.
- An isolated database and private uploads backup restored the expected fixture row and byte-identical DOCX. Browser QA verified feedback submission, operator review and audit display, ordinary account restrictions, a private download, the public status page and mobile dark layout. The production frontend build passed the same operator flow through a local HTTP Caddy proxy. Caddy syntax, SPA fallback, static asset caching, headers and same-origin API routes were verified. The Docker and public TLS paths still need a runner and target host.
- Frontend lint and build passed. The Vite entry script was about 215 kB before gzip and 68 kB after gzip. The npm runtime audit and OSV checks of 56 installed Windows runtime Python packages returned zero advisories. The full npm scan still reported build-only source-map advisories. Recheck on the release runner.
- The public deployment still needs a real host and HTTPS boundary test, SMTP and Nova credentials, repository-level CI execution, retention and policy decisions, and release approval. The install manifest and metadata are prepared. Offline caching, install behavior across devices, and domain-specific canonical and sitemap configuration remain open.

## Operations

- Probe `/health/live` for the process and `/health/ready` for PostgreSQL, migration revision and upload writability. `/api/version` and `/api/platform/status` report release and configured feature availability. The public `/status` page displays maintenance and configured feature availability. Status does not call AI or SMTP.
- Use the request ID and matched route template in structured request logs. Keep retention and access restricted. Track elevated 5xx/429 rates, p95 latency, provider cooldowns, failed verification email, volume free space and backup age. No monitoring SaaS is required. [OWASP secure logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- Use one API worker initially. Auth and costly-route limits, provider cooldowns and concurrent AI requests are process-local. Use shared rate limits and monitoring before deploying more workers or replicas. The default database pool can open up to six connections per worker; budget separate migration and backup connections too.
- Flip `MAINTENANCE_MODE` to block new work while preserving active interview turns and draft saves. Change release flags in the process environment and restart the API. Disabling Nova mode creation preserves existing active sessions. Disabling recording preserves replay of existing local clips.
- Bootstrap a platform operator from a verified account with `python -m app.manage_platform grant --email operator@example.org` using the migration-role environment. Use `revoke` to withdraw access. Platform operators see aggregates, feedback and audit activity. Institution membership alone does not confer that role.
- Account settings accepts feedback, data-export requests and deletion requests. The operator verifies identity and fulfills requests separately. Replace the operator details and review retention before publishing the [policy drafts](LEGAL_DRAFTS.md).
