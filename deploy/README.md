# Deploying VoteWatch

Nothing here has been deployed. The Docker images have not been built either;
treat them as a starting point and test them before relying on them.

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
pnpm --filter "@votewatch/api..." run build
pnpm --filter @votewatch/api run db:import-stations stations.csv totals.csv --source "IEBC 2027"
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
