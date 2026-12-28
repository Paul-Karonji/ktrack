'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Conflict, Page } from '@votewatch/shared';
import { DecisionDialog } from '@/components/decision';
import { ReportCard } from '@/components/evidence';
import { Empty, ErrorState, Loading, PageHeader, Pager, Time } from '@/components/ui';
import { api } from '@/lib/api';

export default function ConflictsPage() {
  const client = useQueryClient();
  const [state, setState] = useState<'open' | 'resolved'>('open');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ conflict: Conflict; accept: string | null; label: string } | null>(null);
  const query = useQuery({
    queryKey: ['admin', 'conflicts', state, page],
    queryFn: () => api<Page<Conflict>>(`/admin/conflicts?state=${state}&page=${page}&pageSize=5`),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Conflicts" intro="Compare each photo with its figures. One decision settles every report in the group." />
      <div role="group" aria-label="Which conflicts" className="flex gap-2">
        {(['open', 'resolved'] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={state === s}
            className={state === s ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              setState(s);
              setPage(1);
            }}
          >
            {s === 'open' ? 'Open' : 'Resolved'}
          </button>
        ))}
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title={state === 'open' ? 'No open conflicts' : 'Nothing has been resolved yet'} />
      ) : (
        <>
          {query.data!.items.map((c) => (
            <section key={c.id} className="space-y-3 border-b-2 border-ink pb-6" aria-label={`Conflict at ${c.station.name}`}>
              <h2>
                {c.station.name}: {c.contest.name}
              </h2>
              <p className="text-muted">
                {c.station.code && <span className="num">IEBC code {c.station.code}. </span>}
                {c.reason}. Opened <Time value={c.createdAt} />
                {c.resolvedAt && ` · Resolved: ${c.resolution}`}
              </p>
              <div className="grid gap-3 lg:grid-cols-2">
                {c.submissions.map((r, i) => (
                  <ReportCard
                    key={r.id}
                    report={r}
                    title={`Report ${String.fromCharCode(65 + i)} · ${r.observer?.username}`}
                    actions={
                      !c.resolvedAt &&
                      (r.status === 'VALID' || r.status === 'CONFLICT') && (
                        <button
                          type="button"
                          className="btn-primary"
                          aria-label={`Accept these figures from report ${String.fromCharCode(65 + i)}, ${c.station.name}`}
                          onClick={() => setDeciding({ conflict: c, accept: r.id, label: `Accept report ${String.fromCharCode(65 + i)}` })}
                        >
                          Accept these figures
                        </button>
                      )
                    }
                  />
                ))}
              </div>
              {!c.resolvedAt && (
                <button type="button" className="btn-danger" onClick={() => setDeciding({ conflict: c, accept: null, label: 'Reject all reports' })}>
                  Reject all
                </button>
              )}
            </section>
          ))}
          <Pager page={page} pageSize={5} total={query.data!.total} onPage={setPage} />
        </>
      )}
      {deciding && (
        <DecisionDialog
          title={`${deciding.label}?`}
          description={
            deciding.accept
              ? 'Reports with the same figures are accepted with it. All others are rejected.'
              : 'Nothing from this station will be counted until new reports arrive.'
          }
          confirm={deciding.label}
          onClose={() => setDeciding(null)}
          onConfirm={async (comment) => {
            await api(`/admin/conflicts/${deciding.conflict.id}/resolve`, {
              method: 'POST',
              body: {
                acceptedSubmissionId: deciding.accept,
                comment,
                seenSubmissionIds: deciding.conflict.submissions.map((r) => r.id),
              },
            });
            await client.invalidateQueries({ queryKey: ['admin'] });
          }}
        />
      )}
    </div>
  );
}
