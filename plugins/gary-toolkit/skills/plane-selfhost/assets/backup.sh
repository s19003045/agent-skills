#!/usr/bin/env bash
# Backs up Plane's database and uploaded files, kept 14 days. Exits non-zero
# on any failure and removes the half-written backup, so a failure never looks
# like a good backup. Run from the directory that holds the compose files:
#   COMPOSE_PROJECT=plane ./backup.sh
set -euo pipefail
umask 077
PATH="/usr/local/bin:/usr/bin:/bin:$PATH"   # cron has a short PATH
project="${COMPOSE_PROJECT:?set COMPOSE_PROJECT to the compose project name}"
compose=(docker compose -p "$project")

dir="backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$dir"
trap 'rm -rf "$dir"; echo "$(date -Is) backup FAILED" >&2' ERR

# Plane's DB container sets PGHOST=plane-db, so a plain pg_dump inside it goes
# over TCP and asks for a password. Use the local socket.
"${compose[@]}" exec -T plane-db pg_dump -h /var/run/postgresql -U plane -d plane --format=custom > "$dir/plane.dump"
[[ -s "$dir/plane.dump" ]] || { echo "empty dump" >&2; false; }

# The MinIO image has no tar (exit 127); read its volume from a throwaway container.
docker run --rm -v "${project}_uploads:/export:ro" postgres:16-alpine tar -C /export -cf - . > "$dir/plane-uploads.tar"
[[ -s "$dir/plane-uploads.tar" ]] || { echo "empty uploads archive" >&2; false; }

(cd "$dir" && sha256sum ./* > SHA256SUMS)
find backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "$(date -Is) backup ok: $dir"
