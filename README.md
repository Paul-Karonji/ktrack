# VoteWatch

> **A cryptographically verifiable, decentralized election observation and real-time tallying platform with database-level immutability defenses and zero-egress media storage.**

---

## Overview

Elections are the cornerstone of democratic governance, yet physical tally sheets from remote polling stations remain vulnerable to tampering, arithmetic discrepancies, and delayed reporting. 

**VoteWatch** is an **independent parallel citizen observation and verification platform**. It is engineered to monitor, track, and cross-reference publicly posted polling station declaration forms (such as Kenya's **IEBC Form 34A**) in real time alongside official electoral proceedings.

> [!IMPORTANT]
> **Mission & Legal Scope Disclaimer**:
> VoteWatch **is not** an electoral management body and **does not** replace official election authorities (such as the Independent Electoral and Boundaries Commission — **IEBC**). It does not administer elections or certify official results. Its exclusive role is **civic oversight, parallel vote tabulation (PVT), mathematical cross-validation, and cryptographic tamper detection**—allowing citizen observers and watchdog organizations to verify that recorded numbers match official public declarations.

By combining **deterministic SHA-256 cryptographic hashing**, **database-level PostgreSQL immutability triggers**, **zero-egress Cloudflare R2 direct media uploads**, and **sub-second Server-Sent Events (SSE)**, VoteWatch guarantees that every observation submitted from the field is immutable, publicly auditable, and resilient to tampering.

---

## Core Pillars & Key Features

### 1. The Cryptographic Verifiability Triad
Every entity within the system is fingerprinted using deterministic SHA-256 hashing implemented in `@votewatch/shared`:
- **Observer Identity**: Pseudonymous credential hashing with zero PII stored.
- **Polling Station**: Deterministic station hash binding name, county, ward, and creation timestamp.
- **Ballot Observation**: Each candidate tally is bound to the station, observer, physical photo URL, and timestamp:
  $$\text{hash} = \text{SHA-256}(\text{observerId} : \text{pollingStationId} : \text{position} : \text{candidateName} : \text{votes} : \text{photoUrl} : \text{createdAt})$$
- **Public Verification**: Any independent third party can verify the mathematical integrity of any record via `POST /api/system/verify-hash`.

### 2. Database-Level Immutability Enforcement
Application-level validation is insufficient against rogue admins or compromised API keys. VoteWatch implements a native **PostgreSQL trigger** (`trg_protect_observation`) that:
- Strictly prohibits `UPDATE` on vote counts, candidate names, polling stations, observer IDs, photo URLs, hashes, or timestamps.
- Strictly prohibits `DELETE` operations on any observation record.
- Allows authorized administrators only to update verification status flags (`VALID`, `CONFLICT`, `SUSPICIOUS`, `INVALID`), with each transition cryptographically recorded in an immutable `AuditLog`.

### 3. Direct-to-Cloudflare R2 Media Storage
To avoid server memory exhaustion and bandwidth bottlenecks, physical tally sheet evidence photos (e.g., Form 34A) are uploaded directly from observer mobile browsers to **Cloudflare R2** using time-limited presigned S3 URLs (`@aws-sdk/s3-request-presigner`).
- Zero server bandwidth or memory bottlenecks during peak election hours.
- Zero egress fees for public photo verification.
- Client-side and server-side MIME type verification (`image/jpeg`, `image/png`, `image/webp`).

### 4. Automated Conflict Detection Engine
When observers report tallies for a polling station, the automated conflict engine evaluates entries inside an atomic database transaction:
- **Vote Count Discrepancies**: If two observers report different vote counts for the same candidate at the same station, both submissions are instantly flagged as `CONFLICT` and quarantined from official tallies.
- **Duplicate Submissions**: Identical submissions from the same observer are quarantined as `SUSPICIOUS`.
- **Sanity & Threshold Bounds**: Submissions with negative votes or counts exceeding registered voter limits are flagged as `INVALID`.

### 5. Real-Time Sub-Second Visibility via Server-Sent Events
- Aggregated official tallies update live over a lightweight **Server-Sent Events (SSE)** stream (`GET /api/tallies/stream`).
- Client UI invalidates cache keys reactively, updating election outcomes in $<500\text{ms}$ without periodic database polling.

### 6. Strict High-Contrast UI & Accessibility
- Stark white canvas (`#ffffff`) with subtle light borders (`#e2e8f0`).
- Strict **100/100 WCAG AA** contrast compliance.
- Functional color semantics (Emerald `#047857` for verified, Crimson `#b91c1c` for conflicts, Dark slate `#475569` for meta).
- Monospace tabular figures (`tabular-nums font-mono`) for all counts, timestamps, and hashes.
- Fully mobile-optimized observer submission workflow (`inputMode="numeric"`, sticky action bars).

---

## Architecture Diagram

```
┌────────────────────────────────────────────────────────┐
│                   Next.js 15 Web App                   │
│   (Observer Field Portal & Admin Conflict Console)     │
└──────────┬─────────────────────────────▲───────────────┘
           │                             │
           │ 1. Request Presigned URL    │ 6. Real-Time SSE Stream
           │ 3. Ingest Observation       │    (Tallies & Conflicts)
           ▼                             │
┌────────────────────────────────────────┴───────────────┐
│                   NestJS API Gateway                   │
│  - Authentication & Guards (JWT / Bcrypt)              │
│  - SHA-256 Hashing & Verification Engine               │
│  - Automated Conflict Detection Engine                 │
│  - SSE Broadcast Stream Hub                            │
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

## Monorepo Layout

This repository is organized as a Turborepo monorepo:

```
votewatch/
├── apps/
│   ├── web/                     # Next.js 15 App Router Frontend
│   │   ├── app/
│   │   │   ├── (auth)/          # /login, /signup (pseudonymous observer authentication)
│   │   │   ├── (observer)/      # /stations, /submit, /my-submissions, /tallies
│   │   │   ├── (admin)/         # /admin/dashboard, /admin/conflicts, /admin/tallies, /admin/audit-logs
│   │   │   └── api/sse/         # SSE client consumer route
│   │   ├── components/          # Reusable UI components (Tailwind CSS, high-contrast UI)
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
│   └── shared/                  # Shared TypeScript library
│       ├── src/
│       │   ├── types/           # Domain models, Enums, DTO interfaces
│       │   ├── schemas/         # Runtime validation schemas (Zod)
│       │   └── crypto/          # SHA-256 deterministic hash generators
│
├── docs/                        # Architecture & technical documentation
│   └── ARCHITECTURE.md          # In-depth system specifications and data flows
│
└── scripts/
    └── test-e2e.ts              # Automated 11-step end-to-end integration test suite
```

---

## Getting Started

### Prerequisites
- **Node.js**: `v20.x` or higher
- **pnpm**: `v12.x` or higher ([installation guide](https://pnpm.io/installation))
- **PostgreSQL**: `v15.x` or higher (local or managed instance, e.g., Supabase / Neon)
- **Cloudflare R2**: Free Cloudflare account with an R2 bucket created

### 1. Installation
Clone the repository and install all workspace dependencies:
```bash
git clone https://github.com/your-username/votewatch.git
cd votewatch
pnpm install
```

### 2. Environment Configuration
Copy `.env.example` to `.env` in the project root:
```bash
cp .env.example .env
```
Populate the configuration values:
```ini
# PostgreSQL Database Connection
DATABASE_URL="postgresql://postgres:password@localhost:5432/votewatch?schema=public"

# Backend Authentication & Server
JWT_SECRET="replace-with-a-secure-random-secret-key-32charsmin!"
PORT=4000

# Cloudflare R2 Media Storage
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=votewatch
R2_PUBLIC_URL=https://your-r2-public-bucket-domain.r2.dev
R2_ENDPOINT=https://your_cloudflare_account_id.r2.cloudflarestorage.com

# Frontend Next.js Public Configuration
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_R2_PUBLIC_URL=https://your-r2-public-bucket-domain.r2.dev
```

### 3. Database Migration & Seeding
Generate the Prisma client, apply schema migrations, and seed sample stations and candidates:
```bash
# Generate Prisma client
pnpm --filter @votewatch/api run prisma:generate

# Push schema and create PostgreSQL triggers
pnpm --filter @votewatch/api run prisma:push

# Seed sample stations, candidates, and admin account
pnpm --filter @votewatch/api run prisma:seed
```

### 4. Running the Development Servers
Start both the NestJS API and Next.js frontend concurrently via Turborepo:
```bash
pnpm run dev
```

The services will be available at:
- **Next.js Web Application**: [http://localhost:3000](http://localhost:3000)
- **NestJS API Gateway**: [http://localhost:4000](http://localhost:4000)

Default seeded admin credentials:
- **Username**: `admin`
- **Password**: `AdminVoteWatch2026!`

---

## Testing & Quality Assurance

### Unit & Schema Tests
Run the test suites across packages:
```bash
# Test shared cryptographic hashing and Zod schemas
pnpm --filter @votewatch/shared run test

# Test backend API controllers, services, and guards
pnpm --filter @votewatch/api run test
```

### Automated End-to-End Integration Suite
VoteWatch includes a comprehensive 11-step end-to-end integration test verifying the entire operational lifecycle:
```bash
pnpm run test:e2e
```
The test suite validates:
1. Station and candidate seeding
2. Observer pseudonymous signup and station assignment
3. Cloudflare R2 presigned URL generation and MIME enforcement
4. Observer 1 submission ingestion and SHA-256 fingerprinting
5. Observer 2 conflicting submission ingestion
6. Automated conflict detection engine triggering `CONFLICT` status
7. Real-time tally exclusion of discrepant counts
8. Admin login and conflict inspection
9. Admin resolution overriding status to `VALID`
10. Database immutability trigger blocking illicit SQL modifications
11. Cryptographic audit log chaining and verification

---

## API Reference

### Observer Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/observers/signup` | Register pseudonymous observer account |
| `POST` | `/api/observers/login` | Authenticate observer and receive JWT |
| `GET` | `/api/polling-stations` | List active polling stations |
| `POST` | `/api/observer-polling-station` | Assign observer to a polling station |
| `GET` | `/api/media/presigned-url` | Generate Cloudflare R2 presigned upload URL |
| `POST` | `/api/observations` | Ingest ballot observation and compute SHA-256 |
| `GET` | `/api/observations/self` | Retrieve authenticated observer's submission history |

### Administrator Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/admin/login` | Authenticate administrative user |
| `GET` | `/api/admin/observations` | Filterable master observation feed |
| `PATCH` | `/api/admin/observations/:id` | Resolve/override observation status with audit record |
| `GET` | `/api/admin/conflicts` | List flagged conflicting observation pairs |
| `GET` | `/api/admin/audit-logs` | Retrieve immutable hashed audit trail |

### Public & Streaming Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/tallies` | Aggregated official tallies for verified observations |
| `GET` | `/api/tallies/stream` | Server-Sent Events (SSE) live tally broadcast |
| `POST` | `/api/system/verify-hash` | Verify SHA-256 mathematical integrity of any record |

---

## Contributing

We welcome contributions! Please read our [Contributing Guidelines](CONTRIBUTING.md) and [System Architecture](docs/ARCHITECTURE.md) before opening a pull request.

---

## License

This project is licensed under the [MIT License](LICENSE).
