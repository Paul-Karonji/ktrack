# System Design: VoteWatch — Secure Election Observation & Tallying Platform

**Date**: 2026-09-22  
**Status**: Approved by User  
**Target Repository**: `votewatch` (Monorepo)

---

## 1. Overview & Objectives

VoteWatch is a decentralized, secure, and tamper-evident election observation and real-time vote tallying platform. Its core mission is to enable independent election observers to report vote tallies directly from polling stations in real time while maintaining complete observer anonymity, mathematical integrity, and verifiable tamper-detection.

### Key Tenets
1. **Cryptographic Immutability**: All observation records and administrative actions are hashed using SHA-256 and protected by database triggers that strictly prohibit updates or deletions to vote counts and candidate data.
2. **Observer Anonymity**: Zero Personally Identifiable Information (PII) is collected or stored. Observers authenticate with pseudonymous credentials and are identified solely by UUIDs.
3. **Transparent Conflict Reporting**: Discrepant observations (e.g., two observers reporting conflicting counts for the same candidate at the same station) are automatically detected and marked as `CONFLICT`, excluding them from official tallies until formally reviewed, while preserving all raw data for public inspection.
4. **Cloudflare R2 Direct Media Storage**: Physical tally sheet evidence photos are uploaded directly from the client to Cloudflare R2 using presigned S3 URLs, completely avoiding server memory and bandwidth bottlenecks and eliminating egress costs.
5. **Real-Time Sub-Second Visibility**: Official tallies and conflict streams update live via Server-Sent Events (SSE).

---

## 2. System Architecture & Monorepo Structure

The project is structured as a TypeScript monorepo using npm workspaces / Turborepo:

```
votewatch/
├── apps/
│   ├── web/                     # Next.js 15 App Router frontend
│   │   ├── app/
│   │   │   ├── (auth)/          # /login, /signup
│   │   │   ├── (observer)/      # /stations, /submit, /my-submissions, /tallies
│   │   │   ├── (admin)/         # /admin/dashboard, /admin/conflicts, /admin/tallies, /admin/audit-logs
│   │   │   └── api/sse/         # SSE client route & event consumer
│   │   ├── components/          # Reusable UI components (Tailwind CSS, functional accents)
│   │   └── lib/                 # TanStack Query, R2 direct upload helper, API client
│   │
│   └── api/                     # NestJS backend application
│       ├── src/
│       │   ├── auth/            # Observer & Admin JWT authentication, bcrypt
│       │   ├── polling-stations/# Station registry & assignment
│       │   ├── observations/    # Observation ingestion, hashing & verification
│       │   ├── conflicts/       # Automated conflict detection engine
│       │   ├── tallies/         # Tally aggregation & SSE stream broadcasting
│       │   ├── storage/         # Cloudflare R2 S3 SDK presigned URL service
│       │   ├── audit/           # Immutable audit logging service
│       │   └── prisma/          # Prisma schema, migrations & DB triggers
│
└── packages/
    └── shared/                  # Shared TypeScript types, Zod schemas, crypto utilities
        ├── src/
        │   ├── types/           # Domain models & API DTOs
        │   ├── schemas/         # Zod schemas for validation
        │   └── crypto/          # Deterministic SHA-256 hash generators
        └── package.json
```

---

## 3. Cloudflare R2 Image Storage Protocol

### 3.1 Credentials & Environment
* **Account ID**: `REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx`
* **Bucket Name**: `votewatch`
* **Public Domain / URL**: `https://pub-8390983c57874384ac907d4a94c0a972.r2.dev`
* **S3 Endpoint**: `https://REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx.r2.cloudflarestorage.com`

