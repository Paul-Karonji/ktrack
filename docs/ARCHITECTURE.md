# KTrack architecture

KTrack (Kenya Track) is a citizen parallel tally. It is not an official election system.

## Shape
```
Browser ── HTTPS ──> Next.js (apps/web) ── /api/* proxy ──> NestJS (apps/api) ──> PostgreSQL
   │                                                              │
   └── public photo URLs <──────────── Cloudflare R2 <────────────┘
```
The browser talks to one origin, so session cookies stay same-site. Photos are
uploaded **to the API**, which decodes and re-encodes them (dropping camera
metadata), hashes the stored bytes and writes them once (`If-None-Match: *`).
No client ever holds a URL that can write to storage.

## Data
| Table | Holds |
|---|---|
| `User` | Pseudonymous accounts, role, approval status, lock state |
| `PollingStation`, `Assignment` | Stations, identified by IEBC code when official; who may report from where (approved) |
| `Contest`, `Candidate` | The ballot, managed by coordinators |
| `Photo` | Storage key and SHA-256 of the stored bytes |
| `Submission`, `VoteEntry` | One ballot report and its figures; status and review |
| `Conflict`, `ConflictMember` | Disagreements and how they ended |
| `AuditLog` | Hash-chained history |

## Counting (`apps/api/src/rules.ts`)
Every change to a station and contest runs in one transaction holding a
PostgreSQL advisory lock for that pair, so simultaneous reports are always
compared. Then:

1. Active reports are `VALID` or `CONFLICT`, excluding unreviewed reports of
   suspended observers.
2. If a coordinator has accepted a report, unreviewed reports that differ become
   `CONFLICT`; the accepted one is still counted.
3. Otherwise all active reports must list the same candidates with the same
   figures, or all become `CONFLICT` and the station is not counted.
4. `SUSPICIOUS` (second report without "Correct", after a rejection, or with
   another station's form),
   `INVALID` (over registered voters, or rejected) and `SUPERSEDED` (corrected)
   are ignored.

Lists only differ when the ballot changed between reports, since each report must
cover the current ballot.

A client-chosen `clientKey` makes retries safe: the same key returns the same
record.

## Form QR code (`apps/api/src/form-code.ts`)
IEBC forms carry a QR code: the 15-digit station code, then the form number (34
for Form 34A). This was checked on 2022, 2025 and July 2026 forms; recheck it on
the 2027 forms. The server reads it from the stored photo and compares stations.
A code for another **listed** station holds the report for review. An unreadable
or unlisted code is only shown. Stations without an IEBC code are not checked, and
the form number is not yet compared with the contest.

## Hashes
`hash = SHA-256(canonical JSON)` where canonical JSON sorts object keys.

- Report: observer, station, contest, photo SHA-256, corrected report, time, and
  the sorted figures.
- Audit entry: previous entry's hash, actor, action, target, details, time.
  `GET /api/admin/audit/verify` walks the chain. Removing entries from the end is
  only detectable against a previously recorded head hash.

Migration `0002_guards` adds triggers that reject updates and deletes, and enables
row level security with no policies so a database provider's public API cannot
read or write any table. **New tables need the same treatment in their migration.**

## Sessions and access
- JWT in an `HttpOnly`, `SameSite=Strict` cookie (8 h). The user is re-read on
  every request, so suspension, sign-out and password reset apply immediately.
- Unsafe requests need the matching `X-CSRF-Token`; foreign origins are refused.
- Routes require a session unless explicitly public. Public responses never name
  observers, and rejected or duplicate reports are not published.
- Sign-in locks a username per address after 5 failures for 15 minutes, and the
  account after 50 from anywhere (devices that signed in before are exempt).
- There is no email, so a coordinator issues a one-time password for resets.
- Limits: one address may try 60 sign-ins a minute and create 20 accounts an
  hour; an observer may have 5 station requests waiting, file 10 reports per
  station and contest, and upload 200 photos a day.
- A conflict lists every active report for the station, and a decision must have
  seen them all. Rejecting a correction brings back the figures it replaced.

## Live updates
`GET /api/tallies/stream` (server-sent events) says only *that* something changed;
clients then refetch. Events are held in memory, so run a single API instance.

## API
| Area | Routes |
|---|---|
| Account | `POST /api/auth/{signup,login,logout,password}`, `GET /api/auth/me` |
| Observer | `GET,POST /api/me/assignments`, `GET /api/me/submissions`, `POST /api/photos`, `POST /api/submissions` |
| Public | `GET /api/{health,contests,stations,results,results/stations,results/stations/:id,submissions/:id/verify,tallies/stream}` |
| Coordinator | `/api/admin/{summary,observers,assignments,stations,contests,candidates,submissions,conflicts,audit,audit/verify}` |

## Offline behaviour
The report screen saves every keystroke and the photo in the browser (IndexedDB)
and resends queued reports while the app is open. There is no service worker: the
app itself cannot be opened without a connection, and nothing is sent while it is
closed.

## Known limits
- A single dissenting report removes a station from the count until reviewed.
- Results are recomputed from all counted reports (cached briefly); very large
  elections would need stored per-station tallies.
- A form's QR code shows which station the form belongs to, not that the observer
  was there. Location is neither collected nor checked, to protect observers.
- A re-taken or re-saved copy of another observer's photo is not detected.
- The database role that runs the API also owns the tables.
