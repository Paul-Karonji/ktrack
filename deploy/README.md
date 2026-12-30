# Deploying KTrack

Treat these notes as a starting point and test the stack on the target host
before relying on it.

## Pieces
| Piece | Notes |
|---|---|
| PostgreSQL | Supabase (session pooler, port 5432) or any PostgreSQL 15+. |
| Object storage | A Cloudflare R2 bucket with a public read domain. |
| API | `deploy/Dockerfile.api`. Not reachable from the internet. |
| Web | `deploy/Dockerfile.web`. The only public service, behind HTTPS. |

## API environment
`DATABASE_URL`, `JWT_SECRET` (32+ random characters), `WEB_ORIGIN` (the public
`https://` address), `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_BUCKET_NAME`, `R2_PUBLIC_URL`, `TRUST_PROXY` (see below).
The API refuses to start in production without HTTPS origin and R2.

## Client addresses and rate limits
Rate limits follow the signed-in account, and the client address otherwise.
Start the web service with `node server.js` (the Docker image and `pnpm start`
do). It discards whatever `X-Forwarded-For` a visitor sends and passes the API a
single address it has worked out itself:

| Setting | Where | Value |
|---|---|---|
| `TRUST_PROXY` | API | `1` (it trusts the web server, nothing else) |
| `EDGE_PROXY_HOPS` | Web | `0` if visitors reach the web server directly; otherwise the number of proxies in front of it that **append** to `X-Forwarded-For` |

Keep the API unreachable from the internet. Do not start the web service with
`next start`: that passes a visitor's own header through.

## Single host with Docker Compose (test / small deployment)
`docker-compose.yml` runs Caddy (public 80/443, automatic HTTPS), web and api on
one server. Data stays in managed services: PostgreSQL 15+ (for example
Supabase, session pooler on port 5432) and a Cloudflare R2 bucket with public
read URLs. Only Caddy publishes ports; api and web stay on the private Docker
network. With no database or object store on the box, a 1 GB RAM / 1 shared
vCPU host is comfortable for **testing**; 2 GB+ RAM and a dedicated core or
two is better for real load.

1. Point a hostname's DNS A record at the server's public IP. For a temporary
   test hostname use `<ip-with-dashes>.sslip.io` (for example
   `203-0-113-10.sslip.io`). Open only 80/443 to the world and 22 to your own
   IP in both the cloud firewall and the host firewall.
2. Install Docker and the Compose plugin, then on a 1 GB host add swap:
   ```bash
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
3. Copy this repository to the server (for example `/opt/ktrack`), then:
   ```bash
   cd /opt/ktrack
   cp deploy/production.env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # generate secrets
   ```
   Fill in `.env`: `DATABASE_URL` (Supabase session pooler or another PostgreSQL
   15+), `JWT_SECRET`, and the five `R2_*` values for your bucket.
   `R2_PUBLIC_URL`'s origin is baked into the web image's Content-Security-Policy
   at build time. `chmod 600 .env`.
4. Build and start. Build on a machine with more RAM if you can, or let the
   server use its swap (slow on 1/8 OCPU):
   ```bash
   sudo docker compose build
   sudo docker compose run --rm api pnpm exec prisma migrate deploy   # skip if the database is already migrated
   sudo docker compose run --rm -e ADMIN_USERNAME=<name> -e ADMIN_PASSWORD=<12+ chars> api pnpm exec tsx prisma/seed.ts   # first time only
   sudo docker compose up -d
   sudo docker compose ps
   ```
   The seed also creates sample stations and candidates: close them before real use.
5. Check `https://<KTRACK_HOSTNAME>/api/health` returns OK and the site loads
   over HTTPS. Caddy obtains the certificate on first request.
6. Set up [backups](#backups).

Changing `KTRACK_HOSTNAME` later means updating `KTRACK_HOSTNAME`, `WEB_ORIGIN`
and `R2_PUBLIC_URL` (if the photo origin changes) in `.env` and rebuilding the
web image.

## Backups
`deploy/backup.sh` saves KTrack's tables to `/opt/ktrack-backups` (or
`KTRACK_BACKUP_DIR`), checks that the file can be read back, then deletes backups
older than 14 days. It uses `pg_dump` 17 or newer if installed
(`postgresql-client-17` from the PostgreSQL apt repository), otherwise Docker.

```bash
sudo mkdir -p /opt/ktrack-backups     # owned by the user that runs the backup
bash deploy/backup.sh --check         # tests settings and connection, writes nothing
bash deploy/backup.sh
```

Run it nightly with `crontab -e`, as a user that can read `.env`:

```
15 2 * * * bash /opt/ktrack/deploy/backup.sh >> /opt/ktrack-backups/backup.log 2>&1
```

Copy the files off the server: a backup kept only there is lost with it. Photos
are not included; copy the R2 bucket separately. To restore into a **new, empty**
database:

```bash
pg_restore --clean --if-exists --no-owner -d "postgresql://..." ktrack-<time>.dump
```

`--clean` deletes KTrack's existing tables in the target first, so check the
address before running it.

## Release steps
1. Back up the database.
2. `prisma migrate deploy` (from the API image).
3. First time only: set `ADMIN_USERNAME` and `ADMIN_PASSWORD`, run
   `pnpm db:seed` from a checkout, then remove `ADMIN_PASSWORD`. The seed also
   creates sample stations and candidates: close them before real use.
4. Start the API, then the web service. Health check: `GET /api/health`.

## Loading the official polling stations
Use the list IEBC publishes for the election being observed. On 28 December 2026
the 2027 list was not out: do not load 2022 figures in its place.

Prepare two UTF-8 CSV files, keeping codes as text so leading zeros survive:

| File | Columns | Source |
|---|---|---|
| Stations | `code,name,ward,constituency,county,registered_voters` | IEBC's list per polling station |
| Totals | `area,stations,voters` | IEBC's **separate** totals, not sums of the first file |

`code` is IEBC's 15 digits: county 3, constituency 3, ward 4, centre 3, stream 2.
`area` is `all`, or the first 3, 6 or 10 digits for a county, constituency or
ward. `all` and every county are required; add constituencies and wards to catch
more. `stations` may be blank except for `all`.

```bash
pnpm --filter "@ktrack/api..." run build
pnpm --filter @ktrack/api run db:import-stations stations.csv totals.csv --source "IEBC 2027"
```

This only checks. Add `--apply` to import. Any problem, including one total that
differs, stops the whole import. Importing **closes every open station that is not
in the list**, including ones added by hand, and is recorded in the audit log with
the file's SHA-256. It refuses to close or change a station that already has
reports, so use a new database for each election.

## Running more than one API instance
Live updates and rate-limit counters are held in memory per instance. Counting
stays correct (database locks), but with several instances a viewer only hears
about changes handled by the instance they are connected to. Run one instance
until a shared message channel is added.

## Before an election
- Rotate every secret that has ever been shared.
- Turn on database backups and rehearse a restore.
- Record the audit chain head (Admin → Audit log) at intervals, somewhere else.
