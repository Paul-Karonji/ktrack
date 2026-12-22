'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { Role, SessionUser } from '@votewatch/shared';
import { ApiError, SESSION_EXPIRED, api } from './api';

const KEY = ['session'];
// So that whichever redirect runs last still says why the person was signed out.
let expired = false;
const loginUrl = (path: string) => `/login?${expired ? 'expired=1&' : ''}next=${encodeURIComponent(path)}`;
export const homeFor = (user: SessionUser) => (user.role === 'ADMIN' ? '/admin' : '/stations');

/** The session lives in an httpOnly cookie; the server is the only source of truth. */
export function useSession() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      try {
        return await api<SessionUser>('/auth/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
  return {
    user: query.data ?? null,
    loading: query.isLoading,
    failed: query.isError && query.data === undefined,
    retry: () => void query.refetch(),
    signedIn: (user: SessionUser) => {
      expired = false;
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      client.setQueryData(KEY, user);
    },
    signOut: async () => {
      try {
        await api('/auth/logout', { method: 'POST' });
      } catch (error) {
        // Without the server the cookie stays, so do not pretend to be signed out.
        if (!(error instanceof ApiError && error.status === 401)) return false;
      }
      client.clear();
      window.location.assign('/');
      return true;
    },
  };
}

/** Sends people whose session ended back to sign-in, remembering where they were. */
export function useSessionExpiry() {
  const client = useQueryClient();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    const onExpired = () => {
      expired = true;
      client.setQueryData(KEY, null);
      router.replace(loginUrl(path));
    };
    window.addEventListener(SESSION_EXPIRED, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, [client, router, path]);
}

/** Redirects anyone without the role. The API enforces the same rule. */
export function useRequireRole(role: Role | 'ANY') {
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  const { user, loading, failed } = session;
  useEffect(() => {
    if (loading || failed) return;
    if (!user) router.replace(loginUrl(path));
    else if (user.mustChangePassword && path !== '/account') router.replace('/account');
    else if (role !== 'ANY' && user.role !== role) router.replace(homeFor(user));
  }, [user, loading, failed, role, router, path]);
  const allowed = !!user && (role === 'ANY' || user.role === role) && (!user.mustChangePassword || path === '/account');
  return { ...session, allowed };
}
