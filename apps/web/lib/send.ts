import type { Submission } from '@votewatch/shared';
import { api, errorText, isNetworkFailure } from './api';
import { Draft, deleteDraft, getDraft, saveDraft } from './drafts';

export type SendResult = { state: 'sent'; report: Submission } | { state: 'waiting'; saved: boolean } | { state: 'refused'; message: string };

const inFlight = new Map<string, Promise<SendResult>>();

/** Fired after every attempt, including ones made in the background. */
export const SENT_EVENT = 'vw:sent';
export const isSending = (key: string) => inFlight.has(key);

/** Uploads the photo, then the figures. Each finished step is remembered. */
export function sendDraft(draft: Draft, background = false): Promise<SendResult> {
  const running = inFlight.get(draft.key);
  if (running) return running;
  const attempt = send(draft)
    .finally(() => inFlight.delete(draft.key))
    .then((result) => {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SENT_EVENT, { detail: { key: draft.key, result, background } }));
      return result;
    });
  inFlight.set(draft.key, attempt);
  return attempt;
}

/** Storage being full or blocked must not stop a report from being sent. */
const keep = (draft: Draft) =>
  saveDraft(draft).then(
    () => true,
    () => false,
  );

/** True unless the saved copy was cleared or replaced while we were sending. */
async function stillCurrent(draft: Draft): Promise<boolean> {
  try {
    const saved = await getDraft(draft.key);
    return !saved || saved.clientKey === draft.clientKey;
  } catch {
    return true;
  }
}

async function send(draft: Draft): Promise<SendResult> {
  let current: Draft = { ...draft, queued: true, error: null };
  let saved = await keep(current);
  try {
    if (!current.photoId) {
      const form = new FormData();
      form.append('file', current.photo!, 'tally-sheet.jpg');
      const photo = await api<{ id: string }>('/photos', { method: 'POST', body: form, timeoutMs: 120_000 });
      current = { ...current, photoId: photo.id };
      if (await stillCurrent(current)) saved = await keep(current);
    }
    const report = await api<Submission>('/submissions', {
      method: 'POST',
      body: {
        clientKey: current.clientKey,
        pollingStationId: current.stationId,
        contestId: current.contestId,
        photoId: current.photoId,
        correctsId: current.correctsId,
        entries: Object.entries(current.votes).map(([candidateId, votes]) => ({ candidateId, votes: Number(votes) })),
      },
    });
    if (await stillCurrent(current)) await deleteDraft(current.key).catch(() => {});
    return { state: 'sent', report };
  } catch (error) {
    const message = errorText(error);
    const status = (error as { status?: number }).status;
    // Signing in again or choosing a new password fixes these, so keep it queued.
    if (isNetworkFailure(error) || status === 401 || /temporary password|security token/i.test(message)) return { state: 'waiting', saved };
    // If the server no longer accepts the upload, send the kept photo again next time.
    const photoId = current.photo && /photo/i.test(message) ? null : current.photoId;
    if (await stillCurrent(current)) await keep({ ...current, photoId, queued: false, error: message });
    return { state: 'refused', message };
  }
}
