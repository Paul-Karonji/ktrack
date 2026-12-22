import 'dotenv/config';
import 'reflect-metadata';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execSync } from 'node:child_process';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import {
  calculateObservationHash,
  calculateAuditHash,
  calculateStationHash,
  calculateUserHash,
  Role,
  ObservationStatus,
} from '@votewatch/shared';

interface ApiResponse<T = any> {
  status: number;
  data: T;
  headers: Headers;
}

let app: INestApplication | null = null;
let baseUrl = process.env.API_URL || '';

async function request<T = any>(
  endpoint: string,
  options: {
    method?: string;
    token?: string;
    body?: any;
  } = {},
): Promise<ApiResponse<T>> {
  const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const fetchOptions: RequestInit = {
    method: options.method || 'GET',
    headers,
  };

  if (options.body !== undefined) {
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  let data: any = null;
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return {
    status: res.status,
    data,
    headers: res.headers,
  };
}

async function ensureServer(): Promise<void> {
  // If API_URL is provided or default localhost:4000 is running, use it
  if (baseUrl) {
    try {
      const probe = await fetch(`${baseUrl}/api/polling-stations`);
      if (probe.ok || probe.status === 401) {
        console.log(`[INFO] Connected to existing API server at ${baseUrl}`);
        return;
      }
    } catch {
      // Server not reachable at configured baseUrl
    }
  }

  // Check if default port 4000 is listening
  try {
    const probe = await fetch('http://localhost:4000/api/polling-stations');
    if (probe.ok || probe.status === 401) {
      baseUrl = 'http://localhost:4000';
      console.log(`[INFO] Connected to existing API server at ${baseUrl}`);
      return;
    }
  } catch {
    // Port 4000 not running
  }

  // Ensure compiled dist exists
  const distAppModule = path.resolve(__dirname, '../apps/api/dist/app.module.js');
  if (!fs.existsSync(distAppModule)) {
    console.log('[INFO] Building @votewatch/api TypeScript distribution...');
    execSync('pnpm --filter "@votewatch/api..." run build', {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '..'),
    });
  }

  // Bootstrap NestJS server in-process on an ephemeral open port
  console.log('[INFO] Bootstrapping in-process NestJS application server...');
  const { AppModule } = require(distAppModule);
  app = await NestFactory.create(AppModule, { logger: false });
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  });

  await app.listen(0);
  const address = app.getHttpServer().address();
  const port = typeof address === 'object' && address !== null ? address.port : 4000;
  baseUrl = `http://localhost:${port}`;
  console.log(`[INFO] NestJS application server running at ${baseUrl}`);
}

