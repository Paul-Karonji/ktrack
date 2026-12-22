import { describe, expect, it } from 'vitest';
import { base, Client, body, fixture, observer } from '../helpers';

async function listen() {
  const abort = new AbortController();
  const res = await fetch(`${base()}/api/tallies/stream`, { signal: abort.signal });
  const reader = res.body!.getReader();
  let text = '';
  const pump = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      text += new TextDecoder().decode(value);
    }
  })().catch(() => {});
  return { text: () => text, close: async () => (abort.abort(), pump) };
}

const waitFor = async (check: () => boolean | Promise<boolean>, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
const health = async () => (await new Client().get('/api/health')).data as { streams: number; memory: number };

describe('live updates', () => {
  it('sends updates as default message events', async () => {
    const f = await fixture();
    const who = await observer(f);
    const stream = await listen();
    await who.post('/api/submissions', await body(f, who, [1]));
    expect(await waitFor(() => stream.text().includes(`"TALLY_UPDATED","contestId":"${f.contestId}"`))).toBe(true);
    expect(stream.text()).not.toContain('event:');
    await stream.close();
  });

  it('releases every closed stream', async () => {
    const before = (await health()).streams;
    for (let i = 0; i < 200; i += 20) {
      const batch = await Promise.all(Array.from({ length: 20 }, listen));
      await Promise.all(batch.map((s) => s.close()));
    }
    expect(await waitFor(async () => (await health()).streams === before)).toBe(true);
  }, 120_000);
});
