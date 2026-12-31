'use client';

import {
  BarChart3,
  ClipboardList,
  FileCheck2,
  Home,
  Inbox,
  ListChecks,
  LogOut,
  MapPin,
  ScrollText,
  UserRound,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { LogoMark } from '@/components/logo';
import { useSession, useSessionExpiry } from '@/lib/auth';
import { ANNOUNCE_EVENT, announce } from '@/lib/announce';
import { getDraft, listDrafts } from '@/lib/drafts';
import { SENT_EVENT, SendResult, sendDraft } from '@/lib/send';

const PUBLIC = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/results', label: 'Results', icon: BarChart3 },
];
const OBSERVER = [
  { href: '/stations', label: 'Stations', icon: MapPin },
  { href: '/submit', label: 'Report', icon: FileCheck2 },
  { href: '/my-submissions', label: 'My reports', icon: ClipboardList },
  { href: '/results', label: 'Results', icon: BarChart3 },
];
const ADMIN = [
  { href: '/admin', label: 'Overview', icon: Inbox },
  { href: '/admin/reports', label: 'Reports', icon: FileCheck2 },
  { href: '/admin/conflicts', label: 'Conflicts', icon: ListChecks },
  { href: '/admin/observers', label: 'Observers', icon: Users },
  { href: '/admin/setup', label: 'Stations and ballot', icon: MapPin },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
  { href: '/results', label: 'Results', icon: BarChart3 },
];

const RETRY_MS = 30_000;

/** Sends queued reports whenever the phone is back online, from any screen. */
function useOutbox(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const flush = async () => {
      if (!navigator.onLine) return;
      for (const { key, queued } of await listDrafts(userId)) {
        // Read again just before sending: it may have been edited or cleared.
        const draft = queued ? await getDraft(key) : undefined;
        if (draft?.queued) await sendDraft(draft, true);
      }
    };
    const run = () => void flush().catch(() => {});
    run();
    window.addEventListener('online', run);
    const timer = setInterval(run, RETRY_MS);
    return () => {
      window.removeEventListener('online', run);
      clearInterval(timer);
    };
  }, [userId]);
}

/** One region that is always present, so screen readers hear changes to it. */
function Announcer() {
  const path = usePathname();
  const [message, setMessage] = useState('');
  useEffect(() => {
    const say = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    const sent = (event: Event) => {
      const { result, background } = (event as CustomEvent<{ result: SendResult; background: boolean }>).detail;
      // A report sent by hand shows its own receipt.
      if (!background) return;
      if (result.state === 'sent') announce('A saved report reached the server. See My reports.');
      if (result.state === 'refused') announce(`A saved report was not accepted: ${result.message}`);
    };
    window.addEventListener(ANNOUNCE_EVENT, say);
    window.addEventListener(SENT_EVENT, sent);
    return () => {
      window.removeEventListener(ANNOUNCE_EVENT, say);
      window.removeEventListener(SENT_EVENT, sent);
    };
  }, []);
  useEffect(() => setMessage(''), [path]);
  return (
    <div role="status" className={message ? 'mx-auto w-full max-w-5xl px-4 pt-3' : 'sr-only'}>
      {message && <p className="rounded-md border-l-4 border-accent bg-accent-soft p-3 font-semibold">{message}</p>}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { user, signOut } = useSession();
  useSessionExpiry();
  useOutbox(user?.role === 'OBSERVER' ? user.id : undefined);

  const links = user?.role === 'ADMIN' ? ADMIN : user ? OBSERVER : PUBLIC;
  const current = (href: string) => (href === '/' || href === '/admin' ? path === href : path.startsWith(href));
  const bottomBar = user?.role !== 'ADMIN';
  const home = path === '/'; // Its bands run edge to edge, so it sets its own margins.
  const leave = async () => {
    const unsent = user?.role === 'OBSERVER' ? (await listDrafts(user.id).catch(() => [])).filter((d) => d.queued).length : 0;
    if (unsent && !window.confirm(`${unsent} report(s) have not been sent. They stay on this phone but are only sent after you sign in again. Sign out?`)) return;
    if (!(await signOut())) announce('Could not sign out: no connection. You are still signed in on this phone.');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">
        Skip to content
      </a>
      <p className="bg-ink px-4 py-1.5 text-center text-sm font-semibold text-white">
        Unofficial citizen tally. Only the IEBC declares results.
      </p>
      <header className="border-b border-rule bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <Link href="/" className="flex min-h-[44px] items-center gap-2 text-lg font-bold">
            <LogoMark className="h-7 w-7" />
            <span>KTrack</span>
            <span className="hidden text-sm font-normal text-muted sm:inline">Kenya Track</span>
          </Link>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link href="/account" className="btn-secondary max-w-[9rem] sm:max-w-[16rem]" aria-label={`Account: ${user.username}`}>
                  <UserRound aria-hidden className="h-4 w-4 shrink-0" />
                  <span className="truncate">{user.username}</span>
                </Link>
                <button type="button" onClick={() => void leave()} className="btn-secondary" aria-label="Sign out">
                  <LogOut aria-hidden className="h-4 w-4" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="btn-secondary">
                  Sign in
                </Link>
                <Link href="/signup" className="btn-primary">
                  Join
                </Link>
              </>
            )}
          </div>
        </div>
        <nav aria-label="Main" className={`mx-auto max-w-5xl px-2 ${bottomBar ? 'hidden md:block' : ''}`}>
          <ul className="flex flex-wrap">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={current(l.href) ? 'page' : undefined}
                  className="flex min-h-[44px] items-center whitespace-nowrap border-b-4 border-transparent px-3 font-semibold text-muted aria-[current=page]:border-accent aria-[current=page]:text-ink"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <Announcer />
      <main
        id="main"
        className={
          home
            ? `flex w-full flex-1 flex-col ${bottomBar ? 'pb-16 md:pb-0' : ''}`
            : `mx-auto w-full max-w-5xl flex-1 px-4 py-6 ${bottomBar ? 'pb-28 md:pb-10' : ''}`
        }
      >
        {children}
      </main>
      {bottomBar && (
        <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-white md:hidden">
          <ul className="flex">
            {links.map((l) => (
              <li key={l.href} className="flex-1">
                <Link
                  href={l.href}
                  aria-current={current(l.href) ? 'page' : undefined}
                  className="flex min-h-[60px] flex-col items-center justify-center gap-0.5 border-t-4 border-transparent text-sm font-semibold text-muted aria-[current=page]:border-accent aria-[current=page]:text-accent"
                >
                  <l.icon aria-hidden className="h-5 w-5" />
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
