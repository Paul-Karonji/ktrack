'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Contest, ContestResults } from '@votewatch/shared';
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

/** Totals for one contest: a ruled ranking with proportional bars. */
export function Totals({ contestId }: { contestId: string }) {
  const query = useQuery({
    queryKey: ['results', contestId, 'totals'],
    queryFn: () => api<ContestResults>(`/results?contestId=${contestId}`),
  });
  if (query.isLoading) return <Loading label="Loading the tally" rows={2} />;
  if (query.isError && !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const data = query.data!;
  const { confirmed, verified, unconfirmed, disputed } = data.stations;
  if (!confirmed && !verified && !unconfirmed && !disputed) {
    return <Empty title="No reports yet">Figures appear here as soon as observers send signed tally sheets.</Empty>;
  }
  return (
    <section aria-label={`${data.contest.name} totals`} className="sheet p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2>{data.contest.name}</h2>
          <p className="num text-sm text-muted">
            Partial: {confirmed + verified + unconfirmed} of {data.stationCount} stations counted. As of{' '}
            {new Date(query.dataUpdatedAt).toLocaleTimeString()}
          </p>
        </div>
        <p className="num">
          <strong className="text-2xl">{data.totalVotes.toLocaleString()}</strong> votes counted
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
              <div className="h-2 rounded bg-accent" style={{ width: `${c.percentage}%` }} />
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