### 3.2 Upload Lifecycle
1. **Presign Request**: Next.js client requests an upload authorization via `GET /api/media/presigned-url?filename=form34a.jpg&mime=image/jpeg`.
2. **Backend Validation**: NestJS verifies the caller's JWT, validates the MIME type (`image/jpeg`, `image/png`, `image/webp`), and generates an object key: `photos/{uuid}.jpg`.
3. **Presigned URL Generation**: Using `@aws-sdk/s3-request-presigner` and `@aws-sdk/client-s3`, the API produces a time-limited (15 minutes) signed `PUT` URL.
4. **Direct Client Upload**: The client uploads the binary image directly to Cloudflare R2 via `PUT`.
5. **Observation Association**: The resulting public URL (`https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/{uuid}.jpg`) is attached to the observation payload submitted to `POST /api/observations`.

---

## 4. Database Schema (PostgreSQL & Prisma)

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  OBSERVER
  ADMIN
}

enum ObservationStatus {
  VALID
  SUSPICIOUS
  INVALID
  CONFLICT
}

model User {
  id           String   @id @default(uuid())
  username     String   @unique
  passwordHash String
  role         Role     @default(OBSERVER)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  hash         String

  createdStations  PollingStation[]         @relation("StationCreator")
  assignedStations ObserverPollingStation[]
  observations     Observation[]
  auditLogs        AuditLog[]
}

model PollingStation {
  id               String   @id @default(uuid())
  name             String   @unique
  county           String?
  ward             String?
  registeredVoters Int?     // Upper limit threshold for vote sanity check
  createdById      String
  createdBy        User     @relation("StationCreator", fields: [createdById], references: [id])
  createdAt        DateTime @default(now())
  hash             String

  observers        ObserverPollingStation[]
  observations     Observation[]
}

model ObserverPollingStation {
  id               String   @id @default(uuid())
  observerId       String
  pollingStationId String
  assignedAt       DateTime @default(now())
  hash             String

  observer         User           @relation(fields: [observerId], references: [id])
  pollingStation   PollingStation @relation(fields: [pollingStationId], references: [id])

  @@unique([observerId, pollingStationId])
}

model Candidate {
  id        String   @id @default(uuid())
  name      String
  position  String   // e.g., "Presidential", "Governor", "MP", "MCA"
  createdAt DateTime @default(now())
  hash      String

  @@unique([name, position])
}

model Observation {
  id                String            @id @default(uuid())
  submissionGroupId String            // Groups all candidate counts from a single ballot submission
  observerId        String
  pollingStationId  String
  position          String
  candidateName     String
  votes             Int               // Must be >= 0
  photoUrl          String            // Cloudflare R2 public URL
  status            ObservationStatus @default(VALID)
  createdAt         DateTime          @default(now())
  hash              String            // Cryptographic SHA-256 fingerprint

  observer          User           @relation(fields: [observerId], references: [id])
  pollingStation    PollingStation @relation(fields: [pollingStationId], references: [id])

  primaryConflicts   Conflict[] @relation("Obs1")
  secondaryConflicts Conflict[] @relation("Obs2")

  @@index([pollingStationId, position, candidateName])
  @@index([status])
}

model Conflict {
  id             String   @id @default(uuid())
  observationId1 String
  observationId2 String
  reason         String   // "Different vote counts", "Duplicate submission", "Voter threshold exceeded"
  createdAt      DateTime @default(now())
  hash           String

  observation1   Observation @relation("Obs1", fields: [observationId1], references: [id])
  observation2   Observation @relation("Obs2", fields: [observationId2], references: [id])
}

model AuditLog {
  id          String   @id @default(uuid())
  actorId     String
  actionType  String   // "SUBMISSION", "FLAG_STATUS", "CONFLICT_DETECTED", "TALLY_EXPORT"
  targetId    String
  targetTable String
  details     Json?
  timestamp   DateTime @default(now())
  hash        String

  actor       User     @relation(fields: [actorId], references: [id])
}
```

### 4.1 Database-Level Immutability Enforcement
A PostgreSQL trigger is provisioned via migration:
```sql
CREATE OR REPLACE FUNCTION enforce_observation_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Block modifications to core vote data
    IF NEW.votes <> OLD.votes OR
       NEW.candidate_name <> OLD.candidate_name OR
       NEW.position <> OLD.position OR
       NEW.polling_station_id <> OLD.polling_station_id OR
       NEW.observer_id <> OLD.observer_id OR
       NEW.photo_url <> OLD.photo_url OR
       NEW.hash <> OLD.hash OR
       NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Observation records are immutable. Only status flags can be updated by authorized admins.';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Observations cannot be deleted. Observations must remain in the audit record.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_observation
