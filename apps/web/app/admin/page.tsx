'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ErrorState, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

interface Summary {
  pendingObservers: number;
  pendingAssignments: number;
  openConflicts: number;
  submissions: Record<string, number>;
}

export default function AdminOverview() {
  const query = useQuery({ queryKey: ['admin', 'summary'], queryFn: () => api<Summary>('/admin/summary') });
  if (query.isLoading) return <Loading />;
  if (query.isError && !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const s = query.data!;
  const cards = [
    ['Open conflicts', s.openConflicts, '/admin/conflicts'],
    ['Observers waiting', s.pendingObservers, '/admin/observers'],
    ['Station requests', s.pendingAssignments, '/admin/observers'],
    ['Duplicate reports', s.submissions.SUSPICIOUS ?? 0, '/admin/reports?status=SUSPICIOUS'],
    ['Rejected reports', s.submissions.INVALID ?? 0, '/admin/reports?status=INVALID'],
    ['Received reports', s.submissions.VALID ?? 0, '/admin/reports?status=VALID'],
  ] as const;
  return (
    <div>
      <PageHeader title="Coordinator overview" intro="What needs a decision comes first." />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value, href]) => (
          <li key={label}>
            <Link href={href} className="sheet block p-4 hover:border-ink">
              <span className="num block text-3xl font-bold">{value}</span>
              <span className="text-muted">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
