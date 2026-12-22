'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Guard } from '@/components/guard';
import { useLiveUpdates } from '@/lib/live';

/** One live connection for the whole console. */
function Live({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  useLiveUpdates(() => void client.invalidateQueries({ queryKey: ['admin'] }));
  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Guard role="ADMIN">{() => <Live>{children}</Live>}</Guard>;
}
