#!/usr/bin/env bash
# Nightly KTrack database backup for the Docker Compose stack (external PostgreSQL).
# Install on the server (crontab -e):
#   15 2 * * * /opt/ktrack/deploy/backup.sh >> /var/log/ktrack-backup.log 2>&1
# Works with Supabase or any PostgreSQL 15+. Photos live in R2; copy them to a
# second bucket separately if you want an independent copy.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
. ./.env
set +a
dir="${KTRACK_BACKUP_DIR:-/opt/ktrack/backups}"
mkdir -p "$dir"
file="$dir/ktrack-$(date -u +%Y%m%dT%H%M%SZ).dump"
# Drop Prisma-only query parameters (schema, connection_limit, ...) that libpq does not know.
url="${DATABASE_URL%%\?*}"
docker run --rm -e PGURL="$url" -e PGSSLMODE=require postgres:17-alpine sh -c 'pg_dump "$PGURL" -Fc' > "$file"
chmod 600 "$file"
find "$dir" -name 'ktrack-*.dump' -type f -mtime +14 -delete
echo "Backup written: $file"
