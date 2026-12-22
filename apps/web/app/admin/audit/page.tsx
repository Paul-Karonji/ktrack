'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { AuditEntry, AuditVerification, Page } from '@votewatch/shared';
import { Button, ErrorState, Loading, Notice, PageHeader, Pager, Time } from '@/components/ui';
import { api } from '@/lib/api';

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['admin', 'audit', page],
    queryFn: () => api<Page<AuditEntry>>(`/admin/audit?page=${page}`),
    placeholderData: keepPreviousData,
  });
  const check = useQuery({ queryKey: ['audit-check'], enabled: false, queryFn: () => api<AuditVerification>('/admin/audit/verify') });
  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit log"
        intro="Every change is chained to the one before it."
        actions={
          <Button busy={check.isFetching} busyLabel="Checking…" onClick={() => void check.refetch()}>
            Check the whole chain
          </Button>
        }
      />
      {check.isError && <ErrorState error={check.error} />}
      {check.data &&
        (check.data.valid ? (
          <Notice tone="ok" title={`Chain intact: ${check.data.entries} entries`}>
            <p>Record this head fingerprint elsewhere; comparing it later reveals entries removed from the end.</p>
            <p className="break-all font-mono text-sm">{check.data.headHash}</p>
          </Notice>
        ) : (
          <Notice tone="bad" title={`Chain broken at entry ${check.data.brokenAtSeq}`}>
            An entry was changed or removed outside the application. Investigate before relying on this data.
          </Notice>
        ))}
      {query.isLoading ? (
        <Loading />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <ol className="sheet divide-y divide-rule">
            {query.data!.items.map((e) => (
              <li key={e.seq} className="p-3">
                <p className="font-semibold">
                  <span className="num text-muted">#{e.seq}</span> {e.action.replaceAll('_', ' ').toLowerCase()}
                </p>
                <p className="text-sm text-muted">
                  {e.actor ?? 'system'} · <Time value={e.createdAt} /> · {e.targetType}
                </p>
                <details className="text-sm">
                  <summary className="min-h-[44px] cursor-pointer py-2">Details</summary>
                  <pre className="whitespace-pre-wrap break-all font-mono">{JSON.stringify(e.details, null, 2)}</pre>
                  <p className="break-all font-mono text-muted">{e.hash}</p>
                </details>
              </li>
            ))}
          </ol>
          <Pager page={page} pageSize={query.data!.pageSize} total={query.data!.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
