'use client';

import Link from 'next/link';
import { ContestTabs, LiveFlag, Totals, useContestChoice } from '@/components/results-view';
import { ErrorState, Loading } from '@/components/ui';

const STEPS = [
  ['Photograph', 'An approved observer photographs the signed tally sheet at their polling station.'],
  ['Compare', 'Figures from different observers are checked against each other. Disagreements are not counted.'],
  ['Verify', 'Every report carries a fingerprint of its figures and photo that anyone can recheck.'],
];

export default function HomePage() {
  const { contests, contestId, setContestId } = useContestChoice();
  return (
    <div className="space-y-10">
      <section className="border-b-2 border-ink pb-6">
        <h1 className="max-w-2xl text-3xl sm:text-4xl">Count what the signed sheet says.</h1>
        <p className="mt-3 max-w-2xl text-muted">
          KTrack (Kenya Track) is a citizen parallel tally. It does not run elections or declare winners.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/results" className="btn-primary">
            See the tally
          </Link>
          <Link href="/signup" className="btn-secondary">
            Become an observer
          </Link>
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2>Latest figures</h2>
          <LiveFlag />
        </div>
        {contests.isLoading ? (
          <Loading rows={2} />
        ) : contests.isError && !contests.data ? (
          <ErrorState error={contests.error} retry={() => void contests.refetch()} />
        ) : (
          <>
            <ContestTabs contests={contests.data!} value={contestId} onChange={setContestId} />
            {contestId && <Totals contestId={contestId} />}
          </>
        )}
      </section>

      <section>
        <h2 className="mb-3">How it works</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="sheet p-4">
              <p className="num text-sm font-bold text-accent">Step {i + 1}</p>
              <p className="font-bold">{title}</p>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
