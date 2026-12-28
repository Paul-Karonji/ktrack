import { randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { expect } from 'vitest';

export const base = () => process.env.TEST_API_URL!;

/** A tiny HTTP client that keeps cookies and sends the CSRF header like a browser. */
export class Client {
  cookies = new Map<string, string>();
  id = '';
  username = '';

  constructor(private readonly url = base()) {}

  async request(path: string, init: { method?: string; body?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = {};
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const csrf = this.cookies.get('vw_csrf');
    if (csrf) headers['x-csrf-token'] = csrf;
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(this.url + path, {
      method: init.method ?? 'GET',
      headers: { ...headers, ...init.headers },
      body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [name, value] = pair.split('=');
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    const text = await res.text();
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, headers: res.headers };
  }

  get = (path: string) => this.request(path);
  post = (path: string, body: unknown = {}) => this.request(path, { method: 'POST', body });
  patch = (path: string, body: unknown) => this.request(path, { method: 'PATCH', body });

  async login(username: string, password: string) {
    const res = await this.post('/api/auth/login', { username, password });
    if (res.status === 200) Object.assign(this, { id: res.data.id, username });
    return res;
  }

  upload(bytes: Uint8Array = photo()) {
    const form = new FormData();
    form.append('file', new Blob([bytes as BlobPart], { type: 'image/jpeg' }), 'sheet.jpg');
    return this.request('/api/photos', { method: 'POST', form });
  }
}

/** A real, decodable picture of random noise, different every time. */
export function photo(edge = 16): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(edge, 0);
  header.writeUInt32BE(edge, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: edge }, () => Buffer.concat([Buffer.from([0]), randomBytes(edge * 3)])));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
export const PASSWORD = 'correct-horse-battery';
const unique = () => randomBytes(5).toString('hex');

export async function admin(url?: string): Promise<Client> {
  const client = new Client(url);
  expect((await client.login('admin', 'test-admin-password-1')).status).toBe(200);
  return client;
}

export async function signup(url?: string): Promise<Client> {
  const client = new Client(url);
  const username = `obs_${unique()}`;
  const res = await client.post('/api/auth/signup', { username, password: PASSWORD });
  expect(res.status).toBe(201);
  Object.assign(client, { id: res.data.id, username });
  return client;
}

export interface Fixture {
  admin: Client;
  contestId: string;
  stationId: string;
  candidates: string[];
}

/** A fresh contest and station, so tests never see each other's figures. */
export async function fixture(registeredVoters: number | null = 1000): Promise<Fixture> {
  const boss = await admin();
  const contest = await boss.post('/api/admin/contests', { name: `Contest ${unique()}` });
  const candidates: string[] = [];
  for (const name of ['Akinyi', 'Barasa', 'Chebet']) {
    candidates.push((await boss.post('/api/admin/candidates', { contestId: contest.data.id, name })).data.id);
  }
  const station = await boss.post('/api/admin/stations', { name: `Station ${unique()}`, registeredVoters });
  return { admin: boss, contestId: contest.data.id, stationId: station.data.id, candidates };
}

/** An approved observer assigned to the fixture's station. */
export async function observer(f: Fixture, url?: string): Promise<Client> {
  const client = await signup(url);
  await f.admin.patch(`/api/admin/observers/${client.id}/status`, { status: 'APPROVED' });
  const request = await client.post('/api/me/assignments', { pollingStationId: f.stationId });
  await f.admin.patch(`/api/admin/assignments/${request.data.id}`, { status: 'APPROVED' });
  return client;
}

export async function observers(f: Fixture, n: number): Promise<Client[]> {
  const list: Client[] = [];
  for (let i = 0; i < n; i++) list.push(await observer(f));
  return list;
}

/** Figures are given for the whole ballot: missing ones are zero. */
export async function body(f: Fixture, client: Client, votes: number[], extra: Record<string, unknown> = {}) {
  const uploaded = await client.upload();
  expect(uploaded.status).toBe(201);
  return {
    clientKey: randomUUID(),
    pollingStationId: f.stationId,
    contestId: f.contestId,
    photoId: uploaded.data.id,
    entries: f.candidates.map((candidateId, i) => ({ candidateId, votes: votes[i] ?? 0 })),
    ...extra,
  };
}

export async function submit(f: Fixture, client: Client, votes: number[], extra: Record<string, unknown> = {}) {
  return client.post('/api/submissions', await body(f, client, votes, extra));
}

export async function results(f: Fixture) {
  const totals = (await new Client().get(`/api/results?contestId=${f.contestId}`)).data;
  const station = (await new Client().get(`/api/results/stations?contestId=${f.contestId}`)).data.items[0];
  return { total: totals.totalVotes as number, stations: totals.stations, station };
}

export async function openConflict(f: Fixture) {
  const list = (await f.admin.get('/api/admin/conflicts?pageSize=100')).data.items;
  return list.find((c: any) => c.station.id === f.stationId);
}

/** Resolves the fixture's open conflict, having seen every report in it. */
export async function resolve(f: Fixture, acceptedSubmissionId: string | null, comment = 'Checked against the sheet') {
  const conflict = await openConflict(f);
  return f.admin.post(`/api/admin/conflicts/${conflict.id}/resolve`, {
    acceptedSubmissionId,
    comment,
    seenSubmissionIds: conflict.submissions.map((s: any) => s.id),
  });
}

export async function statuses(f: Fixture): Promise<Record<string, string>> {
  const list = (await f.admin.get(`/api/admin/submissions?stationId=${f.stationId}&pageSize=100`)).data.items;
  return Object.fromEntries(list.map((s: any) => [s.id, s.status]));
}
