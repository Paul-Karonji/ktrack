# VoteWatch System Architecture & Technical Specification

VoteWatch is a decentralized, cryptographically verifiable, and tamper-evident election observation and real-time vote tallying platform.

> **Operational Scope**: VoteWatch is designed for **parallel citizen observation and verification (PVT)**. It tracks and cross-references officially declared polling station tallies (such as IEBC Form 34A) as reported by accredited ground observers. It **does not** replace the official electoral commission, conduct ballot administration, or certify election winners.

---

## 1. High-Level Architecture

The platform is designed around three core principles:
1. **Cryptographic Verifiability**: SHA-256 fingerprinting for every observer identity, polling station, and ballot observation.
2. **Database-Level Immutability**: PostgreSQL triggers strictly block modifications or deletions of vote counts, candidate names, or timestamps.
3. **Decentralized Direct Storage**: Physical evidence photos (Form 34A tally sheets) are uploaded directly from client browsers to Cloudflare R2 via presigned S3 URLs, eliminating server bandwidth bottlenecks and egress fees.

```
┌────────────────────────────────────────────────────────┐
│                   Next.js 15 Web App                   │
│   (Observer Field Portal & Admin Conflict Console)     │
└──────────┬─────────────────────────────▲───────────────┘
           │                             │
           │ 1. Request Presigned URL    │ 6. Real-Time SSE Updates
           │ 3. Submit Observation       │    (Tallies & Conflicts)
           ▼                             │
┌────────────────────────────────────────┴───────────────┐
│                   NestJS API Gateway                   │
│  - Authentication & RBAC (JWT / Bcrypt)                │
│  - Deterministic SHA-256 Hashing Engine                │
│  - Automated Conflict Detection Engine                 │
│  - Server-Sent Events (SSE) Broadcast Hub              │
└──────────┬─────────────────────────────┬───────────────┘
           │                             │
 2. Direct │                             │ 4. Read / Write
    Upload │                             ▼
           │                 ┌───────────────────────┐
           ▼                 │  PostgreSQL Database  │
┌──────────────────────┐     │  - Prisma ORM         │
│  Cloudflare R2 (S3)  │     │  - Immutability       │
│  - Zero-Egress Media │     │    Triggers           │
│  - Form 34A Photos   │     │  - Hashed Audit Logs  │
└──────────────────────┘     └───────────────────────┘
```

---

## 2. Monorepo Structure

```
votewatch/
├── apps/
│   ├── web/                     # Next.js 15 App Router Frontend
│   │   ├── app/
│   │   │   ├── (auth)/          # /login, /signup (pseudonymous observer authentication)
│   │   │   ├── (observer)/      # /stations, /submit, /my-submissions, /tallies
│   │   │   ├── (admin)/         # /admin/dashboard, /admin/conflicts, /admin/tallies, /admin/audit-logs
│   │   │   └── api/sse/         # SSE client consumer route
│   │   ├── components/          # Reusable components (Tailwind CSS, high-contrast UI)
│   │   └── lib/                 # TanStack Query, R2 direct upload client, API client
│   │
│   └── api/                     # NestJS Backend API
│       ├── src/
│       │   ├── auth/            # Observer & Admin JWT authentication, bcrypt
│       │   ├── polling-stations/# Station registry & assignment verification
│       │   ├── observations/    # Observation ingestion, hashing & verification
│       │   ├── conflicts/       # Automated conflict detection engine
│       │   ├── tallies/         # Real-time tally aggregation & SSE broadcaster
│       │   ├── storage/         # Cloudflare R2 S3 SDK presigned URL provider
│       │   ├── audit/           # Immutable audit logging service
│       │   └── prisma/          # Prisma schema, migrations & SQL triggers
│
├── packages/
│   └── shared/                  # Shared TypeScript types, Zod schemas, crypto utilities
│       ├── src/
│       │   ├── types/           # Domain models, Enums, DTO interfaces
│       │   ├── schemas/         # Runtime validation schemas (Zod)
│       │   └── crypto/          # SHA-256 deterministic hash generators
│
└── scripts/
    └── test-e2e.ts              # Automated 11-step end-to-end lifecycle verification suite
```

---

## 3. Cryptographic Verifiability Triad

Every entity in VoteWatch carries a deterministic SHA-256 cryptographic fingerprint calculated by `@votewatch/shared`:

