#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || ! "$2" =~ ^[1-9][0-9]{0,2}$ ]] || (( $2 > 120 )); then
    printf 'Usage: bash deploy/sample-production-resources.sh /path/to/compose.env SAMPLE_COUNT_1_TO_120\n' >&2
    exit 2
fi

sudo -v
compose_env="$(sudo realpath -e "$1")"
cd "$(dirname "$0")/.."
compose=(sudo docker compose --env-file "$compose_env" -f compose.yml -f compose.production.yml)

for ((sample = 1; sample <= $2; sample++)); do
    printf '\n--- Sample %d at %s ---\n' "$sample" "$(date -Is)"
    vmstat -w -y 1 1
    awk '/^(MemAvailable|SwapFree):/' /proc/meminfo

    ids=()
    for service in db api web; do
        id="$("${compose[@]}" ps -q --status running "$service")"
        if [[ -z "$id" ]]; then
            printf '%s is unavailable. Stop the load test and check logs.\n' "$service" >&2
            exit 1
        fi
        ids+=("$id")
    done
    sudo docker stats --no-stream --format '{{.Name}} CPU={{.CPUPerc}} memory={{.MemUsage}} PIDs={{.PIDs}}' "${ids[@]}"
    sudo docker inspect --format '{{.Name}} restarts={{.RestartCount}} OOMKilled={{.State.OOMKilled}} started={{.State.StartedAt}}' "${ids[@]}"
    "${compose[@]}" exec -T db sh -ec 'exec psql -X -qAt -v ON_ERROR_STOP=1 --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' <<'SQL'
SELECT 'PostgreSQL clients (excluding sampler)=' || count(*) ||
       ' active=' || count(*) FILTER (WHERE state = 'active') ||
       ' configured_max=' || current_setting('max_connections')
FROM pg_stat_activity
WHERE backend_type = 'client backend' AND pid <> pg_backend_pid();
SQL

    if (( sample < $2 )); then
        sleep 5
    fi
done
