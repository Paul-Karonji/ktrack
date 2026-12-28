'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AccountStatus, Assignment, Observer, Page } from '@votewatch/shared';
import { AccountBadge, Button, Dialog, Empty, ErrorState, Field, Loading, Notice, PageHeader, Pager } from '@/components/ui';
import { announce } from '@/lib/announce';
import { api, errorText } from '@/lib/api';

type Change = { path: string; method: string; body?: unknown };

function useChange(onDone?: (data: unknown) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: Change) => api(c.path, { method: c.method, body: c.body }),
    onSuccess: async (data) => {
      onDone?.(data);
      await client.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

function Requests() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['admin', 'assignments', page],
    queryFn: () => api<Page<Assignment>>(`/admin/assignments?status=PENDING&page=${page}`),
    placeholderData: keepPreviousData,
  });
  const change = useChange();
  const decide = (a: Assignment, status: string) => {
    if (status === 'REJECTED' && !window.confirm(`Reject ${a.observer?.username}'s request for ${a.station.name}?`)) return;
    change.mutate({ path: `/admin/assignments/${a.id}`, method: 'PATCH', body: { status } }, { onSuccess: () => announce(`Request ${status.toLowerCase()}`) });
  };
  return (
    <section>
      <h2 className="mb-3">Station requests</h2>
      {change.isError && <Notice tone="bad">{errorText(change.error)}</Notice>}
      {query.isLoading ? (
        <Loading rows={1} />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title="No requests waiting" />
      ) : (
        <>
          <ul className="sheet divide-y divide-rule">
            {query.data!.items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <p>
                  <strong>{a.observer?.username}</strong> wants {a.station.name}
                  <span className="num block text-sm text-muted">{[a.station.ward, a.station.constituency, a.station.county, a.station.code].filter(Boolean).join(' · ')}</span>
                </p>
                <div className="flex gap-2">
                  <Button aria-label={`Approve ${a.observer?.username} for ${a.station.name}`} onClick={() => decide(a, 'APPROVED')} disabled={change.isPending}>
                    Approve
                  </Button>
                  <Button aria-label={`Reject ${a.observer?.username} for ${a.station.name}`} className="btn-danger" onClick={() => decide(a, 'REJECTED')} disabled={change.isPending}>
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={query.data!.pageSize} total={query.data!.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

const ACTIONS: Record<AccountStatus, [AccountStatus, string, string][]> = {
  PENDING: [
    ['APPROVED', 'Approve', 'btn-primary'],
    ['REJECTED', 'Reject', 'btn-danger'],
  ],
  APPROVED: [['SUSPENDED', 'Suspend', 'btn-danger']],
  SUSPENDED: [['APPROVED', 'Restore', 'btn-secondary']],
  REJECTED: [['APPROVED', 'Approve', 'btn-secondary']],
};

function Accounts() {
  const [status, setStatus] = useState<AccountStatus | ''>('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [temporary, setTemporary] = useState<{ password: string } | null>(null);
  const [resetting, setResetting] = useState<Observer | null>(null);
  const query = useQuery({
    queryKey: ['admin', 'observers', status, search, page],
    queryFn: () => api<Page<Observer>>(`/admin/observers?page=${page}${status && `&status=${status}`}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const change = useChange();
  const reset = useChange((data) => setTemporary({ password: (data as { temporaryPassword: string }).temporaryPassword }));
  return (
    <section>
      <h2 className="mb-3">Observers</h2>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Field label="Status">
          {(p) => (
            <select
              {...p}
              className="input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as AccountStatus | '');
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="PENDING">Waiting for approval</option>
              <option value="APPROVED">Approved</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REJECTED">Rejected</option>
            </select>
          )}
        </Field>
        <Field label="Username">
          {(p) => (
            <input
              {...p}
              type="search"
              className="input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          )}
        </Field>
      </div>
      {change.isError && <Notice tone="bad">{errorText(change.error)}</Notice>}
      {query.isLoading ? (
        <Loading rows={2} />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title="No observers match" />
      ) : (
        <>
          <ul className="sheet divide-y divide-rule">
            {query.data!.items.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-semibold">{o.username}</p>
                  <AccountBadge value={o.status} /> <span className="num text-sm text-muted">{o.submissions} reports</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ACTIONS[o.status].map(([to, label, style]) => (
                    <Button
                      key={to}
                      aria-label={`${label} ${o.username}`}
                      className={style}
                      disabled={change.isPending}
                      onClick={() => {
                        if (style === 'btn-danger' && !window.confirm(`${label} ${o.username}? They are signed out at once and cannot send reports.`)) return;
                        change.mutate({ path: `/admin/observers/${o.id}/status`, method: 'PATCH', body: { status: to } }, { onSuccess: () => announce(`${o.username}: ${to.toLowerCase()}`) });
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                  <Button
                    aria-label={`Reset password for ${o.username}`}
                    className="btn-secondary"
                    onClick={() => {
                      setResetting(o);
                      setTemporary(null);
                      reset.reset();
                    }}
                  >
                    Reset password
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={query.data!.pageSize} total={query.data!.total} onPage={setPage} />
        </>
      )}
      {resetting && (
        <Dialog
          title={`Reset password for ${resetting.username}`}
          onClose={() => {
            if (reset.isPending) return;
            if (temporary && !window.confirm('Have you passed the password on? It cannot be shown again.')) return;
            setResetting(null);
            setTemporary(null);
          }}
        >
          {temporary ? (
            <div role="status">
              <p>Give this to the observer in person or over a channel you trust. It is shown only once.</p>
              <p className="my-3 break-all rounded border border-ink p-3 text-center font-mono text-xl">{temporary.password}</p>
              <p className="text-sm text-muted">They must change it when they sign in.</p>
              <Button
                className="btn-secondary mt-3 w-full"
                onClick={() => void navigator.clipboard.writeText(temporary.password).then(() => announce('Password copied'))}
              >
                Copy
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p>This signs them out everywhere. Confirm the person asking really is the account holder.</p>
              {reset.isError && <Notice tone="bad">{errorText(reset.error)}</Notice>}
              <Button className="btn-primary w-full" busy={reset.isPending} busyLabel="Resetting…" onClick={() => reset.mutate({ path: `/admin/observers/${resetting.id}/reset-password`, method: 'POST' })}>
                Issue a temporary password
              </Button>
            </div>
          )}
        </Dialog>
      )}
    </section>
  );
}

export default function ObserversPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Observers" intro="Approve people you know, then the stations they will cover." />
      <Requests />
      <Accounts />
    </div>
  );
}