BEFORE UPDATE OR DELETE ON "Observation"
FOR EACH ROW EXECUTE FUNCTION enforce_observation_immutability();
```

---

## 5. Cryptographic Hashing & Tamper-Proofing

1. **Observation Hash Calculation**:
   $$\text{hash} = \text{SHA-256}(\text{observerId} + \text{":"} + \text{pollingStationId} + \text{":"} + \text{position} + \text{":"} + \text{candidateName} + \text{":"} + \text{votes} + \text{":"} + \text{photoUrl} + \text{":"} + \text{createdAt.toISOString()})$$
2. **Audit Log Hash Calculation**:
   $$\text{hash} = \text{SHA-256}(\text{actorId} + \text{":"} + \text{actionType} + \text{":"} + \text{targetId} + \text{":"} + \text{timestamp.toISOString()} + \text{":"} + \text{JSON.stringify(details)})$$
3. **Integrity Verification**:
   The `/api/system/verify-hash` endpoint recomputes the SHA-256 hash for any observation or set of observations and compares it against the stored value. Any discrepancy immediately triggers a security alert and audit flag.

---

## 6. Conflict Detection Engine & Rules

Upon observation submission, the conflict detection engine evaluates the candidate entries against existing database records inside an atomic transaction:

1. **Rule 1: Duplicate Submission**:
   - Condition: Same `observerId`, `pollingStationId`, `position`, and `candidateName`.
   - Action: Assign status `SUSPICIOUS`, record reason in `AuditLog`.
2. **Rule 2: Vote Count Conflict**:
   - Condition: Another observer has submitted votes for the same `(pollingStationId, position, candidateName)` and the `votes` count differs.
   - Action: Both observations are marked `CONFLICT`; a row is inserted into `Conflict` with reason: `"Vote count discrepancy: X vs Y"`.
3. **Rule 3: Voter Threshold & Sanity Exceeded**:
   - Condition: `votes < 0` OR the sum of candidate votes for that station exceeds `registeredVoters`.
   - Action: Observation marked `INVALID`.
4. **Rule 4: Multi-Candidate Discrepancy**:
   - Condition: Observers report differing candidate lists for the same station and position.
   - Action: Observations flagged with `CONFLICT`.

---

## 7. Real-Time Tally Engine & Server-Sent Events

1. **Aggregation Formula**:
   $$\text{Official Tally}(c, p) = \sum \{ o.\text{votes} \mid o.\text{candidateName} = c \land o.\text{position} = p \land o.\text{status} = \text{VALID} \}$$
   Observations marked `CONFLICT`, `SUSPICIOUS`, or `INVALID` are excluded from official counts.
2. **SSE Broadcast Pipeline**:
   - Endpoint: `GET /api/tallies/stream`
   - When an observation is created or an admin updates a status flag, NestJS emits an event:
     ```json
     { "event": "tally_updated", "data": { "position": "Presidential", "timestamp": "..." } }
     ```
   - Next.js client uses `EventSource` to invalidate TanStack Query cache keys, re-rendering tallies instantly ($<500\text{ms}$).

---

## 8. Frontend UI / UX Specifications

### 8.1 Visual System
* **Base Background**: Pure white (`#ffffff`) canvas, subtle off-white cards (`#fafafa` / `#f8fafc`), clean gray borders (`#e2e8f0`).
* **Strict Exclusions**: No purple, no emojis anywhere in the app, no decorative SVGs or illustrations.
* **Functional Elements**:
  * **Blue**: Primary buttons, links, active tabs, active navigation states.
  * **Green**: Valid observations, verified check pills, tally winners.
  * **Red**: Conflict indicators, invalid flags, discrepancy warnings, exclusion actions.
  * **Amber / Neutral Gray**: Suspicious/pending states, secondary actions.
