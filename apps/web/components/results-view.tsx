'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Contest, ContestResults } from '@ktrack/shared';
import { api } from '@/lib/api';
import { useLiveUpdates } from '@/lib/live';
import { Badge, Empty, ErrorState, Loading } from './ui';

export function useContests() {
  return useQuery({ queryKey: ['contests'], queryFn: () => api<Contest[]>('/contests') });
}

export function ContestTabs({ contests, value, onChange }: { contests: Contest[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="group" aria-label="Contest" className="mb-4 flex flex-wrap gap-2">
      {contests.map((c) => (
        <button key={c.id} type="button" aria-pressed={c.id === value} onClick={() => onChange(c.id)} className={c.id === value ? 'btn-primary' : 'btn-secondary'}>
          {c.name}
        </button>
      ))}
    </div>
  );
}

export function LiveFlag({ onChange }: { onChange?: () => void }) {
  const client = useQueryClient();
  const { connected } = useLiveUpdates(() => {
    void client.invalidateQueries({ queryKey: ['results'] });
    onChange?.();
  });
  return connected ? (
    <Badge tone="ok" icon={Radio}>
      Updating live
    </Badge>
  ) : (
    <Badge tone="off" icon={WifiOff}>
      Reconnecting
    </Badge>
  );
}

/** Totals for one contest: a ruled ranking with proportional bars. `slim` shrinks the empty state to one line. */
export function Totals({ contestId, slim = false }: { contestId: string; slim?: boolean }) {
  const query = useQuery({
    queryKey: ['results', contestId, 'totals'],
    queryFn: () => api<ContestResults>(`/results?contestId=${contestId}`),
  });
  if (query.isLoading) return <Loading label="Loading the tally" rows={2} />;
  if (query.isError && !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const data = query.data!;
  const { confirmed, verified, unconfirmed, disputed } = data.stations;
  const counted = confirmed + verified + unconfirmed;
  if (!counted && !disputed) {
    if (slim) {
      return (
        <p className="border-l-4 border-ink bg-white p-4">
          <strong>No reports yet</strong> from {data.stationCount.toLocaleString()} {data.stationCount === 1 ? 'station' : 'stations'}. Figures
          appear here as observers send them.
        </p>
      );
    }
    return <Empty title="No reports yet">Figures appear here as soon as observers send signed tally sheets.</Empty>;
  }
  return (
    <section aria-label={`${data.contest.name} totals`} className="sheet p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h3 className="font-bold">{data.contest.name}</h3>
          <p className="num">
            <strong className="text-3xl tracking-tight">{counted.toLocaleString()}</strong> of {data.stationCount.toLocaleString()} stations counted
          </p>
        </div>
        <p className="num text-muted">
          {data.totalVotes.toLocaleString()} votes. As of {new Date(query.dataUpdatedAt).toLocaleTimeString()}
        </p>
      </div>
      {data.totalVotes === 0 && <p className="mb-2 font-semibold text-warn">Nothing is counted yet: the reports so far are disputed.</p>}
      <ol hidden={data.totalVotes === 0}>
        {data.candidates.map((c) => (
          <li key={c.candidateId} className="border-t border-rule py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{c.candidateName}</span>
              <span className="num">
                {c.votes.toLocaleString()} <span className="text-muted">({c.percentage.toFixed(1)}%)</span>
              </span>
            </div>
            <div aria-hidden className="mt-1 h-2 rounded bg-paper">
              <div className="h-2 rounded bg-ink" style={{ width: `${c.percentage}%` }} />
            </div>
          </li>
        ))}
      </ol>
      <dl className="mt-3 grid grid-cols-2 gap-2 border-t-2 border-ink pt-3 sm:grid-cols-4">
        {[
          ['Checked by admin', verified],
          ['Confirmed', confirmed],
          ['Unconfirmed', unconfirmed],
          ['Disputed, not counted', disputed],
        ].map(([label, value]) => (
          <div key={label as string}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="num text-xl font-bold">{value} <span className="text-sm font-normal text-muted">{value === 1 ? 'station' : 'stations'}</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function useContestChoice() {
  const contests = useContests();
  const [chosen, setChosen] = useState('');
  // Read after mounting, so the page can still be prerendered.
  useEffect(() => setChosen(new URLSearchParams(window.location.search).get('contest') ?? ''), []);
  const choose = (id: string) => {
    setChosen(id);
    window.history.replaceState(null, '', `?contest=${id}`);
  };
  const known = contests.data?.some((c) => c.id === chosen);
  const contestId = (known ? chosen : contests.data?.[0]?.id) || '';
  return { contests, contestId, setContestId: choose };
}
