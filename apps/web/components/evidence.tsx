'use client';

import { useState } from 'react';
import { QrCode, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Submission, Verification } from '@votewatch/shared';
import { api, errorText } from '@/lib/api';
import { Badge, Button, Notice, ReportBadge, Time, VoteTable } from './ui';

export function VerifyButton({ id, subject }: { id: string; subject: string }) {
  const [state, setState] = useState<{ busy?: boolean; result?: Verification; error?: string }>({});
  const run = async () => {
    setState({ busy: true });
    try {
      setState({ result: await api<Verification>(`/submissions/${id}/verify`) });
    } catch (error) {
      setState({ error: errorText(error) });
    }
  };
  const r = state.result;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button className="btn-secondary" aria-label={`Check fingerprint of ${subject}`} busy={state.busy} busyLabel="Checking…" onClick={() => void run()}>
        Check fingerprint
      </Button>
      <span role="status" className="flex flex-wrap gap-2">
      {r && (
        <>
          <Badge tone={r.recordIntact ? 'ok' : 'bad'} icon={r.recordIntact ? ShieldCheck : ShieldAlert}>
            {r.recordIntact ? 'Figures unchanged' : 'Figures do not match'}
          </Badge>
          <Badge tone={r.photoIntact ? 'ok' : 'bad'} icon={r.photoIntact ? ShieldCheck : ShieldAlert}>
            {r.photoIntact ? 'Photo unchanged' : 'Photo missing or changed'}
          </Badge>
        </>
      )}
      </span>
      {state.error && <Notice tone="bad">{state.error}</Notice>}
    </div>
  );
}

const FORM_CHECK = {
  MATCH: ['ok', 'Form code matches station'],
  DIFFERENT: ['bad', 'Form code is for another station'],
  UNREAD: ['off', 'Form code not readable'],
} as const;

/** One filed report: the photo beside the figures copied from it. */
export function ReportCard({
  report,
  title,
  actions,
}: {
  report: Omit<Submission, 'reviewComment'> & { reviewComment?: string | null };
  title: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <article className="sheet p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold">{title}</h3>
          <p className="text-sm text-muted">
            Filed <Time value={report.createdAt} />
            {report.correctsId && ' · correction of an earlier report'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {report.formCheck && (
            <Badge tone={FORM_CHECK[report.formCheck][0]} icon={QrCode}>
              {FORM_CHECK[report.formCheck][1]}
            </Badge>
          )}
          <ReportBadge value={report.status} />
        </div>
      </div>
      {report.statusReason && <p className="mb-2 text-sm font-semibold text-warn">{report.statusReason}</p>}
      {report.reviewComment && <p className="mb-2 text-sm">Administrator note: {report.reviewComment}</p>}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <a href={report.photo.url} target="_blank" rel="noreferrer" className="block">
          <img
            src={report.photo.url}
            alt={`Tally sheet photo for ${report.station.name}, ${report.contest.name}`}
            loading="lazy"
            className="h-48 w-full rounded border border-rule bg-paper object-contain"
          />
          <span className="text-sm underline">Open full photo</span>
        </a>
        <VoteTable entries={report.entries} caption={`Figures for ${report.station.name}`} />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
        <VerifyButton id={report.id} subject={typeof title === 'string' ? title : `the report for ${report.station.name}`} />
        {actions}
      </div>
      <details className="mt-2 text-sm text-muted">
        <summary className="min-h-[44px] cursor-pointer py-2">Fingerprints</summary>
        <p className="break-all font-mono">Record: {report.hash}</p>
        <p className="break-all font-mono">Photo: {report.photo.sha256}</p>
      </details>
    </article>
  );
}
