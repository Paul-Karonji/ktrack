import type { Submission } from '@votewatch/shared';
import { api, errorText, isNetworkFailure } from './api';
import { Draft, deleteDraft, saveDraft } from './drafts';

export type SendResult = { state: 'sent'; report: Submission } | { state: 'waiting' } | { state: 'refused'; message: string };

const inFlight = new Map<string, Promise<SendResult>>();

/** Uploads the photo, then the figures. Each finished step is remembered. */
export function sendDraft(draft: Draft): Promise<SendResult> {
  const running = inFlight.get(draft.key);
  if (running) return running;
  const attempt = send(draft).finally(() => inFlight.delete(draft.key));
  inFlight.set(draft.key, attempt);
  return attempt;
}

async function send(draft: Draft): Promise<SendResult> {
  let current: Draft = { ...draft, queued: true, error: null };
  await saveDraft(current);
  try {
    if (!current.photoId) {
      const form = new FormData();
      form.append('file', current.photo!, 'tally-sheet.jpg');
      const photo = await api<{ id: string }>('/photos', { method: 'POST', body: form, timeoutMs: 120_000 });
      current = { ...current, photoId: photo.id };
      await saveDraft(current);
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
    await deleteDraft(current.key);
    return { state: 'sent', report };
  } catch (error) {
    // A lost session is not a refusal: keep it queued for after sign-in.
    if (isNetworkFailure(error) || (error as { status?: number }).status === 401) return { state: 'waiting' };
    const message = errorText(error);
    await saveDraft({ ...current, queued: false, error: message });
    return { state: 'refused', message };
  }
}
