# KTrack (Kenya Track)

[![CI](https://github.com/Paul-Karonji/ktrack/actions/workflows/ci.yml/badge.svg)](https://github.com/Paul-Karonji/ktrack/actions/workflows/ci.yml)

**KTrack** — short for **Kenya Track** — is an independent citizen parallel vote
tally for Kenyan elections. Approved
observers photograph the signed polling station sheet (IEBC Form 34A) and enter
its figures; disagreements are set aside for a coordinator; the public sees a
live, clearly unofficial tally with the evidence behind it.

> [!IMPORTANT]
> KTrack is **not** an electoral body. It does not run elections, certify
> results or declare winners. Only the IEBC does.

> [!NOTE]
> KTrack is under active development. Read the known limits in
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#known-limits) before relying on it.

## How figures are counted
One set of figures is counted per polling station and contest.

| Situation | Label | Counted |
|---|---|---|
| One observer's report | Unconfirmed | Yes |
| Two or more observers report identical figures | Confirmed | Once |
| Observers report different figures (even two against one) | Disputed | No |
| A coordinator has accepted a report | Checked by admin | That report |

- Every report must give a figure for every candidate on the ballot.
- Totals above the station's registered voters are rejected.
- Reports are never edited. Observers send **corrections**; coordinators accept
  or reject.
- A coordinator's decision is never overridden automatically. After a rejection,
  that observer's further reports there wait for review.
- Suspended observers' unreviewed reports are not counted.
- A form whose QR code names another listed station is held for a coordinator.

## What protects the record
- Each report has a SHA-256 fingerprint of its figures and its photo's bytes,
  which anyone can recheck from the public station page.
- The database refuses updates or deletes of figures, photos and audit entries.
- The audit log is a hash chain, checkable from the coordinator console.

These make tampering **detectable**, not impossible. Someone with the database
owner's password can disable the triggers and rebuild the hashes; keep a copy of
the audit chain head elsewhere to notice it.

## Quick start (development)
Needs Node.js 22+, pnpm 12 ([install](https://pnpm.io/installation)) and a
PostgreSQL 15+ database. No cloud account is needed with local photo storage.

```bash
git clone https://github.com/Paul-Karonji/ktrack.git
cd ktrack
pnpm install
cp .env.example .env      # then set DATABASE_URL, JWT_SECRET, ADMIN_PASSWORD
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open <http://localhost:3000>. Sign in as `ADMIN_USERNAME` with `ADMIN_PASSWORD`.
Observers register themselves and wait for approval under **Observers**. The seed
adds sample stations and candidates; close them before real use.

## Commands
| Command | What it does |
|---|---|
| `pnpm dev` | API and web in watch mode |
| `pnpm build` | Production build |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm test` | Unit and API integration tests |
| `pnpm test:e2e` | Browser journeys (uses the installed Google Chrome) |
| `pnpm --filter @ktrack/api run soak` | Memory and live-stream soak test |
| `pnpm db:migrate` / `pnpm db:seed` | Apply migrations / create missing seed data |
| `pnpm --filter @ktrack/api run db:unlock <username>` | Clear an account lock |
| `pnpm --filter @ktrack/api run db:import-stations` | Check and load IEBC's station list ([guide](deploy/README.md#loading-the-official-polling-stations)) |

Tests start their own throwaway PostgreSQL and never touch the database in
`.env`. To use another one, set `TEST_DATABASE_URL` to a local, disposable
database.

## Layout
```
apps/api        NestJS API, Prisma schema and migrations, integration tests
apps/web        Next.js app (public tally, observer and coordinator screens)
packages/shared Validation schemas, response types, hashing
e2e             Browser journeys
deploy          Dockerfiles and deployment guide
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [deploy/README.md](deploy/README.md).
Licensed under [MIT](LICENSE).

## Contributing and security

Contributions are welcome — start with [CONTRIBUTING.md](CONTRIBUTING.md) and our
[Code of Conduct](CODE_OF_CONDUCT.md). Please report security problems privately
as described in [SECURITY.md](SECURITY.md); do not open a public issue for an
unfixed vulnerability.