* **Typography**: Clean sans-serif with `tabular-nums font-mono` for all numbers, tallies, timestamps, and hashes.
* **Mobile-First Design**: Form inputs optimized for mobile keyboards (`inputMode="numeric"`), sticky bottom action bars, minimum 44px tap targets, responsive tables converting to cards on small screens.

### 8.2 Page Routes
* `/login` & `/signup`: Pseudonymous observer credentials.
* `/stations`: Polling station selection and registration.
* `/submit`: Multi-candidate observation form with R2 camera/photo upload and running tally calculator.
* `/my-submissions`: Observer history with clear status pills.
* `/admin/dashboard`: Master observation feed with filtering, status actions, and inspection modal.
* `/admin/conflicts`: Side-by-side discrepancy inspector with R2 photo zoom.
* `/admin/tallies`: Live tally visualizer with CSV and JSON exports.
* `/admin/audit-logs`: Immutable system ledger and hash verifier.

---

## 9. API Endpoints Specification

### Observer APIs
* `POST /api/observers/signup`: `{ username, password }` $\rightarrow$ `{ observerId, token }`
* `POST /api/observers/login`: `{ username, password }` $\rightarrow$ `{ observerId, token }`
* `GET /api/polling-stations`: Returns list of registered stations.
* `POST /api/polling-stations`: `{ name, county, ward, registeredVoters }` $\rightarrow$ creates station.
* `POST /api/observer-polling-station`: Assigns observer to station.
* `GET /api/media/presigned-url?filename=x&mime=y`: Returns Cloudflare R2 upload URL and public URL.
* `POST /api/observations`: `{ pollingStationId, position, photoUrl, candidates: [{ candidateName, votes }] }` $\rightarrow$ submits ballot, hashes records, detects conflicts.
* `GET /api/observations/self`: Observer's own submission history.
* `GET /api/tallies?stationId=&position=`: Station-level tallies.

### Admin APIs
* `POST /api/admin/login`: Admin credentials authentication.
* `GET /api/admin/observations`: Filterable observation list (`stationId`, `position`, `status`).
* `PATCH /api/admin/observations/:id`: `{ status: "VALID" | "SUSPICIOUS" | "INVALID", comment }` $\rightarrow$ updates status and logs audit entry.
* `GET /api/admin/conflicts`: Returns all flagged conflict pairs.
* `GET /api/admin/tallies?position=`: Aggregated valid tallies across all stations.
* `GET /api/admin/audit-logs`: Returns audit log records.

### System & Real-Time APIs
* `GET /api/tallies/stream`: SSE connection for live updates.
* `POST /api/system/verify-hash`: Recalculates and verifies SHA-256 integrity.

---

## 10. Verification & Test Plan

1. **Unit Tests**:
   - Deterministic SHA-256 calculation tests (`@votewatch/shared`).
   - Conflict engine rule tests: duplicate detection, vote variance conflict, sanity thresholds.
2. **Integration Tests**:
   - Observation submission flow: presigned R2 upload $\rightarrow$ database transaction $\rightarrow$ conflict triggering $\rightarrow$ SSE broadcast.
   - Database trigger tests: attempting an SQL `UPDATE` on `votes` must throw an error.
   - Admin status transition: updating status recalculates tallies and produces hashed audit logs.
3. **End-to-End Verification**:
   - Observer signs up, selects station, uploads photo to Cloudflare R2, submits 2 candidates.
   - Second observer submits conflicting counts for the same station $\rightarrow$ automated engine flags both as `CONFLICT`.
   - Admin console reflects conflict in real time via SSE; admin inspects R2 photo and resolves conflict.