### 3.1 Observer Identity Hash
Observers are pseudonymous. No Personally Identifiable Information (PII) is stored:
$$\text{hash} = \text{SHA-256}(\text{id} + \text{":"} + \text{username} + \text{":"} + \text{role} + \text{":"} + \text{createdAt.toISOString()})$$

### 3.2 Polling Station Hash
$$\text{hash} = \text{SHA-256}(\text{id} + \text{":"} + \text{name} + \text{":"} + (\text{county} \parallel \text{""}) + \text{":"} + (\text{ward} \parallel \text{""}) + \text{":"} + \text{createdAt.toISOString()})$$

### 3.3 Observation & Ballot Hash
Each recorded candidate tally links to the station, observer, physical photo URL, and exact timestamp:
$$\text{hash} = \text{SHA-256}(\text{observerId} + \text{":"} + \text{pollingStationId} + \text{":"} + \text{position} + \text{":"} + \text{candidateName} + \text{":"} + \text{votes} + \text{":"} + \text{photoUrl} + \text{":"} + \text{createdAt.toISOString()})$$

### 3.4 Audit Trail Hash
Administrative actions and status modifications create chained audit records:
$$\text{hash} = \text{SHA-256}(\text{actorId} + \text{":"} + \text{actionType} + \text{":"} + \text{targetId} + \text{":"} + \text{timestamp.toISOString()} + \text{":"} + \text{JSON.stringify(details)})$$

The `/api/system/verify-hash` endpoint allows any independent auditor to verify the mathematical validity of any stored record.

---

## 4. Database-Level Immutability Enforcement

To defend against rogue administrators, SQL injection attacks, or compromised application credentials, vote records cannot be updated or deleted in the database.

A native PostgreSQL trigger enforces this rule at the database engine level:

```sql
CREATE OR REPLACE FUNCTION enforce_observation_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Block modifications to core election data
    IF NEW.votes <> OLD.votes OR
       NEW.candidate_name <> OLD.candidate_name OR
       NEW.position <> OLD.position OR
       NEW.polling_station_id <> OLD.polling_station_id OR
       NEW.observer_id <> OLD.observer_id OR
       NEW.photo_url <> OLD.photo_url OR
       NEW.hash <> OLD.hash OR
       NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Observation records are immutable. Core vote counts and candidates cannot be modified.';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Observations cannot be deleted. All submissions must remain in the public audit record.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_observation
BEFORE UPDATE OR DELETE ON "Observation"
FOR EACH ROW EXECUTE FUNCTION enforce_observation_immutability();
```

---

## 5. Automated Conflict Detection Engine

When an observation is ingested, it is evaluated within an atomic database transaction:

```
                      New Observation Submitted
                                 │
                                 ▼
                     Does another submission exist
                     for the same station, position,
                            and candidate?
                                 │
                 ┌───────────────┴───────────────┐
                 │ YES                           │ NO
                 ▼                               ▼
      Do vote counts match?                Status = VALID
                 │                         (Included in Tallies)
        ┌────────┴────────┐
        │ YES             │ NO
        ▼                 ▼
   Status = VALID    Status = CONFLICT
                     - Both observations marked CONFLICT
                     - Pair logged in Conflict table
                     - Both excluded from official tallies
                     - Real-time alert dispatched to Admin
```

### Conflict Rules:
1. **Duplicate Observation**: Same observer submits duplicate data for the same candidate $\rightarrow$ marked `SUSPICIOUS`.
2. **Vote Count Variance**: Multiple observers report different vote numbers for the same candidate at the same station $\rightarrow$ both marked `CONFLICT`.
3. **Registration Sanity Check**: Total votes exceed `registeredVoters` for that station or `votes < 0` $\rightarrow$ marked `INVALID`.
4. **Candidate Mismatch**: Different candidate lists reported for the same position $\rightarrow$ marked `CONFLICT`.

---

## 6. Real-Time Tallies & SSE Streaming

- **Official Tally Rule**: Only observations with status `VALID` are aggregated into official tallies. Discrepant (`CONFLICT`), suspicious, or invalid observations are automatically quarantined.
- **Server-Sent Events (`/api/tallies/stream`)**: When an observation is saved or an admin resolves a conflict, an event is broadcast to all active observers and the public dashboard, triggering instant re-aggregation without polling.
