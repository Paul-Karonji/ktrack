#!/usr/bin/env bash
# KTrack database backup. Works with Supabase or any PostgreSQL 15-17.
#
#   deploy/backup.sh           write a backup, check it, delete ones older than 14 days
#   deploy/backup.sh --check   test the settings, tools and connection; write nothing
#
# Uses pg_dump 17 or newer if it is installed, otherwise Docker.
# Optional: KTRACK_ENV_FILE (default: .env in the repository root)
#           KTRACK_BACKUP_DIR (default: /opt/ktrack-backups)
# Photos are not included: they live in object storage.
set -euo pipefail
umask 077

readonly PG_MAJOR=17
readonly KEEP_DAYS=14

fail() {
  echo "Backup failed: $*" >&2
  exit 1
}

case "${1:-}" in
  '' | --check) mode="${1:-}" ;;
  *) fail "unknown option $1" ;;
esac

env_file="${KTRACK_ENV_FILE:-$(cd "$(dirname "$0")/.." && pwd)/.env}"
[ -r "$env_file" ] || fail "cannot read $env_file"

# Read, never run: an unquoted & in DATABASE_URL would break `source`.
setting() {
  local value
  value="$(grep -E "^$1=" "$env_file" | tail -n 1 || true)"
  value="${value#*=}"
  value="${value%$'\r'}"
  case "$value" in
    \"*\" | \'*\') value="${value:1:${#value}-2}" ;;
  esac
  printf '%s' "$value"
}

decode() { printf '%b' "${1//%/\\x}"; }

url="$(setting DATABASE_URL)"
[ -n "$url" ] || fail "DATABASE_URL is not set in $env_file"
pattern='^postgres(ql)?://([^:/@]+):([^@/]*)@([^:/?@]+)(:([0-9]+))?/([^?]+)(\?(.*))?$'
# The address holds a password, so it is never printed.
[[ "$url" =~ $pattern ]] || fail "DATABASE_URL is not a postgresql:// address with percent-encoded special characters"

# Passed through the environment, so the password is not visible in the process list.
PGUSER="$(decode "${BASH_REMATCH[2]}")"
PGPASSWORD="$(decode "${BASH_REMATCH[3]}")"
PGHOST="${BASH_REMATCH[4]}"
PGPORT="${BASH_REMATCH[6]:-5432}"
PGDATABASE="$(decode "${BASH_REMATCH[7]}")"
query="&${BASH_REMATCH[9]:-}"
PGSSLMODE=require
if [[ "$query" =~ \&sslmode=([a-z-]+) ]]; then PGSSLMODE="${BASH_REMATCH[1]}"; fi
PGCONNECT_TIMEOUT=20
export PGUSER PGPASSWORD PGHOST PGPORT PGDATABASE PGSSLMODE PGCONNECT_TIMEOUT

installed="$( (pg_dump --version 2>/dev/null || true) | sed -nE 's/^[^0-9]*([0-9]+).*/\1/p')"
if [ "${installed:-0}" -ge "$PG_MAJOR" ] && command -v pg_restore >/dev/null; then
  pg() { "$@"; }
elif command -v docker >/dev/null; then
  pg() {
    docker run --rm -i -e PGUSER -e PGPASSWORD -e PGHOST -e PGPORT -e PGDATABASE -e PGSSLMODE -e PGCONNECT_TIMEOUT \
      "postgres:$PG_MAJOR-alpine" "$@"
  }
else
  fail "needs pg_dump $PG_MAJOR or newer (postgresql-client-$PG_MAJOR), or Docker"
fi

dir="${KTRACK_BACKUP_DIR:-$(setting KTRACK_BACKUP_DIR)}"
dir="${dir:-/opt/ktrack-backups}"
mkdir -p "$dir" && [ -w "$dir" ] || fail "cannot write to $dir"

if [ "$mode" = --check ]; then
  pg pg_dump --schema=public --schema-only </dev/null >/dev/null || fail "could not read the database"
  echo "Backup check passed"
  exit 0
fi

file="$dir/ktrack-$(date -u +%Y%m%dT%H%M%SZ).dump"
partial="$file.partial"
trap 'rm -f "$partial"' EXIT

# Only KTrack's own tables. A managed database's internal schemas belong to the provider.
pg pg_dump --schema=public --format=custom </dev/null >"$partial" || fail "pg_dump stopped with an error"
contents="$(pg pg_restore --list <"$partial")" || fail "the backup file cannot be read back"
[[ "$contents" == *"TABLE DATA public Submission "* ]] || fail "the backup has no KTrack reports table"
mv "$partial" "$file"

# Old backups go only after a good new one exists.
find "$dir" -maxdepth 1 -name 'ktrack-*.dump' -type f -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $file"
