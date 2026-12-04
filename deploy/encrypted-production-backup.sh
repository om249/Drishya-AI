#!/usr/bin/env bash
# Run on the approved production VM during a stopped-writer window.
set -euo pipefail
umask 077

if [[ $# != 3 || ! -d "$2" || ! -r "$3" ]]; then
    printf '%s\n' "Usage: bash deploy/encrypted-production-backup.sh COMPOSE_ENV EXISTING_BACKUP_DIR AGE_RECIPIENTS_FILE" >&2
    exit 2
fi
command -v age >/dev/null
cd "$(dirname "$0")/.."
compose=(sudo docker compose --env-file "$1" -f compose.yml -f compose.production.yml)
running_api="$("${compose[@]}" ps -q --status running api)"
if [[ -n "$running_api" ]]; then
    printf '%s\n' 'Pause API writers and verify quiescence before creating a consistent bundle.' >&2
    exit 1
fi
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
name="drishya-production-$stamp"
staging="$(mktemp -d "$2/.$name.XXXXXX")"

"${compose[@]}" exec -T db sh -ec \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump --format=custom --no-owner --no-acl --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
    | age -R "$3" -o "$staging/database.dump.age"
"${compose[@]}" run --no-deps --rm -T api tar -C /data/resumes -czf - . \
    | age -R "$3" -o "$staging/resumes.tar.gz.age"

(
    cd "$staging"
    sha256sum database.dump.age resumes.tar.gz.age > SHA256SUMS
)
mv -T --no-clobber "$staging" "$2/$name"
if [[ -d "$staging" ]]; then
    printf 'Backup destination already exists. New encrypted bundle remains at %s\n' "$staging" >&2
    exit 1
fi
printf 'Encrypted bundle: %s\n' "$2/$name"
