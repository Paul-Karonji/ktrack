'use client';

import { CheckCheck, Search } from 'lucide-react';
import Link from 'next/link';
import type { Confidence } from '@ktrack/shared';
import { LogoMark } from '@/components/logo';
import { ContestTabs, LiveFlag, Totals, useContestChoice } from '@/components/results-view';
import { ConfidenceBadge, ErrorState, Loading } from '@/components/ui';
import { homeFor, useSession } from '@/lib/auth';

const WRAP = 'mx-auto w-full max-w-5xl px-4';
const HEADING = 'text-2xl tracking-tight sm:text-3xl';

const EXAMPLE = [
  ['Candidate A', 214],
  ['Candidate B', 163],
  ['Candidate C', 41],
] as const;
const EXAMPLE_TOTAL = EXAMPLE.reduce((sum, [, votes]) => sum + votes, 0);

const RULES: { when: string; value: Confidence; then: string }[] = [
  { when: 'One observer reports', value: 'UNCONFIRMED', then: 'The figures are counted, and marked as resting on a single report.' },
  { when: 'A second observer reports the same figures', value: 'CONFIRMED', then: 'The station is still counted only once.' },
  { when: 'Any observer reports different figures', value: 'DISPUTED', then: 'The station leaves the tally, even if it is two against one.' },
  { when: 'A coordinator accepts one of the reports', value: 'VERIFIED', then: 'That report is counted, and the decision goes in the audit log.' },
];

