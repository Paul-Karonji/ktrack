'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import type { StationDetail } from '@votewatch/shared';
import { ReportCard } from '@/components/evidence';
import { LiveFlag } from '@/components/results-view';
import { ConfidenceBadge, ErrorState, Loading, PageHeader, VoteTable } from '@/components/ui';
import { api } from '@/lib/api';

function Detail() {
  const { stationId } = useParams<{ stationId: string }>();
  const contestId = useSearchParams().get('contest') ?? '';
  const query = useQuery({
    queryKey: ['results', contestId, 'station', stationId],
    queryFn: () => api<StationDetail>(`/results/stations/${encodeURIComponent(stationId)}?contestId=${encodeURIComponent(contestId)}`),
  });
  if (query.isLoading) return <Loading />;
  if (query.isError && !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const data = query.data!;
  return (
    <div className="space-y-6">
      <PageHeader
        title={data.station.name}
        intro={[data.contest.name, data.station.ward, data.station.constituency, data.station.county, data.station.code].filter(Boolean).join(' · ')}
        actions={<LiveFlag />}
      />
      <Link href={`/results?contest=${encodeURIComponent(contestId)}`} className="btn-secondary">
        Back to all stations
      </Link>
      <section className="sheet p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2>Counted figures</h2>
          <ConfidenceBadge value={data.confidence} />
        </div>
        {data.confidence === 'DISPUTED' ? (
          <p>Observers reported different figures, so nothing from this station is counted until an administrator decides.</p>
        ) : (
          <>
            <VoteTable entries={data.entries} caption="Counted figures" />
            <p className="mt-2 text-sm text-muted">
              Reported by {data.observers} {data.observers === 1 ? 'observer' : 'observers'}
              {data.station.registeredVoters ? ` · ${data.station.registeredVoters.toLocaleString()} registered voters` : ''}
            </p>
          </>
        )}
      </section>
      <section className="space-y-3">
        <h2>Evidence ({data.evidence.length})</h2>
        {data.evidence.map((report, i) => (
          <ReportCard key={report.id} report={report} title={`Report ${data.evidence.length - i}`} />
        ))}
      </section>
    </div>
  );
}

export default function StationResultPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}
