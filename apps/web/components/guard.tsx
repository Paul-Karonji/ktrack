'use client';

import { ReactNode } from 'react';
import type { Role, SessionUser } from '@votewatch/shared';
import { useRequireRole } from '@/lib/auth';
import { ErrorState, Loading } from './ui';

export function Guard({ role, children }: { role: Role | 'ANY'; children: (user: SessionUser) => ReactNode }) {
  const { user, allowed, failed, retry } = useRequireRole(role);
  if (failed) return <ErrorState error={null} retry={retry} />;
  if (!allowed || !user) return <Loading label="Checking your sign-in" rows={2} />;
  return <>{children(user)}</>;
}
