'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import type { Page, Submission, SubmissionStatus } from '@votewatch/shared';
import { DecisionDialog } from '@/components/decision';
import { ReportCard } from '@/components/evidence';
import { Empty, ErrorState, Field, Loading, PageHeader, Pager } from '@/components/ui';
import { api } from '@/lib/api';

const FILTERS: [string, string][] = [
  ['', 'All'],
  ['VALID', 'Received'],
  ['CONFLICT', 'Disputed'],
  ['SUSPICIOUS', 'Duplicate'],
  ['INVALID', 'Rejected'],
  ['SUPERSEDED', 'Replaced'],
];
const DECISIONS = [
  ['VALID', 'Accept', 'btn-secondary'],
  ['SUSPICIOUS', 'Mark duplicate', 'btn-secondary'],
  ['INVALID', 'Reject', 'btn-danger'],
] as const;

function Reports() {
  const client = useQueryClient();
  const [status, setStatus] = useState(useSearchParams().get('status') ?? '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ report: Submission; to: SubmissionStatus; label: string } | null>(null);
  const query = useQuery({
    queryKey: ['admin', 'reports', status, search, page],
    queryFn: () =>
      api<Page<Submission>>(`/admin/submissions?page=${page}&pageSize=10${status && `&status=${status}`}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const reset = <T,>(set: (v: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Reports" intro="Figures are never edited. You decide whether a report counts." />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status">
          {(p) => (
            <select {...p} className="input" value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
              {FILTERS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Station, place or IEBC code">
          {(p) => <input {...p} type="search" className="input" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />}
        </Field>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title="No reports match" />
      ) : (
        <>
          {query.data!.items.map((r) => (
            <ReportCard
              key={r.id}
              report={r}
              title={[`${r.station.name}: ${r.contest.name}`, r.station.code, r.observer?.username].filter(Boolean).join(' · ')}
              actions={
                  <div className="flex flex-wrap gap-2">
                    {DECISIONS.filter(([to]) => (r.status === 'SUPERSEDED' ? to === 'INVALID' : to !== r.status || !r.reviewed)).map(([to, label, style]) => (
                      <button key={to} type="button" className={style} onClick={() => setDeciding({ report: r, to, label })}>
                        {label}
                      </button>
                    ))}
                  </div>
              }
            />
          ))}
          <Pager page={page} pageSize={10} total={query.data!.total} onPage={setPage} />
        </>
      )}
      {deciding && (
        <DecisionDialog
          title={`${deciding.label} this report?`}
          description={`${deciding.report.station.name}${deciding.report.station.code ? ` (${deciding.report.station.code})` : ''}, ${deciding.report.contest.name}, filed by ${deciding.report.observer?.username}.`}
          confirm={deciding.label}
          onClose={() => setDeciding(null)}
          onConfirm={async (comment) => {
            await api(`/admin/submissions/${deciding.report.id}/review`, { method: 'PATCH', body: { status: deciding.to, comment } });
            await client.invalidateQueries({ queryKey: ['admin'] });
          }}
        />
      )}
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Reports />
    </Suspense>
  );
}
