'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, ImageUp } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Contest, Page, SessionUser, Station, Submission } from '@votewatch/shared';
import { Guard } from '@/components/guard';
import { useContests } from '@/components/results-view';
import { Button, Dialog, Empty, ErrorState, Field, Loading, Notice, PageHeader, ReportBadge, VoteTable } from '@/components/ui';
import { api } from '@/lib/api';
import { Draft, deleteDraft, draftKey, getDraft, listDrafts, saveDraft } from '@/lib/drafts';
import { compressPhoto } from '@/lib/image';
import { useAssignments } from '@/lib/queries';
import { SENT_EVENT, SendResult, isSending, sendDraft } from '@/lib/send';

function useDrafts(userId: string) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  useEffect(() => {
    const load = () => void listDrafts(userId).then(setDrafts).catch(() => {});
    load();
    window.addEventListener('vw:drafts', load);
    return () => window.removeEventListener('vw:drafts', load);
  }, [userId]);
  return drafts;
}

function PhotoPicker({ photo, keep, onPick, disabled }: { photo: Blob | null; keep?: string; onPick: (b: Blob) => void; disabled: boolean }) {
  const [preview, setPreview] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) return setPreview('');
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProblem('');
    try {
      onPick(await compressPhoto(file));
    } catch {
      setProblem('That file could not be read as a photo. Try the camera or a JPEG image');
    } finally {
      setBusy(false);
    }
  };
  const input = (ref: React.RefObject<HTMLInputElement | null>, label: string, capture?: 'environment') => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      capture={capture}
      aria-label={label}
      className="sr-only"
      tabIndex={-1}
      onChange={(e) => {
        void take(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );
  const shown = preview || keep;

  return (
    <div>
      {shown && (
        <img src={shown} alt="The tally sheet you are about to send" className="mb-3 max-h-80 w-full rounded border border-rule bg-paper object-contain" />
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="btn-secondary" busy={busy} busyLabel="Preparing…" disabled={disabled} onClick={() => camera.current?.click()}>
          <Camera aria-hidden className="h-5 w-5" /> {shown ? 'Retake' : 'Take photo'}
        </Button>
        <Button className="btn-secondary" disabled={disabled || busy} onClick={() => files.current?.click()}>
          <ImageUp aria-hidden className="h-5 w-5" /> Choose from phone
        </Button>
      </div>
      {input(camera, 'Take a photo of the tally sheet', 'environment')}
      {input(files, 'Choose a photo of the tally sheet')}
      {problem && <p role="alert" className="mt-2 font-semibold text-danger">{problem}</p>}
    </div>
  );
}

interface FormProps {
  user: SessionUser;
  stations: Station[];
  contests: Contest[];
  initialStation: string;
  original: Submission | null;
}

function ReportForm({ user, stations, contests, initialStation, original }: FormProps) {
  const client = useQueryClient();
  const drafts = useDrafts(user.id);
  const [stationId, setStationId] = useState(original?.station.id ?? (stations.some((s) => s.id === initialStation) ? initialStation : stations[0].id));
  const [contestId, setContestId] = useState(original?.contest.id ?? contests[0].id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ report?: Submission; waiting?: boolean; refused?: string }>({});
  const [reviewing, setReviewing] = useState(false);
  const [changed, setChanged] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const receipt = useRef<HTMLHeadingElement>(null);
  useEffect(() => receipt.current?.focus(), [outcome.report]);
  // The station or contest of an old report may no longer be open.
  const station = stations.find((s) => s.id === stationId) ?? stations[0];
  const contest = contests.find((c) => c.id === contestId) ?? contests[0];
  const key = draftKey(user.id, station.id, contest.id, original?.id ?? null);

  const fresh = useCallback(
    (): Draft => ({
      key,
      userId: user.id,
      stationId: station.id,
      stationName: station.name,
      contestId: contest.id,
      contestName: contest.name,
      votes: Object.fromEntries(original?.entries.map((e) => [e.candidateId, String(e.votes)]) ?? []),
      photo: null,
      photoId: original?.photo.id ?? null,
      clientKey: crypto.randomUUID(),
      correctsId: original?.id ?? null,
      queued: false,
      error: null,
      updatedAt: Date.now(),
    }),
    [key, user.id, station.id, station.name, contest.id, contest.name, original],
  );

  const keyRef = useRef(key);
  keyRef.current = key;

  // Switching station or contest only swaps the draft; the page stays put.
  // Keyed on identifiers only: refreshed data must never overwrite typing.
  const freshRef = useRef(fresh);
  freshRef.current = fresh;
  const originalId = original?.id ?? null;
  useEffect(() => {
    let current = true;
    setDraft(null);
    setOutcome({});
    setBusy(false);
    setChanged(false);
    setUnsaved(false);
    void getDraft(key)
      .catch(() => undefined)
      .then((saved) => {
        if (current) setDraft(saved && saved.correctsId === originalId ? saved : freshRef.current());
      });
    return () => {
      current = false;
    };
  }, [key, originalId]);

  // A queued report may be sent in the background while this screen is open.
  useEffect(() => {
    const onSent = (event: Event) => {
      const { key: sentKey, result } = (event as CustomEvent<{ key: string; result: SendResult }>).detail;
      if (sentKey !== key) return;
      setBusy(false);
      if (result.state === 'sent') {
        setUnsaved(false);
        setOutcome({ report: result.report });
        setDraft(freshRef.current());
        void client.invalidateQueries({ queryKey: ['mine'] });
      } else if (result.state === 'refused') {
        setDraft((old) => old && { ...old, queued: false });
        setOutcome({ refused: result.message });
      } else {
        setUnsaved(!result.saved);
        setDraft((old) => old && { ...old, queued: true });
        setOutcome({ waiting: true });
      }
    };
    window.addEventListener(SENT_EVENT, onSent);
    return () => window.removeEventListener(SENT_EVENT, onSent);
  }, [key, client]);

  const change = (patch: Partial<Draft>) => {
    // Editing while this report is on its way would file a second one.
    if (isSending(key)) return;
    // A photo still being prepared must not land on another station's draft.
    if (patch.photo && keyRef.current !== key) return;
    if (draft?.queued) setChanged(true);
    setDraft((old) => {
      if (!old) return old;
      // Edited figures are a new report as far as retries are concerned.
      const next = { ...old, ...patch, queued: false, error: null, clientKey: old.queued ? crypto.randomUUID() : old.clientKey };
      void saveDraft(next).then(
        () => setUnsaved(false),
        () => setUnsaved(true),
      );
      return next;
    });
    setOutcome({});
  };

  if (!draft) return <Loading label="Opening your draft" rows={2} />;
  const locked = busy || isSending(key);

  const candidates = contest.candidates;
  const total = candidates.reduce((sum, c) => sum + (Number(draft.votes[c.id]) || 0), 0);
  const filled = candidates.every((c) => /^\d{1,7}$/.test(draft.votes[c.id] ?? ''));
  const hasPhoto = !!draft.photo || !!draft.photoId;
  const over = station.registeredVoters !== null && total > station.registeredVoters;

  const ready = () => ({
    ...draft,
    votes: Object.fromEntries(candidates.map((c) => [c.id, draft.votes[c.id]])),
    stationName: station.name,
    contestName: contest.name,
  });
  // Nothing leaves the phone until the figures have been looked at again.
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (filled && hasPhoto) setReviewing(true);
  };
  const send = async () => {
    setReviewing(false);
    setChanged(false);
    setBusy(true);
    await sendDraft(ready());
  };

  if (outcome.report) {
    const report = outcome.report;
    return (
      <div role="status" className="sheet p-6 text-center">
        <CheckCircle2 aria-hidden className="mx-auto h-10 w-10 text-accent" />
        <h2 ref={receipt} tabIndex={-1} className="mt-2">
          Report received
        </h2>
        <p className="mt-1">
          {report.station.name}, {report.contest.name}
        </p>
        <p className="mt-2">
          <ReportBadge value={report.status} />
        </p>
        {report.statusReason && <p className="mt-2 font-semibold text-warn">{report.statusReason}</p>}
        <p className="mt-3 text-sm text-muted">Keep this fingerprint as your receipt:</p>
        <p className="break-all font-mono text-sm">{report.hash}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link href="/my-submissions" className="btn-primary">
            See my reports
          </Link>
          {original ? (
            <Link href="/submit" className="btn-secondary">
              Report another
            </Link>
          ) : (
            <Button
              className="btn-secondary"
              onClick={() => {
                setOutcome({});
                setDraft(fresh());
              }}
            >
              Report another
            </Button>
          )}
        </div>
      </div>
    );
  }

  const others = drafts.filter((d) => d.key !== key && (d.queued || d.error));
  return (
    <form onSubmit={submit} className="space-y-5">
      {others.length > 0 && (
        <Notice tone="warn" title="Saved on this phone, not yet received">
          <ul>
            {others.map((d) => (
              <li key={d.key} className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span>
                  {d.stationName}, {d.contestName}: {d.error ?? 'waiting for a connection'}
                </span>
                {!stations.some((s) => s.id === d.stationId) || !contests.some((c) => c.id === d.contestId) ? (
                  <Button
                    className="btn-danger"
                    onClick={() => {
                      if (window.confirm(`This station or contest is closed to you. Discard the saved figures for ${d.stationName}?`)) void deleteDraft(d.key);
                    }}
                  >
                    Discard
                  </Button>
                ) : d.correctsId ? (
                  <Link href={`/submit?corrects=${d.correctsId}`} className="btn-secondary">
                    Open correction
                  </Link>
                ) : original ? (
                  <Link href={`/submit?station=${d.stationId}`} className="btn-secondary">
                    Open
                  </Link>
                ) : (
                  <Button
                    className="btn-secondary"
                    onClick={() => {
                      setStationId(d.stationId);
                      setContestId(d.contestId);
                    }}
                  >
                    Open
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <fieldset className="sheet space-y-4 p-4" disabled={locked || !!original}>
        <legend className="sr-only">Where</legend>
        <Field label="Polling station">
          {(p) => (
            <select {...p} className="input" value={station.id} onChange={(e) => setStationId(e.target.value)}>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {[s.name, s.ward].filter(Boolean).join(', ')}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Contest">
          {(p) => (
            <select {...p} className="input" value={contest.id} onChange={(e) => setContestId(e.target.value)}>
              {contests.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </fieldset>

      <section className="sheet p-4" aria-labelledby="photo-heading">
        <h2 id="photo-heading" className="mb-1">
          Photo of the signed sheet
        </h2>
        <p className="mb-3 text-muted">All figures and signatures readable. No faces.</p>
        <PhotoPicker photo={draft.photo} keep={!draft.photo && original ? original.photo.url : undefined} disabled={locked} onPick={(photo) => change({ photo, photoId: null })} />
      </section>

      <fieldset className="sheet p-4" disabled={locked}>
        <legend className="float-left mb-1 w-full text-lg font-bold">Figures on the sheet</legend>
        <p className="clear-both mb-2 text-muted">Enter every candidate. Write 0 where the sheet shows none.</p>
        {candidates.length === 0 && <Notice tone="warn">This contest has no candidates yet.</Notice>}
        {candidates.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 border-t border-rule py-2">
            <label htmlFor={`v-${c.id}`} className="font-semibold">
              {c.name}
            </label>
            <input
              id={`v-${c.id}`}
              className="input num w-32 scroll-mb-48 text-right text-xl"
              inputMode="numeric"
              pattern="\d{1,7}"
              autoComplete="off"
              required
              value={draft.votes[c.id] ?? ''}
              onChange={(e) => change({ votes: { ...draft.votes, [c.id]: e.target.value.replace(/\D/g, '').slice(0, 7) } })}
            />
          </div>
        ))}
        <p className="num flex justify-between border-t-2 border-ink pt-2 text-xl font-bold">
          <span>Total</span>
          <output>{total.toLocaleString()}</output>
        </p>
        {over && (
          <Notice tone="bad" title="More votes than registered voters">
            The station has {station.registeredVoters!.toLocaleString()}. Check your figures. If the sheet really says this, send it: it will be
            recorded as rejected and not counted.
          </Notice>
        )}
      </fieldset>

      {outcome.waiting && !unsaved && (
        <Notice tone="warn" title="Saved on this phone">
          It has not reached the server yet. Leave VoteWatch open and signed in and it will be sent when the connection returns. If you close it, open it again when you have signal.
        </Notice>
      )}
      {(outcome.refused ?? draft.error) && <Notice tone="bad" title="Not accepted">{outcome.refused ?? draft.error}</Notice>}
      {draft.queued && !outcome.waiting && <Notice tone="warn">This report is waiting to be sent.</Notice>}
      {unsaved && (
        <Notice tone="bad" title="Not saved on this phone">
          The phone's storage is full or blocked, so nothing will be resent for you. Keep this screen open and press Send again until it is received.
        </Notice>
      )}
      {changed && <Notice tone="warn">You changed a saved report. Press Send again.</Notice>}

      <div className="z-30 flex gap-2 rounded-lg border border-rule bg-white p-3 shadow-lg [@media(min-height:600px)]:sticky [@media(min-height:600px)]:bottom-[4.5rem] md:[@media(min-height:600px)]:bottom-3">
        <Button type="submit" className="btn-primary flex-1" busy={busy} busyLabel="Sending…" disabled={!filled || !hasPhoto || candidates.length === 0}>
          {outcome.waiting || draft.queued ? 'Try again now' : 'Send report'}
        </Button>
        <Button
          className="btn-secondary"
          disabled={locked}
          onClick={() => {
            if (window.confirm('Clear these figures and the photo?')) {
              void deleteDraft(key);
              setDraft(fresh());
              setOutcome({});
            }
          }}
        >
          Clear
        </Button>
      </div>
      {(!filled || !hasPhoto) && <p className="text-center text-sm text-muted">Add the photo and every figure to send.{!unsaved && ' Your typing is saved.'}</p>}
      {reviewing && (
        <Dialog title="Check against the sheet" onClose={() => setReviewing(false)}>
          <p className="mb-2 font-semibold">
            {station.name}, {contest.name}
          </p>
          <VoteTable caption="Figures you are about to send" entries={candidates.map((c) => ({ candidateId: c.id, candidateName: c.name, votes: Number(draft.votes[c.id]) }))} />
          <p className="my-3 text-sm text-muted">A sent report cannot be edited. You can only file a correction.</p>
          <Button className="btn-primary w-full" onClick={() => void send()}>
            Figures match, send
          </Button>
        </Dialog>
      )}
    </form>
  );
}

function Submit({ user }: { user: SessionUser }) {
  const params = useSearchParams();
  const corrects = params.get('corrects');
  const assignments = useAssignments();
  const contests = useContests();
  const original = useQuery({
    queryKey: ['mine', 'original', corrects],
    enabled: !!corrects,
    queryFn: async () => {
      const page = await api<Page<Submission>>('/me/submissions?pageSize=100');
      return page.items.find((r) => r.id === corrects) ?? null;
    },
  });

  const failed = [assignments, contests, original].find((q) => q.isError && q.data === undefined);
  if (failed) return <ErrorState error={failed.error} retry={() => void failed.refetch()} />;
  if (assignments.isLoading || contests.isLoading || original.isLoading) return <Loading />;

  const stations = assignments.data!.filter((a) => a.status === 'APPROVED').map((a) => a.station);
  if (user.status !== 'APPROVED' || stations.length === 0) {
    return (
      <Empty title="You cannot report yet" action={<Link href="/stations" className="btn-primary">See your stations</Link>}>
        {user.status !== 'APPROVED' ? 'A coordinator still has to approve your account.' : 'Ask to cover a station and wait for approval.'}
      </Empty>
    );
  }
  if (contests.data!.length === 0) return <Empty title="No contest has been set up yet" />;
  if (corrects && !original.data) return <Empty title="That report cannot be corrected" />;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={corrects ? 'Correct your report' : 'Report a tally sheet'}
        intro={corrects ? 'The original stays on record. Your correction replaces it unless a coordinator has already decided on it.' : undefined}
      />
      <ReportForm
        key={corrects ?? 'new'}
        user={user}
        stations={stations}
        contests={contests.data!}
        initialStation={params.get('station') ?? ''}
        original={original.data ?? null}
      />
    </div>
  );
}

export default function SubmitPage() {
  return (
    <Guard role="OBSERVER">
      {(user) => (
        <Suspense fallback={<Loading />}>
          <Submit user={user} />
        </Suspense>
      )}
    </Guard>
  );
}
