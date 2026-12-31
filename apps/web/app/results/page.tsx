'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Page, StationResult } from '@ktrack/shared';
import { ContestTabs, LiveFlag, Totals, useContestChoice } from '@/components/results-view';
import { ConfidenceBadge, Empty, ErrorState, Field, Loading, PageHeader, Pager } from '@/components/ui';
import { api } from '@/lib/api';

function Stations({ contestId }: { contestId: string }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  // The home page search arrives as ?q=. Read after mounting, so the page can still be prerendered.
  useEffect(() => setSearch(new URLSearchParams(window.location.search).get('q') ?? ''), []);
  const query = useQuery({
    queryKey: ['results', contestId, 'stations', search, page],
    queryFn: () =>
      api<Page<StationResult>>(`/results/stations?contestId=${contestId}&page=${page}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  return (
    <section aria-label="By polling station">
      <h2 className="mb-3">By polling station</h2>
      <Field label="Find a station, place or IEBC code">
        {(p) => (
          <input
            {...p}
            type="search"
            className="input mb-3 max-w-md"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        )}
      </Field>
      {query.isLoading ? (
        <Loading />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title={search ? 'No station matches that search' : 'No station has reported yet'} />
      ) : (
        <>
          <ul className="sheet divide-y divide-rule">
            {query.data!.items.map((s) => (
              <li key={s.station.id}>
                <Link href={`/results/${s.station.id}?contest=${contestId}`} className="flex items-center gap-3 p-3 hover:bg-paper">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.station.name}</span>
                    <span className="block text-sm text-muted">{[s.station.ward, s.station.constituency, s.station.county].filter(Boolean).join(', ')}</span>
                    <ConfidenceBadge value={s.confidence} />
                  </span>
                  <span className="num text-right font-bold">{s.confidence === 'DISPUTED' ? '—' : s.totalVotes.toLocaleString()}</span>
                  <ChevronRight aria-hidden className="h-5 w-5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={query.data!.pageSize} total={query.data!.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

export default function ResultsPage() {
  const { contests, contestId, setContestId } = useContestChoice();
  return (
    <div className="space-y-6">
      <PageHeader title="Unofficial tally" intro="One set of figures is counted per station. Disputed stations are left out." actions={<LiveFlag />} />
      {contests.isLoading ? (
        <Loading />
      ) : contests.isError && !contests.data ? (
        <ErrorState error={contests.error} retry={() => void contests.refetch()} />
      ) : !contestId ? (
        <Empty title="No contest has been set up yet" />
      ) : (
        <>
          <ContestTabs contests={contests.data!} value={contestId} onChange={setContestId} />
          <Totals contestId={contestId} />
          <Stations key={contestId} contestId={contestId} />
        </>
      )}
    </div>
  );
}