/** The logo's idea with figures in it: two matching columns become one count. */
function TwoReports() {
  return (
    <figure className="w-full">
      <figcaption className="mb-2 text-sm font-semibold text-muted">Example, not real results</figcaption>
      <table className="num -mx-2 w-[calc(100%+1rem)] table-fixed border-separate border-spacing-x-2 border-spacing-y-0 text-lg sm:text-xl">
        <caption className="sr-only">Two example reports from one polling station with the same figures</caption>
        <thead>
          <tr className="text-sm">
            <th scope="col" className="w-[36%] text-left font-semibold">
              Form 34A
            </th>
            {['Observer 1', 'Observer 2'].map((name) => (
              <th key={name} scope="col" className="whitespace-nowrap bg-ink pb-1 pl-1 pr-3 pt-3 text-right font-semibold text-white">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {EXAMPLE.map(([name, votes]) => (
            <tr key={name}>
              <th scope="row" className="border-b border-rule py-2.5 text-left text-base font-normal">
                {name}
              </th>
              <td className="border-b border-white/25 bg-ink px-3 text-right font-semibold text-white">{votes}</td>
              <td className="border-b border-white/25 bg-ink px-3 text-right font-semibold text-white">{votes}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-3 text-left text-base">
              Total
            </th>
            <td className="bg-ink px-3 text-right font-bold text-white">{EXAMPLE_TOTAL}</td>
            <td className="bg-ink px-3 text-right font-bold text-white">{EXAMPLE_TOTAL}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-4 bg-accent px-4 py-3 text-white">
        <span className="flex items-center gap-2 font-bold">
          <CheckCheck aria-hidden className="h-5 w-5" />
          Both reports match
        </span>
        <span className="num">{EXAMPLE_TOTAL} votes, counted once</span>
      </p>
    </figure>
  );
}

export default function HomePage() {
  const { contests, contestId, setContestId } = useContestChoice();
  const { user } = useSession();
  return (
    <>
      <section className="border-b border-rule bg-white">
        <div className={`${WRAP} grid items-center gap-10 py-10 md:grid-cols-[1.1fr_1fr] md:gap-12 md:py-20`}>
          <div>
            <h1 className="text-[2.75rem] font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-6xl">Count what the signed sheet says.</h1>
            <p className="mt-5 max-w-md text-lg text-muted">
              Observers photograph the signed results form at their polling station. KTrack adds up the figures and shows you the evidence.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/results" className="btn-primary">
                See the tally
              </Link>
              {user ? (
                <Link href={homeFor(user)} className="btn-secondary">
                  Go to my work
                </Link>
              ) : (
                <Link href="/signup" className="btn-secondary">
                  Become an observer
                </Link>
              )}
            </div>
          </div>
          <TwoReports />
        </div>
      </section>

      <section className={`${WRAP} py-12 md:py-16`}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className={HEADING}>The tally so far</h2>
          <LiveFlag />
        </div>
        {contests.isLoading ? (
          <Loading rows={2} />
        ) : contests.isError && !contests.data ? (
          <ErrorState error={contests.error} retry={() => void contests.refetch()} />
        ) : !contestId ? (
          <p className="border-l-4 border-ink bg-white p-4">No contest has been set up yet.</p>
        ) : (
          <>
            <ContestTabs contests={contests.data!} value={contestId} onChange={setContestId} />
            <Totals contestId={contestId} slim />
          </>
        )}
      </section>

      <section className="border-t border-rule bg-white">
        <div className={`${WRAP} grid gap-8 py-12 md:grid-cols-[1fr_2fr] md:gap-12 md:py-16`}>
          <div>
            <h2 className={HEADING}>How a station gets counted</h2>
            <p className="mt-3 text-muted">Every station carries one of these four labels, so you can see how firm its figures are.</p>
          </div>
          <ul className="border-t-2 border-ink">
            {RULES.map((rule) => (
              <li key={rule.value} className="grid gap-x-6 gap-y-2 border-b border-rule py-5 sm:grid-cols-[1fr_auto]">
                <div>
                  <h3 className="text-lg font-bold">{rule.when}</h3>
                  <p className="mt-1 text-muted">{rule.then}</p>
                </div>
                <div className="sm:pt-0.5">
                  <ConfidenceBadge value={rule.value} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-ink text-white">
        <div className={`${WRAP} grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16`}>
          <div>
            <h2 className={HEADING}>Check a station yourself</h2>
            <form action="/results" className="mt-5">
              <label htmlFor="station-search" className="mb-1 block font-semibold">
                Find a station, place or IEBC code
              </label>
              <div className="flex gap-2">
                <input id="station-search" name="q" type="search" required className="input min-w-0 flex-1" />
                <button type="submit" className="btn border-white bg-white text-ink hover:bg-paper">
                  <Search aria-hidden className="h-4 w-4" />
                  Search
                </button>
              </div>
            </form>
          </div>
          <div className="space-y-4 text-white/85">
            <p>Each station page shows the photo of its form next to the figures each observer entered.</p>
            <p>
              Every report also has a fingerprint, a code worked out from its figures and photo. If either is changed later, the code no longer
              matches. Anyone can run that check.
            </p>
          </div>
        </div>
      </section>

      {!user && (
        <section className={`${WRAP} flex flex-wrap items-center justify-between gap-6 py-12 md:py-16`}>
          <div className="max-w-xl">
            <h2 className={HEADING}>Will you be at a polling station?</h2>
            <p className="mt-3 text-muted">
              Bring a phone with a camera. A coordinator approves each observer first. If the network drops, your report waits on your phone and
              is sent when you are back online.
            </p>
          </div>
          <Link href="/signup" className="btn-primary">
            Become an observer
          </Link>
        </section>
      )}

      <footer className="mt-auto border-t border-rule bg-white">
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-6 text-sm text-muted`}>
          <p className="flex max-w-xl items-center gap-3">
            <LogoMark className="h-6 w-6 shrink-0" />
            KTrack (Kenya Track) is independent. It does not run elections, certify results or declare winners.
          </p>
          <a href="https://github.com/Paul-Karonji/ktrack" className="inline-flex min-h-[44px] items-center font-semibold text-ink underline underline-offset-4">
            Read the source code
          </a>
        </div>
      </footer>
    </>
  );
}
