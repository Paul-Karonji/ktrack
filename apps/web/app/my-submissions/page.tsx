'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import type { Page, Submission } from '@votewatch/shared';
import { ReportCard } from '@/components/evidence';
import { Guard } from '@/components/guard';
import { Empty, ErrorState, Loading, PageHeader, Pager } from '@/components/ui';
import { api } from '@/lib/api';

function Mine() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['mine', page],
    queryFn: () => api<Page<Submission>>(`/me/submissions?page=${page}&pageSize=10`),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-4">
      <PageHeader title="My reports" intro="Reports cannot be edited. To fix a mistake, send a correction." />
      {query.isLoading ? (
        <Loading />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title="No reports yet" action={<Link href="/submit" className="btn-primary">Report a tally sheet</Link>}>
          What you send appears here with its receipt.
        </Empty>
      ) : (
        <>
          {query.data!.items.map((r) => (
            <ReportCard
              key={r.id}
              report={r}
              title={`${r.station.name}: ${r.contest.name}`}
              actions={
                r.status !== 'SUPERSEDED' && (
                  <Link href={`/submit?corrects=${r.id}`} className="btn-secondary">
                    Correct
                  </Link>
                )
              }
            />
          ))}
          <Pager page={page} pageSize={10} total={query.data!.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}

export default function MySubmissionsPage() {
  return <Guard role="OBSERVER">{() => <Mine />}</Guard>;
}
