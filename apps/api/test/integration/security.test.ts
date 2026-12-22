import { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { PASSWORD, Client, admin, body, fixture, observer, observers, photo, signup, submit } from '../helpers';
import { startApi, testEnv } from '../server';

const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DB_URL! } } });
afterAll(() => db.$disconnect());

function token(payload: object, secret: string) {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${part({ alg: 'HS256', typ: 'JWT' })}.${part(payload)}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}
const withCookie = (value: string) => {
  const client = new Client();
  client.cookies.set('vw_session', value);
  return client;
};

describe('access control', () => {
  it('requires approval of the account and of the station', async () => {
    const f = await fixture();
    const who = await signup();
    expect((await who.upload()).status).toBe(403);
    const request = await who.post('/api/me/assignments', { pollingStationId: f.stationId });
    expect(request.data.status).toBe('PENDING');
    await f.admin.patch(`/api/admin/observers/${who.id}/status`, { status: 'APPROVED' });
    expect((await submit(f, who, [1])).status).toBe(403);
    await f.admin.patch(`/api/admin/assignments/${request.data.id}`, { status: 'APPROVED' });
    expect((await submit(f, who, [1])).status).toBe(201);
  });

  it('limits how many station requests can wait at once', async () => {
    const f = await fixture();
    const who = await signup();
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const station = await f.admin.post('/api/admin/stations', { name: `Flood ${who.username} ${i}` });
      seen.push((await who.post('/api/me/assignments', { pollingStationId: station.data.id })).status);
    }
    expect(seen).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('keeps observers and visitors out of admin routes', async () => {
    const who = await signup();
    for (const path of ['observers', 'submissions', 'conflicts', 'audit', 'audit/verify', 'summary']) {
      expect((await who.get(`/api/admin/${path}`)).status, path).toBe(403);
      expect((await new Client().get(`/api/admin/${path}`)).status, path).toBe(401);
    }
    expect((await who.post('/api/admin/stations', { name: 'Fake station' })).status).toBe(403);
    expect((await who.post('/api/polling-stations', { name: 'Fake station' })).status).toBe(404);
    expect((await new Client().upload()).status).toBe(401);
    expect((await new Client().get('/api/me/submissions')).status).toBe(401);
  });

  it('rejects forged, expired and unsigned tokens', async () => {
    const boss = await admin();
    const sub = boss.id;
    const exp = Math.floor(Date.now() / 1000) + 600;
    const secret = process.env.TEST_JWT_SECRET!;
    expect((await withCookie(token({ sub, tv: 99, exp }, 'votewatch-jwt-secret-key-2026')).get('/api/auth/me')).status).toBe(401);
    const row = await db.user.findUniqueOrThrow({ where: { id: sub } });
    expect((await withCookie(token({ sub, tv: row.tokenVersion, exp }, secret)).get('/api/auth/me')).status).toBe(200);
    expect((await withCookie(token({ sub, tv: row.tokenVersion, exp: 1000 }, secret)).get('/api/auth/me')).status).toBe(401);
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub, tv: row.tokenVersion })).toString('base64url')}.`;
    expect((await withCookie(none).get('/api/auth/me')).status).toBe(401);
  });

  it('cuts off a suspended observer and a logged-out cookie immediately', async () => {
    const f = await fixture();
    const who = await observer(f);
    const stolen = withCookie(who.cookies.get('vw_session')!);
    expect((await who.post('/api/auth/logout')).status).toBe(204);
    expect((await stolen.get('/api/auth/me')).status).toBe(401);
    await who.login(who.username, PASSWORD);
    await f.admin.patch(`/api/admin/observers/${who.id}/status`, { status: 'SUSPENDED' });
    expect((await who.get('/api/me/submissions')).status).toBe(401);
    expect((await new Client().login(who.username, PASSWORD)).status).toBe(403);
  });

  it('blocks requests without the CSRF token or from another site', async () => {
    const who = await signup();
    const bare = withCookie(who.cookies.get('vw_session')!);
    expect((await bare.post('/api/auth/logout')).status).toBe(403);
    const cross = await who.request('/api/auth/logout', { method: 'POST', body: {}, headers: { origin: 'https://evil.example' } });
    expect(cross.status).toBe(403);
    const login = await new Client().request('/api/auth/login', {
      method: 'POST',
      body: { username: who.username, password: PASSWORD },
      headers: { origin: 'https://evil.example' },
    });
    expect(login.status).toBe(403);
  });

  it('sets hardened cookies and headers', async () => {
    const res = await new Client().post('/api/auth/login', { username: 'admin', password: 'test-admin-password-1' });
    const session = res.headers.getSetCookie().find((c) => c.startsWith('vw_session='))!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/SameSite=Strict/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toBeTruthy();
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(JSON.stringify(res.data)).not.toMatch(/passwordHash|token|hash/i);
  });
});

describe('passwords', () => {
  it('locks an account after five wrong passwords, even for the right one', async () => {
    const who = await signup();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await new Client().login(who.username, 'wrong-password')).status);
    expect(statuses).toEqual([401, 401, 401, 401, 429, 429]);
    expect((await new Client().login(who.username, PASSWORD)).status).toBe(429);
  });

  it('limits sign-in attempts from one address even when the username changes each time', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), LOGINS_PER_ADDRESS_PER_MINUTE: '4' });
    try {
      const seen = [];
      for (let i = 0; i < 6; i++) seen.push((await new Client(api.url).login(`sprayed_${i}`, 'wrong-password')).status);
      expect(seen).toEqual([401, 401, 401, 401, 429, 429]);
    } finally {
      api.process.kill();
    }
  });

  it('cannot be used by a stranger to lock someone out', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), TRUST_PROXY: '1' });
    try {
      const owner = await signup();
      const phone = new Client(api.url);
      expect((await phone.login(owner.username, PASSWORD)).status).toBe(200);
      const from = (address: string, password: string, client = new Client(api.url)) =>
        client.request('/api/auth/login', {
          method: 'POST',
          body: { username: owner.username, password },
          headers: { 'x-forwarded-for': address },
        });
      // One address runs out of tries; another is unaffected.
      for (let i = 0; i < 6; i++) await from('10.0.0.1', 'wrong-password');
      expect((await from('10.0.0.1', PASSWORD)).status).toBe(429);
      expect((await from('10.0.0.2', PASSWORD)).status).toBe(200);
      // Guessing spread over many addresses pauses the account for strangers only.
      for (let a = 10; a < 21; a++) for (let i = 0; i < 5; i++) await from(`10.0.1.${a}`, 'wrong-password');
      expect((await from('10.0.2.1', PASSWORD)).status).toBe(429);
      expect((await from('10.0.2.2', PASSWORD, phone)).status).toBe(200);
    } finally {
      api.process.kill();
    }
  }, 120_000);

  it('lets a known device in while a stranger shares its address', async () => {
    const owner = await signup();
    const phone = new Client();
    expect((await phone.login(owner.username, PASSWORD)).status).toBe(200);
    // Default settings: every request appears to come from the same proxy.
    for (let i = 0; i < 6; i++) await new Client().login(owner.username, 'wrong-password');
    expect((await new Client().login(owner.username, PASSWORD)).status).toBe(429);
    expect((await phone.login(owner.username, PASSWORD)).status).toBe(200);
  });

  it('resets through a one-time password that must be changed', async () => {
    const boss = await admin();
    const who = await signup();
    const { temporaryPassword } = (await boss.post(`/api/admin/observers/${who.id}/reset-password`)).data;
    expect((await who.get('/api/auth/me')).status).toBe(401);
    expect((await who.login(who.username, temporaryPassword)).data.mustChangePassword).toBe(true);
    expect((await who.get('/api/me/submissions')).status).toBe(403);
    const changed = await who.post('/api/auth/password', { currentPassword: temporaryPassword, newPassword: 'a-new-long-password' });
    expect(changed.status).toBe(204);
    expect((await who.get('/api/me/submissions')).status).toBe(200);
  });

  it('gives the same answer for unknown users and wrong passwords', async () => {
    const who = await signup();
    const a = await new Client().login(who.username, 'wrong-password');
    const b = await new Client().login('nobody_here', 'wrong-password');
    expect([a.status, a.data.message]).toEqual([b.status, b.data.message]);
  });
});

describe('evidence and records', () => {
  it('accepts only real images up to 5 MB, judged by their bytes', async () => {
    const who = await observer(await fixture());
    expect((await who.upload(Buffer.from('<svg onload=alert(1)>'))).status).toBe(400);
    expect((await who.upload(Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
    // Right magic bytes, but not a picture.
    expect((await who.upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]))).status).toBe(400);
  });

  it('only accepts the observer’s own unused upload', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    const mine = await body(f, a, [5]);
    expect((await b.post('/api/submissions', mine)).status).toBe(400);
    expect((await a.post('/api/submissions', mine)).status).toBe(201);
    const other = await fixture();
    const request = await a.post('/api/me/assignments', { pollingStationId: other.stationId });
    await other.admin.patch(`/api/admin/assignments/${request.data.id}`, { status: 'APPROVED' });
    expect((await submit(other, a, [5], { photoId: mine.photoId })).status).toBe(400);
    expect((await a.post('/api/submissions', { ...(await body(f, a, [5])), photoUrl: 'https://evil.example/x.jpg' })).status).toBe(400);
  });

  it('strips camera metadata from stored photos', async () => {
    const who = await observer(await fixture());
    const withGps = await sharp(photo(32))
      .withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '1/1 17/1 0/1' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const uploaded = (await who.upload(withGps)).data;
    const row = await db.photo.findUniqueOrThrow({ where: { id: uploaded.id } });
    const stored = readFileSync(path.join(process.env.TEST_PHOTO_DIR!, row.key));
    expect((await sharp(stored).metadata()).exif).toBeUndefined();
  });

  it('refuses the same picture from a second observer', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    const picture = photo(32);
    const first = (await a.upload(picture)).data.id;
    expect((await submit(f, a, [5], { photoId: first })).status).toBe(201);
    const copied = (await b.upload(picture)).data.id;
    expect((await submit(f, b, [5], { photoId: copied })).status).toBe(400);
  });

  it('limits how many reports one observer can file for a station', async () => {
    const f = await fixture();
    const who = await observer(f);
    const seen = [];
    for (let i = 0; i < 11; i++) seen.push((await submit(f, who, [5])).status);
    expect(seen).toEqual([...Array(10).fill(201), 422]);
  });

  it('does not publish rejected reports', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    await submit(f, a, [5]);
    const bad = (await submit(f, b, [5])).data;
    await f.admin.patch(`/api/admin/submissions/${bad.id}/review`, { status: 'INVALID', comment: 'Abusive photo' });
    const shown = (await new Client().get(`/api/results/stations/${f.stationId}?contestId=${f.contestId}`)).data.evidence;
    expect(shown.map((r: any) => r.id)).not.toContain(bad.id);
    expect(shown).toHaveLength(1);
  });

  it('detects a photo replaced in storage', async () => {
    const f = await fixture();
    const who = await observer(f);
    const report = (await submit(f, who, [5])).data;
    const ok = (await new Client().get(`/api/submissions/${report.id}/verify`)).data;
    expect(ok).toMatchObject({ recordIntact: true, photoIntact: true });

    const row = await db.photo.findUniqueOrThrow({ where: { id: report.photo.id } });
    const pending = await body(f, who, [6], { correctsId: report.id });
    const next = await db.photo.findUniqueOrThrow({ where: { id: pending.photoId } });
    for (const stored of [row, next]) writeFileSync(path.join(process.env.TEST_PHOTO_DIR!, stored.key), photo());

    expect((await new Client().get(`/api/submissions/${report.id}/verify`)).data.photoIntact).toBe(false);
    expect((await who.post('/api/submissions', pending)).status).toBe(409);
    expect(readdirSync(path.join(process.env.TEST_PHOTO_DIR!, 'photos')).length).toBeGreaterThan(0);
  });

  it('blocks edits and deletes at the database', async () => {
    const f = await fixture();
    const report = (await submit(f, await observer(f), [5])).data;
    const where = { submissionId: report.id };
    await expect(db.voteEntry.updateMany({ where, data: { votes: 6 } })).rejects.toThrow(/immutable/);
    await expect(db.voteEntry.deleteMany({ where })).rejects.toThrow(/immutable/);
    await expect(db.submission.update({ where: { id: report.id }, data: { hash: 'x' } })).rejects.toThrow(/immutable/);
    await expect(db.submission.delete({ where: { id: report.id } })).rejects.toThrow(/immutable/);
    await expect(db.photo.update({ where: { id: report.photo.id }, data: { sha256: 'x' } })).rejects.toThrow(/immutable/);
    await expect(db.auditLog.deleteMany({})).rejects.toThrow(/immutable/);
    await expect(db.$executeRawUnsafe('TRUNCATE "AuditLog"')).rejects.toThrow(/immutable/);
  });

  it('verifies the audit chain and notices tampering even with the trigger off', async () => {
    const boss = await admin();
    const before = (await boss.get('/api/admin/audit/verify')).data;
    expect(before).toMatchObject({ valid: true, brokenAtSeq: null });
    expect(before.entries).toBeGreaterThan(0);

    const victim = await db.auditLog.findFirstOrThrow({ orderBy: { seq: 'asc' } });
    const toggle = (mode: string) => db.$executeRawUnsafe(`ALTER TABLE "AuditLog" ${mode} TRIGGER vw_audit_change`);
    await toggle('DISABLE');
    await db.auditLog.update({ where: { seq: victim.seq }, data: { action: 'FORGED' } });
    const after = (await boss.get('/api/admin/audit/verify')).data;
    await db.auditLog.update({ where: { seq: victim.seq }, data: { action: victim.action } });
    await toggle('ENABLE');
    expect(after).toMatchObject({ valid: false, brokenAtSeq: victim.seq });
    expect((await boss.get('/api/admin/audit/verify')).data.valid).toBe(true);
  });

  it('has row level security on every table', async () => {
    const off = await db.$queryRaw<{ relname: string }[]>`
      SELECT relname::text AS relname FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity`;
    expect(off).toEqual([]);
  });

  it('never names observers on public pages', async () => {
    const f = await fixture();
    const who = await observer(f);
    await submit(f, who, [5]);
    const visitor = new Client();
    for (const url of [
      `/api/results?contestId=${f.contestId}`,
      `/api/results/stations?contestId=${f.contestId}`,
      `/api/results/stations/${f.stationId}?contestId=${f.contestId}`,
    ]) {
      const text = JSON.stringify((await visitor.get(url)).data);
      expect(text).not.toContain(who.username);
      expect(text).not.toContain(who.id);
    }
  });

  it('answers bad input without internal details', async () => {
    for (const res of [
      await new Client().get('/api/results?contestId=1%27%20OR%201=1'),
      await new Client().request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: undefined }),
      await new Client().post('/api/auth/login', { username: 'x'.repeat(100_000), password: 'y' }),
    ]) {
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(JSON.stringify(res.data)).not.toMatch(/prisma|stack|at \w+ \(/i);
    }
  });
});

describe('rate limits and configuration', () => {
  it('limits repeated sign-in attempts from one address', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), AUTH_RATE_LIMIT_PER_MINUTE: '3' });
    try {
      const seen = [];
      for (let i = 0; i < 5; i++) seen.push((await new Client(api.url).login('nobody_here', 'wrong-password')).status);
      expect(seen).toEqual([401, 401, 401, 429, 429]);
      // Logs carry no credentials or usernames.
      expect(api.output()).not.toMatch(/wrong-password|nobody_here|vw_session/);
    } finally {
      api.process.kill();
    }
  });

  it('does not let a session cookie buy more sign-ups', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), SIGNUPS_PER_HOUR: '2' });
    try {
      const client = new Client(api.url);
      const seen = [];
      // The same client keeps the cookie that each sign-up returns.
      for (let i = 0; i < 3; i++) {
        const body = { username: `again_${Date.now()}_${i}`, password: PASSWORD };
        seen.push((await client.post('/api/auth/signup', body)).status);
      }
      expect(seen).toEqual([201, 201, 429]);
    } finally {
      api.process.kill();
    }
  });

  it('refuses a malformed sign-in body without a server error', async () => {
    for (const username of [{ toString: 1 }, ['a'], 42]) {
      expect((await new Client().post('/api/auth/login', { username, password: 'x' })).status).toBe(400);
    }
  });

  it('limits password changes from one address across accounts', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), LOGINS_PER_ADDRESS_PER_MINUTE: '3' });
    try {
      const seen = [];
      for (let i = 0; i < 4; i++) {
        const client = new Client(api.url);
        await client.post('/api/auth/signup', { username: `pw_${Date.now()}_${i}`, password: PASSWORD });
        const body = { currentPassword: 'wrong-password', newPassword: 'another-long-password' };
        seen.push((await client.post('/api/auth/password', body)).status);
      }
      expect(seen).toEqual([403, 403, 403, 429]);
    } finally {
      api.process.kill();
    }
  });

  it('limits sign-up however the address is capitalised', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), SIGNUPS_PER_HOUR: '2' });
    try {
      const client = new Client(api.url);
      const seen = [];
      for (const [i, route] of ['signup', 'SIGNUP', 'signUp', 'signup/'].entries()) {
        const body = { username: `case_${Date.now()}_${i}`, password: PASSWORD };
        seen.push((await client.post(`/api/auth/${route}`, body)).status);
      }
      expect(seen).toEqual([201, 201, 429, 429]);
    } finally {
      api.process.kill();
    }
  });

  it('limits sign-ins from a known device too, however the username is spaced', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), LOGINS_PER_ADDRESS_PER_MINUTE: '4', AUTH_RATE_LIMIT_PER_MINUTE: '4' });
    try {
      const owner = new Client(api.url);
      const username = `device_${Date.now()}`;
      await owner.post('/api/auth/signup', { username, password: PASSWORD });
      const seen = [];
      for (let i = 0; i < 6; i++) seen.push((await owner.login(' '.repeat(i) + username, PASSWORD)).status);
      expect(seen).toEqual([200, 200, 200, 200, 429, 429]);
    } finally {
      api.process.kill();
    }
  });

  it('limits how fast one address can register accounts', async () => {
    const api = await startApi({ ...testEnv(process.env.TEST_DB_URL!), SIGNUPS_PER_HOUR: '2' });
    try {
      const seen = [];
      for (let i = 0; i < 3; i++) {
        const body = { username: `flood_${Date.now()}_${i}`, password: PASSWORD };
        seen.push((await new Client(api.url).post('/api/auth/signup', body)).status);
      }
      expect(seen).toEqual([201, 201, 429]);
    } finally {
      api.process.kill();
    }
  });

  it.each([
    ['a missing secret', { JWT_SECRET: '' }, 'JWT_SECRET'],
    ['a short secret', { JWT_SECRET: 'short' }, 'JWT_SECRET'],
    ['the example secret', { JWT_SECRET: 'replace-with-a-secure-random-secret-key-32charsmin!' }, 'JWT_SECRET'],
    ['a missing database', { DATABASE_URL: '' }, 'DATABASE_URL'],
    ['insecure cookies in production', { NODE_ENV: 'production', COOKIE_SECURE: 'false' }, 'COOKIE_SECURE'],
    ['no trusted proxy in production', { NODE_ENV: 'production', TRUST_PROXY: '0' }, 'TRUST_PROXY'],
  ])('refuses to start with %s', async (_, override, name) => {
    await expect(startApi({ ...testEnv(process.env.TEST_DB_URL!), ...override })).rejects.toThrow(name);
  });
});
