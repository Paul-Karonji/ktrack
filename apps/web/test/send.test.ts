import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Draft, deleteDraft, draftKey, getDraft, listDrafts, saveDraft } from '@/lib/drafts';
import { SENT_EVENT, sendDraft } from '@/lib/send';

const draft = (): Draft => ({
  key: 'u:s:c',
  userId: 'u',
  stationId: 's',
  stationName: 'S',
  contestId: 'c',
  contestName: 'C',
  votes: { a: '5' },
  photo: new Blob(['x']),
  photoId: null,
  clientKey: 'key-1',
  correctsId: null,
  queued: false,
  error: null,
  updatedAt: 0,
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => deleteDraft('u:s:c'));

describe('sending a report', () => {
  it('keeps the draft when the upload fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await sendDraft(draft())).toEqual({ state: 'waiting', saved: true });
    expect(await getDraft('u:s:c')).toMatchObject({ queued: true, votes: { a: '5' }, photoId: null });
  });

  it('does not upload the photo twice, and reuses the same key', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(201, { id: 'photo-1' }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(json(201, { id: 'report-1' }));
    vi.stubGlobal('fetch', fetcher);
    await sendDraft(draft());
    const saved = (await getDraft('u:s:c'))!;
    expect(saved.photoId).toBe('photo-1');
    expect((await sendDraft(saved)).state).toBe('sent');
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(['/api/photos', '/api/submissions', '/api/submissions']);
    expect(JSON.parse(fetcher.mock.calls[2][1].body).clientKey).toBe('key-1');
    expect(await listDrafts('u')).toEqual([]);
  });

  it('stops retrying and keeps the reason when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(403, { message: 'Not approved' })));
    expect(await sendDraft(draft())).toEqual({ state: 'refused', message: 'Not approved' });
    expect(await getDraft('u:s:c')).toMatchObject({ queued: false, error: 'Not approved' });
  });

  it('keeps the report queued when the session has ended', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { message: 'expired' })));
    expect(await sendDraft(draft())).toEqual({ state: 'waiting', saved: true });
    expect((await getDraft('u:s:c'))!.queued).toBe(true);
  });

  it('runs one send at a time per report', async () => {
    const fetcher = vi.fn().mockImplementation(async (url: string) => json(201, { id: url }));
    vi.stubGlobal('fetch', fetcher);
    await Promise.all([sendDraft(draft()), sendDraft(draft())]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not bring back a report cleared while it was uploading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        await saveDraft({ ...draft(), clientKey: 'a-new-one', votes: { a: '9' } });
        return json(403, { message: 'Not approved' });
      }),
    );
    await sendDraft(draft());
    expect(await getDraft('u:s:c')).toMatchObject({ clientKey: 'a-new-one', votes: { a: '9' } });
  });

  it('keeps the report when a captive portal answers instead of the server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Sign in to Wi-Fi</html>', { status: 200 })));
    expect(await sendDraft(draft())).toEqual({ state: 'waiting', saved: true });
    expect(await getDraft('u:s:c')).toMatchObject({ queued: true });
  });

  it('keeps separate drafts for a correction and a new report', () => {
    expect(draftKey('u', 's', 'c', null)).not.toBe(draftKey('u', 's', 'c', 'r1'));
  });

  it('says whether a send happened in the background', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(201, { id: 'x' })));
    const heard: boolean[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<{ background: boolean }>).detail.background);
    window.addEventListener(SENT_EVENT, listen);
    await sendDraft(draft());
    await sendDraft(draft(), true);
    window.removeEventListener(SENT_EVENT, listen);
    expect(heard).toEqual([false, true]);
  });

  it('says so when an unsent report could not be saved', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await sendDraft(draft())).toEqual({ state: 'waiting', saved: false });
  });

  it('shows each person only their own drafts', async () => {
    await saveDraft(draft());
    expect(await listDrafts('someone-else')).toEqual([]);
  });
});
