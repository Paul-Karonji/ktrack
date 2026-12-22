/**
 * Unsent reports are written to the phone on every change, photo included, so a
 * dropped connection, a closed tab or an expired session loses nothing.
 */
export interface Draft {
  /** userId:stationId:contestId:(corrected report or "new") */
  key: string;
  userId: string;
  stationId: string;
  stationName: string;
  contestId: string;
  contestName: string;
  votes: Record<string, string>;
  photo: Blob | null;
  /** Set once the photo has reached the server. */
  photoId: string | null;
  /** Fixed for the life of the draft, so a retry cannot create a duplicate. */
  clientKey: string;
  correctsId: string | null;
  /** The observer pressed send; keep trying until the server answers. */
  queued: boolean;
  /** Why the server refused it, if it did. */
  error: string | null;
  updatedAt: number;
}

export const draftKey = (userId: string, stationId: string, contestId: string, correctsId: string | null) =>
  `${userId}:${stationId}:${contestId}:${correctsId ?? 'new'}`;

const STORE = 'drafts';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('votewatch', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const announce = () => window.dispatchEvent(new Event('vw:drafts'));

export const getDraft = (key: string) => run<Draft | undefined>('readonly', (s) => s.get(key));

export async function listDrafts(userId: string): Promise<Draft[]> {
  const all = await run<Draft[]>('readonly', (s) => s.getAll());
  return all.filter((d) => d.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveDraft(draft: Draft): Promise<void> {
  await run('readwrite', (s) => s.put({ ...draft, updatedAt: Date.now() }));
  announce();
}

export async function deleteDraft(key: string): Promise<void> {
  await run('readwrite', (s) => s.delete(key));
  announce();
}
