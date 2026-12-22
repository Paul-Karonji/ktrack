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

## Running more than one API instance
Live updates and rate-limit counters are held in memory per instance. Counting
stays correct (database locks), but with several instances a viewer only hears
about changes handled by the instance they are connected to. Run one instance
until a shared message channel is added.

## Before an election
- Rotate every secret that has ever been shared.
- Turn on database backups and rehearse a restore.
- Record the audit chain head (Admin → Audit log) at intervals, somewhere else.
