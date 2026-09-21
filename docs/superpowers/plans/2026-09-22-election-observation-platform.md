# VoteWatch: Election Observation & Tallying Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a secure, tamper-evident election observation and real-time vote tallying platform in a TypeScript monorepo, featuring Cloudflare R2 photo evidence storage, SHA-256 cryptographic immutability, automated conflict detection, and sub-second Server-Sent Events (SSE) dashboards.

**Architecture:** Monorepo with `apps/web` (Next.js 15 App Router, Tailwind CSS, TanStack Query), `apps/api` (NestJS, Prisma ORM, PostgreSQL, Cloudflare R2 S3 Client, SSE emitter), and `packages/shared` (Zod schemas, types, deterministic SHA-256 hashers). Direct presigned uploads to Cloudflare R2 bypass backend bandwidth bottlenecks.

**Tech Stack:** TypeScript, Next.js 15, NestJS, Prisma ORM, PostgreSQL, Cloudflare R2 (`@aws-sdk/client-s3`), Tailwind CSS, TanStack Query, Vitest/Jest.

**Spec:** [`docs/superpowers/specs/2026-09-22-election-observation-platform-design.md`](file:///C:/Users/paul/.gemini/antigravity/scratch/votewatch/docs/superpowers/specs/2026-09-22-election-observation-platform-design.md)

## Global Constraints
- Base UI background is pure stark white (`#ffffff`) with subtle light borders (`#e2e8f0`); strictly no purple.
- Strictly zero emojis anywhere across UI, badges, alerts, toasts, or logs.
- Strictly no decorative SVGs or illustrations; only minimal functional UI icons.
- Functional element accents: Blue (primary/interactive), Green (valid/verified), Red (conflicts/invalid), Amber/Gray (suspicious/pending).
- Mobile-first responsive layout from the get-go for both Observer and Admin views.
- Direct client-to-Cloudflare R2 image upload using presigned URLs.
- Database trigger enforces zero updates/deletes to vote counts, candidate names, or timestamps; status flags are the only mutable attribute, logged to `AuditLog`.

---

### Task 1: Monorepo Foundation & Workspace Setup

**Files:**
- Create: `package.json`
- Create: `turbo.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `.env`
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/index.ts`

**Interfaces:**
- Produces: Root npm workspaces linking `apps/*` and `packages/*`, shared TypeScript configuration.

- [ ] **Step 1: Create root monorepo files**
Configure root `package.json` with npm workspaces (`apps/*`, `packages/*`), build scripts, and `.gitignore`.
- [ ] **Step 2: Configure environment variables**
Populate `.env` with Cloudflare R2 credentials provided by the user (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=votewatch`, `R2_PUBLIC_URL=https://pub-8390983c57874384ac907d4a94c0a972.r2.dev`) and PostgreSQL `DATABASE_URL`.
- [ ] **Step 3: Scaffold packages/shared**
Create `packages/shared/package.json` and `tsconfig.json`.
- [ ] **Step 4: Verify workspace linking**
Run `npm install` and verify workspaces resolve properly.

---

### Task 2: Cryptographic Hashing & Shared Domain Types

**Files:**
- Create: `packages/shared/src/types/domain.ts`
- Create: `packages/shared/src/schemas/observation.schema.ts`
- Create: `packages/shared/src/crypto/hasher.ts`
- Create: `packages/shared/src/crypto/hasher.spec.ts`

**Interfaces:**
- Produces: `calculateObservationHash()`, `calculateAuditHash()`, `ObservationSubmissionSchema`, `ObservationStatus`.

- [ ] **Step 1: Write failing test for cryptographic hasher**
Create `packages/shared/src/crypto/hasher.spec.ts` verifying deterministic SHA-256 hash generation for observations and audit entries.
- [ ] **Step 2: Run test to verify it fails**
Run: `npm run test --workspace=@votewatch/shared` (fails: module not implemented).
- [ ] **Step 3: Implement deterministic hasher and Zod schemas**
Implement `hasher.ts` using `node:crypto` with exact string concatenation format and Zod validation schemas.
- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test --workspace=@votewatch/shared` (passes).

---

### Task 3: Backend Setup, Prisma Schema & Database Immutability Trigger

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/init_immutability_trigger.sql`
- Create: `apps/api/prisma/seed.ts`

**Interfaces:**
- Consumes: `@votewatch/shared`
- Produces: Prisma Client with `User`, `PollingStation`, `ObserverPollingStation`, `Candidate`, `Observation`, `Conflict`, `AuditLog` models and PostgreSQL immutability trigger.

- [ ] **Step 1: Initialize NestJS app structure & Prisma schema**
Define all Prisma models according to Section 4 of the spec.
- [ ] **Step 2: Add PostgreSQL immutability trigger**
Write SQL trigger `enforce_observation_immutability()` blocking `UPDATE` on vote data and blocking `DELETE`.
- [ ] **Step 3: Create database seed script**
Seed an initial Admin account (`admin / AdminSecure123!`), sample polling stations, and sample election candidates.
- [ ] **Step 4: Run migration & seed**
Execute Prisma db push/migrate and verify tables and triggers exist.

---

### Task 4: Cloudflare R2 Media Storage Module

**Files:**
- Create: `apps/api/src/storage/storage.module.ts`
- Create: `apps/api/src/storage/storage.service.ts`
- Create: `apps/api/src/storage/storage.controller.ts`
- Create: `apps/api/src/storage/storage.service.spec.ts`

**Interfaces:**
- Produces: `GET /api/media/presigned-url?filename=&mime=` returning `{ uploadUrl, publicUrl, key }`.

- [ ] **Step 1: Write failing unit test for StorageService**
Test presigned URL generation, MIME validation (JPEG/PNG/WebP <= 5MB), and public URL format.
- [ ] **Step 2: Implement StorageService using AWS S3 SDK with Cloudflare R2 endpoint**
Point S3 client to `https://REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx.r2.cloudflarestorage.com`.
- [ ] **Step 3: Implement StorageController endpoint**
Expose `GET /api/media/presigned-url` with query parameter validation.
- [ ] **Step 4: Run test to verify it passes**
Run: `npm run test -- apps/api/src/storage/storage.service.spec.ts`.

---

### Task 5: Authentication & Observer Management Module

**Files:**
- Create: `apps/api/src/auth/auth.module.ts`
- Create: `apps/api/src/auth/auth.service.ts`
- Create: `apps/api/src/auth/auth.controller.ts`
- Create: `apps/api/src/auth/jwt.strategy.ts`
- Create: `apps/api/src/auth/roles.guard.ts`
- Create: `apps/api/src/auth/auth.service.spec.ts`

**Interfaces:**
- Produces: `POST /api/observers/signup`, `POST /api/observers/login`, `POST /api/admin/login`, JWT Guard with `OBSERVER` and `ADMIN` roles.

- [ ] **Step 1: Write failing test for AuthService**
Test password bcrypt hashing, token generation, and invalid credential rejection.
- [ ] **Step 2: Implement AuthService & JWT Strategy**
Support anonymous observer signup (generates UUID observerId) and admin credential validation.
- [ ] **Step 3: Implement AuthController endpoints**
Expose signup and login routes with proper HTTP status codes.
- [ ] **Step 4: Verify tests pass**
Run auth tests and confirm valid JWT payload with role claims.

---

### Task 6: Polling Stations Registry & Assignment Module

**Files:**
- Create: `apps/api/src/polling-stations/polling-stations.module.ts`
- Create: `apps/api/src/polling-stations/polling-stations.service.ts`
- Create: `apps/api/src/polling-stations/polling-stations.controller.ts`
- Create: `apps/api/src/polling-stations/polling-stations.service.spec.ts`

**Interfaces:**
- Produces: `GET /api/polling-stations`, `POST /api/polling-stations`, `POST /api/observer-polling-station`.

- [ ] **Step 1: Write failing test for PollingStationsService**
Test listing stations, station registration with unique name check, and observer self-assignment.
- [ ] **Step 2: Implement PollingStationsService & Controller**
Ensure observer assignment creates `ObserverPollingStation` record and computes SHA-256 hash.
- [ ] **Step 3: Run unit tests**
Confirm station creation and assignment pass tests.

---

### Task 7: Multi-Candidate Observation Ingestion & Conflict Engine

**Files:**
- Create: `apps/api/src/conflicts/conflicts.service.ts`
- Create: `apps/api/src/observations/observations.module.ts`
- Create: `apps/api/src/observations/observations.service.ts`
- Create: `apps/api/src/observations/observations.controller.ts`
- Create: `apps/api/src/observations/observations.service.spec.ts`

**Interfaces:**
- Produces: `POST /api/observations`, `GET /api/observations/self`, `POST /api/system/verify-hash`.

- [ ] **Step 1: Write failing tests for Observation & Conflict Engine**
Test single & multi-candidate submissions, duplicate detection (flags `SUSPICIOUS`), vote divergence between two observers (flags both as `CONFLICT`), and voter threshold exceeded (flags `INVALID`).
- [ ] **Step 2: Implement ConflictsService**
Implement the 4 conflict rules evaluating existing submissions for `(pollingStationId, position)`.
- [ ] **Step 3: Implement ObservationsService atomic transaction**
Save observation rows, calculate SHA-256 hashes, assign statuses, insert conflicts, and write audit log.
- [ ] **Step 4: Run tests and verify conflict detection passes**
Run: `npm run test -- apps/api/src/observations/observations.service.spec.ts`.

---

### Task 8: Real-Time Tally Engine & Server-Sent Events (SSE)

**Files:**
- Create: `apps/api/src/tallies/tallies.module.ts`
- Create: `apps/api/src/tallies/tallies.service.ts`
- Create: `apps/api/src/tallies/tallies.controller.ts`
- Create: `apps/api/src/tallies/tallies.service.spec.ts`

**Interfaces:**
- Produces: `GET /api/tallies?stationId=&position=`, `GET /api/admin/tallies?position=`, `GET /api/tallies/stream` (SSE).

- [ ] **Step 1: Write failing test for TalliesService**
Verify only `status = VALID` observations are aggregated and all `CONFLICT`/`SUSPICIOUS`/`INVALID` are strictly excluded.
- [ ] **Step 2: Implement TalliesService aggregation logic**
Perform SQL sum and grouping by candidate for specified position.
- [ ] **Step 3: Implement SSE Stream broadcaster**
Use RxJS `Subject` in NestJS to emit SSE events upon new observations or status flag updates.
- [ ] **Step 4: Run test to verify tally correctness**
Confirm aggregation and exclusion logic pass unit tests.

---

### Task 9: Admin Review, Flagging, Conflict Resolution & Audit Logging

**Files:**
- Create: `apps/api/src/admin/admin.module.ts`
- Create: `apps/api/src/admin/admin.service.ts`
- Create: `apps/api/src/admin/admin.controller.ts`
- Create: `apps/api/src/audit/audit.service.ts`
- Create: `apps/api/src/admin/admin.service.spec.ts`

**Interfaces:**
- Produces: `GET /api/admin/observations`, `PATCH /api/admin/observations/:id`, `GET /api/admin/conflicts`, `GET /api/admin/audit-logs`.

- [ ] **Step 1: Write failing test for Admin status override & audit hashing**
Test updating observation status to `VALID`, `SUSPICIOUS`, or `INVALID` with comment, verifying audit log SHA-256 hash creation.
- [ ] **Step 2: Implement AdminService & AuditService**
Validate required comments, execute status update, log to `AuditLog`, and trigger SSE tally update.
- [ ] **Step 3: Run test to verify immutability & audit integrity**
Confirm vote counts cannot be altered and audit records are saved with valid hashes.

---

### Task 10: Next.js Frontend Foundation & Theme Setup

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/tailwind.config.js`
- Create: `apps/web/app/layout.tsx`
- Create: `apps/web/app/globals.css`
- Create: `apps/web/lib/api-client.ts`
- Create: `apps/web/lib/use-tally-stream.ts`

**Interfaces:**
- Produces: Next.js 15 base shell with strict white background (`#ffffff`), no purple, no emojis, functional blue/green/red color styles, and SSE cache invalidation hook.

- [ ] **Step 1: Initialize Next.js 15 App Router app**
Setup Tailwind CSS, `globals.css` with clean white theme and monospace numerals (`tabular-nums font-mono`).
- [ ] **Step 2: Implement API client & Auth state storage**
Create typed fetch client managing JWT tokens and error handling.
- [ ] **Step 3: Implement SSE stream hook `useTallyStream`**
Connects to `/api/tallies/stream` and invalidates TanStack Query queries on update events.

---

### Task 11: Observer UI (Mobile-First Workflow)

**Files:**
- Create: `apps/web/app/(auth)/login/page.tsx`
- Create: `apps/web/app/(auth)/signup/page.tsx`
- Create: `apps/web/app/(observer)/stations/page.tsx`
- Create: `apps/web/app/(observer)/submit/page.tsx`
- Create: `apps/web/app/(observer)/my-submissions/page.tsx`
- Create: `apps/web/components/photo-uploader.tsx`

**Interfaces:**
- Consumes: Cloudflare R2 presigned upload endpoint, Observation submission endpoint.
- Produces: Complete mobile-first observer workflow.

- [ ] **Step 1: Build Login and Signup screens**
Clean, anonymous authentication forms.
- [ ] **Step 2: Build Station Selection & Registration screen**
Dropdown of existing stations + accordion to register a new station.
- [ ] **Step 3: Build PhotoUploader component with Cloudflare R2**
Camera capture / file input, upload progress bar, and image thumbnail preview.
- [ ] **Step 4: Build Multi-Candidate Submission form**
Position dropdown, candidate name + vote inputs, auto-sum counter, and submission receipt modal with SHA-256 fingerprint.
- [ ] **Step 5: Build My Submissions view**
Card-based list with status pills (`VALID`, `CONFLICT`, `SUSPICIOUS`).

---

### Task 12: Administrator Console & Conflict Resolution Dashboard

**Files:**
- Create: `apps/web/app/(admin)/admin/dashboard/page.tsx`
- Create: `apps/web/app/(admin)/admin/conflicts/page.tsx`
- Create: `apps/web/app/(admin)/admin/tallies/page.tsx`
- Create: `apps/web/app/(admin)/admin/audit-logs/page.tsx`
- Create: `apps/web/components/conflict-inspector-modal.tsx`

**Interfaces:**
- Consumes: Admin API endpoints, SSE stream, R2 image URLs.
- Produces: Command center dashboard with live data tables, conflict resolution side-by-side inspector, and export tools.

- [ ] **Step 1: Build Admin Dashboard**
KPI stat cards, filter bar, observation data table with mobile card fallback, and status action buttons.
- [ ] **Step 2: Build Conflict Management Page & Side-by-Side Inspector**
Displays conflicting observation pairs, Cloudflare R2 zoomable photo evidence, and resolution drawer (`Mark Valid`, `Flag Suspicious`, `Flag Invalid` + mandatory comment).
- [ ] **Step 3: Build Live Tally & Export page**
Real-time candidate progress bars with percentage share, live SSE indicator, and CSV/JSON export buttons.
- [ ] **Step 4: Build Audit Logs & Hash Verification page**
Filterable immutable audit trail and "Verify All Hashes" trigger button.

---

### Task 13: End-to-End System Verification & Demo Flow

**Files:**
- Create: `scripts/test-e2e.ts`

- [ ] **Step 1: Automated E2E verification test script**
Automates: Observer signup -> Station registration -> Photo upload to Cloudflare R2 -> Observation submission -> Conflicting second observer submission -> Verify conflict detection -> Admin resolution -> Live tally recalculation.
- [ ] **Step 2: Run E2E test script**
Run: `npm run test:e2e` and verify all assertions pass.
- [ ] **Step 3: Update walkthrough artifact**
Document completed flows and validation results.
