'use client';

import {
  AlertTriangle,
  Ban,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Replace,
  ShieldCheck,
  User,
} from 'lucide-react';
import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { AccountStatus, Confidence, SubmissionStatus, VoteLine } from '@votewatch/shared';
import { errorText } from '@/lib/api';

export function PageHeader({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  useTitle(title);
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
      <div className="max-w-2xl">
        <h1>{title}</h1>
        {intro && <p className="mt-1 text-muted">{intro}</p>}
      </div>
      {actions}
    </header>
  );
}

/** Each screen names itself, for tabs and screen readers. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | VoteWatch`;
  }, [title]);
}

const TONES = {
  ok: 'bg-accent-soft text-accent border-accent/40',
  bad: 'bg-danger-soft text-danger border-danger/40',
  warn: 'bg-warn-soft text-warn border-warn/40',
  info: 'bg-info-soft text-info border-info/40',
  off: 'bg-paper text-muted border-rule',
};
type Tone = keyof typeof TONES;

/** Status is always a word and an icon, never colour alone. */
export function Badge({ tone, icon: Icon, children }: { tone: Tone; icon: typeof Clock; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 text-sm font-semibold ${TONES[tone]}`}>
      <Icon aria-hidden className="h-4 w-4" />
      {children}
    </span>
  );
}

const REPORT: Record<SubmissionStatus, [Tone, typeof Clock, string]> = {
  VALID: ['ok', CheckCircle2, 'Received'],
  CONFLICT: ['bad', AlertTriangle, 'Disputed'],
  SUSPICIOUS: ['warn', Copy, 'Duplicate'],
  INVALID: ['bad', Ban, 'Rejected'],
  SUPERSEDED: ['off', Replace, 'Replaced'],
};
const CONFIDENCE: Record<Confidence, [Tone, typeof Clock, string]> = {
  VERIFIED: ['info', ShieldCheck, 'Checked by admin'],
  CONFIRMED: ['ok', CheckCheck, 'Confirmed'],
  UNCONFIRMED: ['warn', User, 'Unconfirmed'],
  DISPUTED: ['bad', AlertTriangle, 'Disputed, not counted'],
};
const ACCOUNT: Record<AccountStatus, [Tone, typeof Clock, string]> = {
  PENDING: ['warn', Clock, 'Waiting for approval'],
  APPROVED: ['ok', CheckCircle2, 'Approved'],
  REJECTED: ['bad', Ban, 'Rejected'],
  SUSPENDED: ['bad', Ban, 'Suspended'],
};

const badge = <K extends string>(map: Record<K, [Tone, typeof Clock, string]>) =>
  function StatusBadge({ value }: { value: K }) {
    const [tone, icon, label] = map[value];
    return (
      <Badge tone={tone} icon={icon}>
        {label}
      </Badge>
    );
  };
export const ReportBadge = badge(REPORT);
export const ConfidenceBadge = badge(CONFIDENCE);
export const AccountBadge = badge(ACCOUNT);

export function Notice({ tone = 'info', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-md border-l-4 p-3 ${TONES[tone]}`}>
      {title && <p className="font-bold">{title}</p>}
      {children}
    </div>
  );
}

export function Loading({ label = 'Loading', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="sheet h-20 animate-pulse bg-rule/40" />
      ))}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sheet border-dashed p-8 text-center">
      <p className="text-lg font-bold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Notice tone="bad" title="This did not load">
      <p>{errorText(error)}</p>
      {retry && (
        <button type="button" onClick={retry} className="btn-secondary mt-2">
          Try again
        </button>
      )}
    </Notice>
  );
}

export function Button({
  busy,
  busyLabel,
  children,
  className = 'btn-primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; busyLabel?: string }) {
  return (
    // aria-disabled keeps keyboard focus on the button while it works.
    <button
      type="button"
      {...props}
      className={`${className} ${busy ? 'cursor-wait opacity-70' : ''}`}
      aria-disabled={busy || undefined}
      onClick={(e) => (busy ? e.preventDefault() : props.onClick?.(e))}
    >
      {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}) {
  const id = useId();
  const described = hint || error ? `${id}-note` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {children({ id, 'aria-describedby': described, 'aria-invalid': error ? true : undefined })}
      {described && (
        <p id={described} className={`mt-1 text-sm ${error ? 'font-semibold text-danger' : 'text-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // The last item on a page was just dealt with: step back.
  useEffect(() => {
    if (page > pages) onPage(pages);
  }, [page, pages, onPage]);
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
      <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span className="num text-muted">
        Page {page} of {pages}
      </span>
      <button type="button" className="btn-secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </nav>
  );
}

/** Ruled rows with aligned figures, like the sheet they were copied from. */
export function VoteTable({ entries, caption }: { entries: VoteLine[]; caption: string }) {
  const total = entries.reduce((sum, e) => sum + e.votes, 0);
  return (
    <table className="w-full">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Candidate</th>
          <th scope="col">Votes</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.candidateId} className="border-b border-rule">
            <th scope="row" className="py-1.5 text-left font-normal">
              {e.candidateName}
            </th>
            <td className="num py-1.5 text-right font-semibold">{e.votes.toLocaleString()}</td>
          </tr>
        ))}
        <tr className="border-t-2 border-ink">
          <th scope="row" className="py-1.5 text-left">
            Total
          </th>
          <td className="num py-1.5 text-right font-bold">{total.toLocaleString()}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** A native modal: focus is trapped and Escape closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-rule p-0 text-ink backdrop:bg-ink/60"
    >
      <div className="p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={id}>{title}</h2>
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Time({ value }: { value: string }) {
  const [text, setText] = useState(value.slice(0, 16).replace('T', ' '));
  // Local time is only known in the browser; rendering it on the server would mismatch.
  useEffect(() => setText(new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })), [value]);
  return <time dateTime={value}>{text}</time>;
}