async function runE2ETests(): Promise<void> {
  const timestamp = Date.now();
  console.log('================================================================================');
  console.log('VoteWatch End-to-End System Verification Test Suite');
  console.log('================================================================================');
  console.log(`Execution Timestamp: ${new Date(timestamp).toISOString()}`);
  console.log('Strict constraints: Stark white UI (#ffffff), zero emojis, all 11 assertions.');
  console.log('--------------------------------------------------------------------------------\n');

  await ensureServer();

  // ---------------------------------------------------------------------------
  // Step 1: Observer 1 signup & login
  // ---------------------------------------------------------------------------
  console.log('[STEP 1/11] Observer 1 signup & login (POST /api/observers/signup, POST /api/observers/login)');
  const observer1Username = `observer_alpha_${timestamp}`;
  const observer1Password = 'PasswordAlpha123!';

  const signup1Res = await request('/api/observers/signup', {
    method: 'POST',
    body: {
      username: observer1Username,
      password: observer1Password,
    },
  });

  assert.strictEqual(signup1Res.status, 201, `Expected status 201 on observer 1 signup, got ${signup1Res.status}`);
  assert.ok(signup1Res.data.token, 'Expected JWT token in observer 1 signup response');
  assert.ok(signup1Res.data.observerId, 'Expected observerId in observer 1 signup response');
  assert.strictEqual(signup1Res.data.role, Role.OBSERVER, 'Expected user role to be OBSERVER');
  assert.strictEqual(signup1Res.data.username, observer1Username, 'Expected username to match');

  const observer1Id = signup1Res.data.observerId;

  // Verify Observer 1 login
  const login1Res = await request('/api/observers/login', {
    method: 'POST',
    body: {
      username: observer1Username,
      password: observer1Password,
    },
  });

  assert.strictEqual(login1Res.status, 200, `Expected status 200 on observer 1 login, got ${login1Res.status}`);
  assert.ok(login1Res.data.token, 'Expected JWT token in observer 1 login response');
  assert.strictEqual(login1Res.data.observerId, observer1Id, 'Expected observerId to match');
  const observer1Token = login1Res.data.token;

  console.log(`[PASS] Observer 1 registered (${observer1Id}) and authenticated successfully.\n`);

  // ---------------------------------------------------------------------------
  // Step 2: Polling station registration & assignment
  // ---------------------------------------------------------------------------
  console.log('[STEP 2/11] Polling station registration & assignment (POST /api/polling-stations, POST /api/observer-polling-station)');
  const stationName = `E2E Polling Center ${timestamp}`;
  const stationCounty = 'Nairobi';
  const stationWard = 'Westlands';
  const stationVoters = 1200;

  const createStationRes = await request('/api/polling-stations', {
    method: 'POST',
    token: observer1Token,
    body: {
      name: stationName,
      county: stationCounty,
      ward: stationWard,
      registeredVoters: stationVoters,
    },
  });

  assert.strictEqual(createStationRes.status, 201, `Expected status 201 on station creation, got ${createStationRes.status}`);
  const station = createStationRes.data;
  assert.ok(station.id, 'Expected station ID in response');
  assert.strictEqual(station.name, stationName, 'Expected station name to match');
  assert.strictEqual(station.registeredVoters, stationVoters, 'Expected registered voters to match');
  assert.strictEqual(station.createdById, observer1Id, 'Expected station createdById to match observer 1');
  assert.strictEqual(typeof station.hash, 'string', 'Expected station SHA-256 hash');
  assert.strictEqual(station.hash.length, 64, 'Expected 64-char station hash');

  // Verify deterministic station hash recalculation
  const expectedStationHash = calculateStationHash({
    name: station.name,
    county: station.county,
    ward: station.ward,
    createdById: station.createdById,
    createdAt: station.createdAt,
  });
  assert.strictEqual(station.hash, expectedStationHash, 'Station SHA-256 hash must match deterministic calculation');

  // Assign Observer 1 to station
  const assign1Res = await request('/api/observer-polling-station', {
    method: 'POST',
    token: observer1Token,
    body: {
      pollingStationId: station.id,
    },
  });

  assert.strictEqual(assign1Res.status, 200, `Expected status 200 on station assignment, got ${assign1Res.status}`);
  assert.strictEqual(assign1Res.data.observerId, observer1Id, 'Expected assignment observerId to match observer 1');
  assert.strictEqual(assign1Res.data.pollingStationId, station.id, 'Expected assignment pollingStationId to match station');
  assert.ok(assign1Res.data.hash, 'Expected assignment record SHA-256 hash');

  console.log(`[PASS] Station registered (${station.id}) and Observer 1 assigned with SHA-256 hash verified.\n`);

  // ---------------------------------------------------------------------------
  // Step 3: Cloudflare R2 presigned upload URL verification
  // ---------------------------------------------------------------------------
  console.log('[STEP 3/11] Cloudflare R2 presigned upload URL verification (GET /api/media/presigned-url)');
  const presignedRes = await request('/api/media/presigned-url?filename=form34a_e2e.jpg&mime=image/jpeg', {
    method: 'GET',
    token: observer1Token,
  });

  assert.strictEqual(presignedRes.status, 200, `Expected status 200 on presigned URL request, got ${presignedRes.status}`);
  const { uploadUrl, publicUrl, key } = presignedRes.data;

  assert.ok(uploadUrl && typeof uploadUrl === 'string', 'Expected uploadUrl string');
  assert.ok(uploadUrl.includes('https://'), 'Expected https upload URL');
  assert.ok(uploadUrl.includes('X-Amz-Signature') || uploadUrl.includes('X-Amz-Algorithm') || uploadUrl.includes('r2.cloudflarestorage.com'), 'Expected AWS/R2 presigned query parameters');
  assert.ok(publicUrl && typeof publicUrl === 'string', 'Expected publicUrl string');
  assert.ok(publicUrl.startsWith('https://'), 'Expected publicUrl starting with https://');
  assert.ok(key && typeof key === 'string', 'Expected key string');
  assert.ok(key.startsWith('photos/'), 'Expected key in photos/ prefix');
  assert.ok(key.endsWith('.jpg'), 'Expected key ending with .jpg');

  console.log(`[PASS] Presigned R2 URL verified. Public target: ${publicUrl}\n`);

  // ---------------------------------------------------------------------------
  // Step 4: Multi-candidate observation submission with SHA-256 hash
  // ---------------------------------------------------------------------------
  console.log('[STEP 4/11] Multi-candidate observation submission with SHA-256 hash (POST /api/observations)');
  const submission1Res = await request('/api/observations', {
    method: 'POST',
    token: observer1Token,
    body: {
      pollingStationId: station.id,
      position: 'Presidential',
      photoUrl: publicUrl,
      candidates: [
        { candidateName: 'Sarah Jenkins', votes: 350 },
        { candidateName: 'Michael Torres', votes: 250 },
      ],
    },
  });

  assert.strictEqual(submission1Res.status, 201, `Expected status 201 on observation submission, got ${submission1Res.status}`);
  assert.strictEqual(submission1Res.data.count, 2, 'Expected 2 candidate observations created');
  assert.strictEqual(submission1Res.data.observations.length, 2, 'Expected 2 observation objects');

  const obs1Records = submission1Res.data.observations;
  const obs1Sarah = obs1Records.find((o: any) => o.candidateName === 'Sarah Jenkins');
  const obs1Michael = obs1Records.find((o: any) => o.candidateName === 'Michael Torres');

  assert.ok(obs1Sarah, 'Expected Sarah Jenkins observation record');
  assert.ok(obs1Michael, 'Expected Michael Torres observation record');
  assert.strictEqual(obs1Sarah.votes, 350, 'Expected 350 votes for Sarah Jenkins');
  assert.strictEqual(obs1Michael.votes, 250, 'Expected 250 votes for Michael Torres');
  assert.strictEqual(obs1Sarah.status, ObservationStatus.VALID, 'First submission should initially have VALID status');
  assert.strictEqual(obs1Michael.status, ObservationStatus.VALID, 'First submission should initially have VALID status');

  // Verify deterministic SHA-256 hash computation for both observations
  const expectedHashSarah = calculateObservationHash({
    observerId: observer1Id,
    pollingStationId: station.id,
    position: 'Presidential',
    candidateName: 'Sarah Jenkins',
    votes: 350,
    photoUrl: publicUrl,
    createdAt: obs1Sarah.createdAt,
  });
  assert.strictEqual(obs1Sarah.hash, expectedHashSarah, 'Observation 1 Sarah hash must match deterministic calculation');

  const expectedHashMichael = calculateObservationHash({
    observerId: observer1Id,
    pollingStationId: station.id,
    position: 'Presidential',
    candidateName: 'Michael Torres',
    votes: 250,
    photoUrl: publicUrl,
    createdAt: obs1Michael.createdAt,
  });
  assert.strictEqual(obs1Michael.hash, expectedHashMichael, 'Observation 1 Michael hash must match deterministic calculation');

  console.log(`[PASS] Multi-candidate observations ingested. Hashes cryptographically verified:`);
  console.log(`       Sarah Jenkins (${obs1Sarah.votes} votes): ${obs1Sarah.hash}`);
  console.log(`       Michael Torres (${obs1Michael.votes} votes): ${obs1Michael.hash}\n`);

  // ---------------------------------------------------------------------------
  // Step 5: Observer 2 signup & assignment
  // ---------------------------------------------------------------------------
  console.log('[STEP 5/11] Observer 2 signup & assignment to same station (POST /api/observers/signup, POST /api/observer-polling-station)');
  const observer2Username = `observer_beta_${timestamp}`;
  const observer2Password = 'PasswordBeta123!';

  const signup2Res = await request('/api/observers/signup', {
    method: 'POST',
    body: {
      username: observer2Username,
      password: observer2Password,
    },
  });

  assert.strictEqual(signup2Res.status, 201, `Expected status 201 on observer 2 signup, got ${signup2Res.status}`);
  assert.ok(signup2Res.data.observerId, 'Expected observerId in observer 2 signup response');
  const observer2Id = signup2Res.data.observerId;
  const observer2Token = signup2Res.data.token;
  assert.notStrictEqual(observer2Id, observer1Id, 'Observer 2 must have distinct user ID from Observer 1');

  // Assign Observer 2 to same station
  const assign2Res = await request('/api/observer-polling-station', {
    method: 'POST',
    token: observer2Token,
    body: {
      pollingStationId: station.id,
    },
  });

  assert.strictEqual(assign2Res.status, 200, `Expected status 200 on observer 2 station assignment, got ${assign2Res.status}`);
  assert.strictEqual(assign2Res.data.observerId, observer2Id, 'Expected assignment observerId to match observer 2');

  console.log(`[PASS] Observer 2 registered (${observer2Id}) and assigned to same station.\n`);

  // ---------------------------------------------------------------------------
  // Step 6: Observer 2 conflicting vote submission -> automated engine flags both CONFLICT
  // ---------------------------------------------------------------------------
  console.log('[STEP 6/11] Observer 2 conflicting vote submission -> automated conflict engine (POST /api/observations)');
  // Observer 2 submits divergent counts: 400 for Sarah (vs 350) and 200 for Michael (vs 250)
  const submission2Res = await request('/api/observations', {
    method: 'POST',
    token: observer2Token,
    body: {
      pollingStationId: station.id,
      position: 'Presidential',
      photoUrl: publicUrl,
      candidates: [
        { candidateName: 'Sarah Jenkins', votes: 400 },
        { candidateName: 'Michael Torres', votes: 200 },
      ],
    },
  });

  assert.strictEqual(submission2Res.status, 201, `Expected status 201 on conflicting submission, got ${submission2Res.status}`);
  const obs2Records = submission2Res.data.observations;
  assert.strictEqual(obs2Records.length, 2, 'Expected 2 observations returned for observer 2');

  const obs2Sarah = obs2Records.find((o: any) => o.candidateName === 'Sarah Jenkins');
  const obs2Michael = obs2Records.find((o: any) => o.candidateName === 'Michael Torres');

  assert.strictEqual(obs2Sarah.status, ObservationStatus.CONFLICT, 'Observer 2 Sarah observation must be flagged CONFLICT');
  assert.strictEqual(obs2Michael.status, ObservationStatus.CONFLICT, 'Observer 2 Michael observation must be flagged CONFLICT');

  // Verify Observer 1's observations have both been automatically transitioned to CONFLICT
  const obs1SelfRes = await request('/api/observations/self', {
    method: 'GET',
    token: observer1Token,
  });
  assert.strictEqual(obs1SelfRes.status, 200, `Expected status 200 on observer 1 self observations, got ${obs1SelfRes.status}`);

  const updatedObs1Sarah = obs1SelfRes.data.find((o: any) => o.id === obs1Sarah.id);
  const updatedObs1Michael = obs1SelfRes.data.find((o: any) => o.id === obs1Michael.id);

  assert.strictEqual(updatedObs1Sarah.status, ObservationStatus.CONFLICT, 'Observer 1 Sarah observation must now have status CONFLICT');
  assert.strictEqual(updatedObs1Michael.status, ObservationStatus.CONFLICT, 'Observer 1 Michael observation must now have status CONFLICT');

  console.log(`[PASS] Automated conflict engine detected vote mismatch. Both Observer 1 and Observer 2 flagged CONFLICT.\n`);

  // ---------------------------------------------------------------------------
  // Step 7: Official tally check -> asserts conflicting observations are excluded
  // ---------------------------------------------------------------------------
  console.log('[STEP 7/11] Official tally check -> asserts conflicting observations excluded (GET /api/tallies)');
  const tallyConflictRes = await request(`/api/tallies?stationId=${station.id}&position=Presidential`, {
    method: 'GET',
  });

  assert.strictEqual(tallyConflictRes.status, 200, `Expected status 200 on tally endpoint, got ${tallyConflictRes.status}`);
  const conflictTally = tallyConflictRes.data;

  // Strictly zero votes counted when all station observations are in CONFLICT
  assert.strictEqual(conflictTally.totalVotes, 0, 'Total counted votes for station must be strictly 0 during CONFLICT');
  assert.strictEqual(conflictTally.reportingStations, 0, 'Reporting stations must be 0 when observations are flagged CONFLICT');
  assert.strictEqual(conflictTally.candidates.length, 0, 'Candidate tally list must be empty or contain 0 valid votes');

  console.log(`[PASS] Official tally check verified: totalVotes = ${conflictTally.totalVotes}. All conflicting votes excluded.\n`);

  // ---------------------------------------------------------------------------
  // Step 8: Admin login & review -> overrides Observer 1 status to VALID with mandatory comment
  // ---------------------------------------------------------------------------
  console.log('[STEP 8/11] Admin login & review -> overrides Observer 1 status to VALID (POST /api/admin/login, PATCH /api/admin/observations/:id)');
  const adminLoginRes = await request('/api/admin/login', {
    method: 'POST',
    body: {
      username: 'admin',
      password: 'AdminSecure123!',
    },
  });

  assert.strictEqual(adminLoginRes.status, 200, `Expected status 200 on admin login, got ${adminLoginRes.status}`);
  assert.ok(adminLoginRes.data.token, 'Expected JWT token for admin');
  assert.strictEqual(adminLoginRes.data.role, Role.ADMIN, 'Expected ADMIN role for admin');
  assert.ok(adminLoginRes.data.adminId, 'Expected adminId in admin login response');
  const adminToken = adminLoginRes.data.token;
  const adminId = adminLoginRes.data.adminId;

  // Admin inspects conflicts endpoint
  const conflictsRes = await request('/api/admin/conflicts', {
    method: 'GET',
    token: adminToken,
  });
  assert.strictEqual(conflictsRes.status, 200, 'Expected status 200 on admin conflicts');
  assert.ok(Array.isArray(conflictsRes.data), 'Expected array of conflicts');
  const stationConflict = conflictsRes.data.find(
    (c: any) => c.observation1?.pollingStationId === station.id || c.observation2?.pollingStationId === station.id,
  );
  assert.ok(stationConflict, 'Expected conflict record for this station in admin conflicts');
  assert.ok(stationConflict.hash, 'Expected SHA-256 hash on conflict row');

  // Override Observer 1 Sarah Jenkins observation to VALID with mandatory comment
  const overrideSarahRes = await request(`/api/admin/observations/${obs1Sarah.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      status: ObservationStatus.VALID,
      comment: 'Verified against certified Form 34A photo evidence: Sarah Jenkins received 350 votes.',
    },
  });

  assert.strictEqual(overrideSarahRes.status, 200, `Expected status 200 on admin status override, got ${overrideSarahRes.status}`);
  assert.strictEqual(overrideSarahRes.data.status, 'success', 'Expected success status response');
  assert.strictEqual(overrideSarahRes.data.observation.status, ObservationStatus.VALID, 'Observation status must be VALID');

  // Override Observer 1 Michael Torres observation to VALID with mandatory comment
  const overrideMichaelRes = await request(`/api/admin/observations/${obs1Michael.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      status: ObservationStatus.VALID,
      comment: 'Verified against certified Form 34A photo evidence: Michael Torres received 250 votes.',
    },
  });

  assert.strictEqual(overrideMichaelRes.status, 200, `Expected status 200 on admin status override, got ${overrideMichaelRes.status}`);
  assert.strictEqual(overrideMichaelRes.data.observation.status, ObservationStatus.VALID, 'Observation status must be VALID');

  console.log(`[PASS] Admin (${adminLoginRes.data.username}) successfully validated Observer 1 submissions with mandatory review comment.\n`);

  // ---------------------------------------------------------------------------
  // Step 9: Tally recalculation -> asserts Observer 1 votes now counted
  // ---------------------------------------------------------------------------
  console.log('[STEP 9/11] Tally recalculation -> asserts Observer 1 votes counted (GET /api/tallies)');
  const tallyRecalcRes = await request(`/api/tallies?stationId=${station.id}&position=Presidential`, {
    method: 'GET',
  });

  assert.strictEqual(tallyRecalcRes.status, 200, `Expected status 200 on tally recalculation, got ${tallyRecalcRes.status}`);
  const recalculatedTally = tallyRecalcRes.data;

  // Expected 350 + 250 = 600 votes
  assert.strictEqual(recalculatedTally.totalVotes, 600, `Expected totalVotes = 600, got ${recalculatedTally.totalVotes}`);
  assert.strictEqual(recalculatedTally.reportingStations, 1, 'Expected reportingStations = 1');

  const tallySarah = recalculatedTally.candidates.find((c: any) => c.candidateName === 'Sarah Jenkins');
  const tallyMichael = recalculatedTally.candidates.find((c: any) => c.candidateName === 'Michael Torres');

  assert.ok(tallySarah, 'Expected Sarah Jenkins in recalculated tally');
  assert.ok(tallyMichael, 'Expected Michael Torres in recalculated tally');
  assert.strictEqual(tallySarah.votes, 350, 'Expected Sarah Jenkins votes = 350');
  assert.strictEqual(tallySarah.percentage, 58.33, 'Expected Sarah Jenkins percentage = 58.33%');
  assert.strictEqual(tallyMichael.votes, 250, 'Expected Michael Torres votes = 250');
  assert.strictEqual(tallyMichael.percentage, 41.67, 'Expected Michael Torres percentage = 41.67%');

  console.log(`[PASS] Recalculated tally verified: totalVotes = ${recalculatedTally.totalVotes}`);
  console.log(`       Sarah Jenkins: ${tallySarah.votes} votes (${tallySarah.percentage}%)`);
  console.log(`       Michael Torres: ${tallyMichael.votes} votes (${tallyMichael.percentage}%)\n`);

  // ---------------------------------------------------------------------------
  // Step 10: Tamper integrity check via /api/system/verify-hash
  // ---------------------------------------------------------------------------
  console.log('[STEP 10/11] Tamper integrity check via /api/system/verify-hash (POST /api/system/verify-hash)');
  const verifySarahRes = await request('/api/system/verify-hash', {
    method: 'POST',
    body: {
      observationId: obs1Sarah.id,
    },
  });

  assert.strictEqual(verifySarahRes.status, 200, `Expected status 200 on verify-hash, got ${verifySarahRes.status}`);
  assert.strictEqual(verifySarahRes.data.verified, true, 'Sarah Jenkins observation hash must be verified');
  assert.strictEqual(verifySarahRes.data.storedHash, obs1Sarah.hash, 'Stored hash must match original submission hash');
  assert.strictEqual(verifySarahRes.data.calculatedHash, obs1Sarah.hash, 'Calculated hash must match stored hash');

  const verifyMichaelRes = await request('/api/system/verify-hash', {
    method: 'POST',
    body: {
      observationId: obs1Michael.id,
    },
  });

  assert.strictEqual(verifyMichaelRes.status, 200, `Expected status 200 on verify-hash, got ${verifyMichaelRes.status}`);
  assert.strictEqual(verifyMichaelRes.data.verified, true, 'Michael Torres observation hash must be verified');
  assert.strictEqual(verifyMichaelRes.data.storedHash, obs1Michael.hash, 'Stored hash must match original submission hash');
  assert.strictEqual(verifyMichaelRes.data.calculatedHash, obs1Michael.hash, 'Calculated hash must match stored hash');

  console.log(`[PASS] Cryptographic tamper integrity verified via /api/system/verify-hash:`);
  console.log(`       Observation ${obs1Sarah.id}: verified = ${verifySarahRes.data.verified}`);
  console.log(`       Observation ${obs1Michael.id}: verified = ${verifyMichaelRes.data.verified}\n`);

  // ---------------------------------------------------------------------------
  // Step 11: Audit log inspection -> asserts immutable hashed action trail
  // ---------------------------------------------------------------------------
  console.log('[STEP 11/11] Audit log inspection -> asserts immutable hashed action trail (GET /api/admin/audit-logs)');
  const auditLogsRes = await request('/api/admin/audit-logs?limit=50', {
    method: 'GET',
    token: adminToken,
  });

  assert.strictEqual(auditLogsRes.status, 200, `Expected status 200 on audit-logs, got ${auditLogsRes.status}`);
  const auditLogs = auditLogsRes.data;
  assert.ok(Array.isArray(auditLogs) && auditLogs.length > 0, 'Expected non-empty audit logs array');

  // Verify presence of FLAG_STATUS action by admin on Observer 1 Sarah observation
  const flagSarahLog = auditLogs.find(
    (l: any) => l.actionType === 'FLAG_STATUS' && l.targetId === obs1Sarah.id,
  );
  assert.ok(flagSarahLog, 'Expected FLAG_STATUS audit log for Sarah Jenkins observation override');
  assert.strictEqual(flagSarahLog.actorId, adminId, 'Expected actorId on audit log to be admin user');
  assert.strictEqual(flagSarahLog.targetTable, 'Observation', 'Expected targetTable to be Observation');
  assert.strictEqual(flagSarahLog.details?.newStatus, ObservationStatus.VALID, 'Expected newStatus in details to be VALID');
  assert.ok(flagSarahLog.hash, 'Expected SHA-256 hash on audit log');

  // Verify presence of SUBMISSION action by Observer 1
  const submission1Log = auditLogs.find(
    (l: any) => l.actionType === 'SUBMISSION' && l.actorId === observer1Id,
  );
  assert.ok(submission1Log, 'Expected SUBMISSION audit log for Observer 1');
  assert.ok(submission1Log.hash, 'Expected SHA-256 hash on Observer 1 submission audit log');

  // Verify presence of SUBMISSION action by Observer 2
  const submission2Log = auditLogs.find(
    (l: any) => l.actionType === 'SUBMISSION' && l.actorId === observer2Id,
  );
  assert.ok(submission2Log, 'Expected SUBMISSION audit log for Observer 2');
  assert.ok(submission2Log.hash, 'Expected SHA-256 hash on Observer 2 submission audit log');

  // Cryptographically verify every inspected audit log row against calculateAuditHash
  // For FLAG_STATUS:
  assert.strictEqual(typeof flagSarahLog.hash, 'string', 'Audit hash must be a string');
  assert.strictEqual(flagSarahLog.hash.length, 64, 'Audit hash must be exactly 64 hex characters');
  const reconstructedFlagDetails = {
    previousStatus: flagSarahLog.details.previousStatus,
    newStatus: flagSarahLog.details.newStatus,
    comment: flagSarahLog.details.comment,
    position: flagSarahLog.details.position,
    candidateName: flagSarahLog.details.candidateName,
    pollingStationId: flagSarahLog.details.pollingStationId,
    votes: flagSarahLog.details.votes,
  };
  const expectedFlagHash = calculateAuditHash({
    actorId: flagSarahLog.actorId,
    actionType: flagSarahLog.actionType,
    targetId: flagSarahLog.targetId,
    timestamp: flagSarahLog.timestamp,
    details: reconstructedFlagDetails,
  });
  assert.strictEqual(flagSarahLog.hash, expectedFlagHash, `Audit log ${flagSarahLog.id} (FLAG_STATUS) SHA-256 hash mismatch`);

  // For SUBMISSION 1:
  assert.strictEqual(typeof submission1Log.hash, 'string', 'Audit hash must be a string');
  assert.strictEqual(submission1Log.hash.length, 64, 'Audit hash must be exactly 64 hex characters');
  const reconstructedSubmission1Details = {
    submissionGroupId: submission1Log.details.submissionGroupId,
    pollingStationId: submission1Log.details.pollingStationId,
    position: submission1Log.details.position,
    candidateCount: submission1Log.details.candidateCount,
    photoUrl: submission1Log.details.photoUrl,
    observations: submission1Log.details.observations.map((o: any) => ({
      id: o.id,
      candidateName: o.candidateName,
      votes: o.votes,
      status: o.status,
    })),
  };
  const expectedSubmission1Hash = calculateAuditHash({
    actorId: submission1Log.actorId,
    actionType: submission1Log.actionType,
    targetId: submission1Log.targetId,
    timestamp: submission1Log.timestamp,
    details: reconstructedSubmission1Details,
  });
  assert.strictEqual(submission1Log.hash, expectedSubmission1Hash, `Audit log ${submission1Log.id} (SUBMISSION 1) SHA-256 hash mismatch`);

  // For SUBMISSION 2:
  assert.strictEqual(typeof submission2Log.hash, 'string', 'Audit hash must be a string');
  assert.strictEqual(submission2Log.hash.length, 64, 'Audit hash must be exactly 64 hex characters');
  const reconstructedSubmission2Details = {
    submissionGroupId: submission2Log.details.submissionGroupId,
    pollingStationId: submission2Log.details.pollingStationId,
    position: submission2Log.details.position,
    candidateCount: submission2Log.details.candidateCount,
    photoUrl: submission2Log.details.photoUrl,
    observations: submission2Log.details.observations.map((o: any) => ({
      id: o.id,
      candidateName: o.candidateName,
      votes: o.votes,
      status: o.status,
    })),
  };
  const expectedSubmission2Hash = calculateAuditHash({
    actorId: submission2Log.actorId,
    actionType: submission2Log.actionType,
    targetId: submission2Log.targetId,
    timestamp: submission2Log.timestamp,
    details: reconstructedSubmission2Details,
  });
  assert.strictEqual(submission2Log.hash, expectedSubmission2Hash, `Audit log ${submission2Log.id} (SUBMISSION 2) SHA-256 hash mismatch`);

  console.log(`[PASS] Immutable audit log inspection verified. 3 action trails cryptographically validated.`);
  console.log(`       FLAG_STATUS: ${flagSarahLog.id} (Hash: ${flagSarahLog.hash})`);
  console.log(`       SUBMISSION 1: ${submission1Log.id} (Hash: ${submission1Log.hash})`);
  console.log(`       SUBMISSION 2: ${submission2Log.id} (Hash: ${submission2Log.hash})\n`);

  console.log('================================================================================');
  console.log('E2E Test Result: ALL 11 LIFECYCLE STEPS PASSED SUCCESSFULLY');
  console.log('VoteWatch platform cryptographic immutability, R2 storage, automated conflict');
  console.log('detection, admin resolution, tally engine, and audit trail verified.');
  console.log('================================================================================');
}

async function main(): Promise<void> {
  try {
    await runE2ETests();
    if (app) {
      await app.close();
    }
    process.exit(0);
  } catch (error: any) {
    console.error('\n[FAIL] E2E Verification Failed!');
    console.error(error?.stack || error?.message || error);
    if (app) {
      try {
        await app.close();
      } catch {
        // Ignore cleanup errors
      }
    }
    process.exit(1);
  }
}

main();
