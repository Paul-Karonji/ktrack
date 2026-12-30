#!/usr/bin/env bash
# Backs up a throwaway database and restores it. Needs Docker, psql and
# TEST_DATABASE_URL (local only). Run by CI after `pnpm build`.
set -euo pipefail
cd "$(dirname "$0")/.."

base="${TEST_DATABASE_URL:?TEST_DATABASE_URL is required}"
[[ "$base" == *@localhost:* ]] || { echo "TEST_DATABASE_URL must be on localhost" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
server="${base%/*}"

for db in ktrack_backup_from ktrack_backup_to; do
  psql -q "$base" -c "DROP DATABASE IF EXISTS $db" -c "CREATE DATABASE $db"
done
export KTRACK_SKIP_DOTENV=1 ADMIN_USERNAME=backup-admin ADMIN_PASSWORD=backup-test-password
(
  cd apps/api
  export DATABASE_URL="$server/ktrack_backup_from"
  pnpm exec prisma migrate deploy >/dev/null
  pnpm exec tsx prisma/seed.ts
)

# Containers reach the host's database through the bridge address. The & is left
# unquoted on purpose: that is how the example settings file writes it.
inside="${server/localhost/172.17.0.1}"
echo "DATABASE_URL=$inside/ktrack_backup_from?schema=public&connection_limit=5&sslmode=disable" >"$work/good.env"
sed 's/ktrack_backup_from/ktrack_backup_missing/' "$work/good.env" >"$work/bad.env"

export KTRACK_ENV_FILE="$work/good.env" KTRACK_BACKUP_DIR="$work/docker"
bash deploy/backup.sh --check
[ -z "$(ls "$work/docker")" ] || { echo "--check wrote a file" >&2; exit 1; }
bash deploy/backup.sh

# The same script with pg_dump installed and no Docker.
mkdir "$work/native"
docker run --rm -v "$PWD/deploy:/deploy:ro" -v "$work:/work" \
  -e KTRACK_ENV_FILE=/work/good.env -e KTRACK_BACKUP_DIR=/work/native \
  postgres:17 bash /deploy/backup.sh

# A failed backup must say so and leave nothing that looks like a backup.
if KTRACK_ENV_FILE="$work/bad.env" KTRACK_BACKUP_DIR="$work/failed" bash deploy/backup.sh; then
  echo "a failed backup reported success" >&2
  exit 1
fi
[ -z "$(ls "$work/failed")" ] || { echo "a failed backup left a file" >&2; exit 1; }

summary="SELECT (SELECT count(*) FROM \"PollingStation\"), (SELECT count(*) FROM \"Candidate\"),
  (SELECT count(*) FROM \"User\"), (SELECT count(*) FROM _prisma_migrations),
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal),
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity)"
expected="$(psql -At "$server/ktrack_backup_from" -c "$summary")"
for kind in docker native; do
  sudo cat "$work/$kind"/ktrack-*.dump | docker run --rm -i postgres:17-alpine \
    pg_restore --clean --if-exists --no-owner --exit-on-error -d "$inside/ktrack_backup_to"
  actual="$(psql -At "$server/ktrack_backup_to" -c "$summary")"
  [ "$actual" = "$expected" ] || { echo "$kind restore differs: $actual, expected $expected" >&2; exit 1; }
done
sudo rm -rf "$work/native"
echo "Backup and restore passed: $expected"
