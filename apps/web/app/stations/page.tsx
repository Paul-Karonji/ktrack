'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import type { Page, SessionUser, Station } from '@votewatch/shared';
import { Guard } from '@/components/guard';
import { AccountBadge, Button, Empty, ErrorState, Field, Loading, Notice, PageHeader, Pager } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAssignments } from '@/lib/queries';


function Stations({ user }: { user: SessionUser }) {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const mine = useAssignments();
  const all = useQuery({
    queryKey: ['stations', search, page],
    queryFn: () => api<Page<Station>>(`/stations?page=${page}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const request = useMutation({
    mutationFn: (pollingStationId: string) => api('/me/assignments', { method: 'POST', body: { pollingStationId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['assignments'] }),
  });
  const asked = new Set(mine.data?.map((a) => a.station.id));

  return (
    <div className="space-y-8">
      <PageHeader title="Your stations" intro="Ask to cover a polling station. You can report once a coordinator approves it." />
      {user.status !== 'APPROVED' && (
        <Notice tone="warn" title="Your account is waiting for approval">
          You can ask for stations now. Reporting opens after a coordinator approves you.
        </Notice>
      )}
      <section aria-label="Your requests">
        {mine.isLoading ? (
          <Loading rows={1} />
        ) : mine.isError && !mine.data ? (
          <ErrorState error={mine.error} retry={() => void mine.refetch()} />
        ) : mine.data!.length === 0 ? (
          <Empty title="No station yet">Find yours below and ask to cover it.</Empty>
        ) : (
          <ul className="sheet divide-y divide-rule">
            {mine.data!.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-semibold">{a.station.name}</p>
                  <p className="text-sm text-muted">{[a.station.ward, a.station.county, a.station.code].filter(Boolean).join(', ')}</p>
                  <AccountBadge value={a.status} />
                </div>
                {a.status === 'APPROVED' && user.status === 'APPROVED' && (
                  <Link href={`/submit?station=${a.station.id}`} className="btn-primary">
                    Report from here
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3">Find a station</h2>
        <Field label="Name, place or IEBC code">
          {(p) => (
            <input
              {...p}
              type="search"
              className="input mb-3 max-w-md"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          )}
        </Field>
        {request.isError && <Notice tone="bad">{errorText(request.error)}</Notice>}
        {all.isLoading ? (
          <Loading />
        ) : all.isError && !all.data ? (
          <ErrorState error={all.error} retry={() => void all.refetch()} />
        ) : all.data!.total === 0 ? (
          <Empty title="No station matches">Ask your coordinator to add it.</Empty>
        ) : (
          <>
            <ul className="sheet divide-y divide-rule">
              {all.data!.items.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div>
                    <p className="font-semibold">{s.name}</p>
                    <p className="text-sm text-muted">{[s.ward, s.constituency, s.county, s.code].filter(Boolean).join(', ')}</p>
                  </div>
                  {asked.has(s.id) ? (
                    <span className="text-muted">Already requested</span>
                  ) : (
                    <Button className="btn-secondary" busy={request.isPending && request.variables === s.id} busyLabel="Asking…" onClick={() => request.mutate(s.id)}>
                      Ask to cover
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <Pager page={page} pageSize={all.data!.pageSize} total={all.data!.total} onPage={setPage} />
          </>
        )}
      </section>
    </div>
  );
}

export default function StationsPage() {
  return <Guard role="OBSERVER">{(user) => <Stations user={user} />}</Guard>;
}
