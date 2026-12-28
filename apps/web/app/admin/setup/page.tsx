'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import type { Contest, Page, Station } from '@votewatch/shared';
import { Button, Empty, ErrorState, Field, Loading, Notice, PageHeader, Pager } from '@/components/ui';
import { announce } from '@/lib/announce';
import { api, errorText } from '@/lib/api';

function useSave(onDone?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: { path: string; method: string; body: unknown }) => api(c.path, { method: c.method, body: c.body }),
    onSuccess: async () => {
      onDone?.();
      await client.invalidateQueries();
    },
  });
}

/** A one-line "name it and add it" form. */
function AddNamed({ label, path, extra }: { label: string; path: string; extra?: Record<string, string> }) {
  const [name, setName] = useState('');
  const save = useSave(() => {
    announce(`${name} added`);
    setName('');
  });
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ path, method: 'POST', body: { ...extra, name } });
      }}
    >
      <div className="min-w-[14rem] flex-1">
        <Field label={label} error={save.isError ? errorText(save.error) : undefined}>
          {(p) => <input {...p} className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>
      <Button type="submit" busy={save.isPending} busyLabel="Adding…">
        Add
      </Button>
    </form>
  );
}

function Ballot() {
  const query = useQuery({ queryKey: ['admin', 'contests'], queryFn: () => api<Contest[]>('/admin/contests') });
  const save = useSave();
  const toggle = (path: string, active: boolean, what: string) => {
    if (active && !window.confirm(`${what}? Observers will no longer be able to report it.`)) return;
    save.mutate({ path, method: 'PATCH', body: { active: !active } }, { onSuccess: () => announce('Saved') });
  };
  return (
    <section className="space-y-3">
      <h2>Ballot</h2>
      {save.isError && <Notice tone="bad">{errorText(save.error)}</Notice>}
      {query.isLoading ? (
        <Loading rows={2} />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        query.data!.map((c) => (
          <div key={c.id} className="sheet p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">
                {c.name} {!c.active && <span className="text-muted">(closed)</span>}
              </h3>
              <Button className="btn-secondary" aria-label={`${c.active ? 'Close' : 'Reopen'} contest ${c.name}`} onClick={() => toggle(`/admin/contests/${c.id}`, c.active, `Close the ${c.name} contest`)}>
                {c.active ? 'Close contest' : 'Reopen contest'}
              </Button>
            </div>
            <ul className="mb-3 divide-y divide-rule">
              {c.candidates.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-2 py-1">
                  <span className={k.active ? '' : 'text-muted line-through'}>{k.name}</span>
                  <Button className="btn-secondary" aria-label={`${k.active ? 'Remove' : 'Restore'} ${k.name}`} onClick={() => toggle(`/admin/candidates/${k.id}`, k.active, `Remove ${k.name} from the ballot`)}>
                    {k.active ? 'Remove' : 'Restore'}
                  </Button>
                </li>
              ))}
            </ul>
            <AddNamed label={`New candidate for ${c.name}`} path="/admin/candidates" extra={{ contestId: c.id }} />
          </div>
        ))
      )}
      <div className="sheet p-4">
        <AddNamed label="New contest" path="/admin/contests" />
      </div>
    </section>
  );
}

const BLANK = { name: '', county: '', ward: '', registeredVoters: '' };

function Stations() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(BLANK);
  const query = useQuery({
    queryKey: ['admin', 'stations', search, page],
    queryFn: () => api<Page<Station>>(`/admin/stations?page=${page}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const add = useSave(() => {
    setForm(BLANK);
    announce('Station added');
  });
  const toggle = useSave();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({
      path: '/admin/stations',
      method: 'POST',
      body: {
        name: form.name,
        county: form.county || null,
        ward: form.ward || null,
        registeredVoters: form.registeredVoters ? Number(form.registeredVoters) : null,
      },
    });
  };
  const input = (key: keyof typeof BLANK, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label}>{(p) => <input {...p} {...props} className="input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}</Field>
  );
  return (
    <section className="space-y-3">
      <h2>Polling stations</h2>
      <form onSubmit={submit} className="sheet grid gap-3 p-4 sm:grid-cols-2">
        {input('name', 'Station name', { required: true, minLength: 3 })}
        {input('registeredVoters', 'Registered voters', { inputMode: 'numeric', pattern: '\\d*' })}
        {input('county', 'County')}
        {input('ward', 'Ward')}
        {add.isError && <Notice tone="bad">{errorText(add.error)}</Notice>}
        <Button type="submit" className="btn-primary sm:col-span-2" busy={add.isPending} busyLabel="Adding…">
          Add station
        </Button>
      </form>
      <Field label="Find a station, place or IEBC code">
        {(p) => (
          <input
            {...p}
            type="search"
            className="input"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        )}
      </Field>
      {toggle.isError && <Notice tone="bad">{errorText(toggle.error)}</Notice>}
      {query.isLoading ? (
        <Loading rows={2} />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data!.total === 0 ? (
        <Empty title={search ? 'No station matches' : 'No stations yet'} />
      ) : (
        <>
          <ul className="sheet divide-y divide-rule">
            {query.data!.items.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <p className={`font-semibold ${s.active ? '' : 'text-muted line-through'}`}>{s.name}</p>
                  <p className="num text-sm text-muted">
                    {[s.ward, s.constituency, s.county, s.code, s.registeredVoters && `${s.registeredVoters.toLocaleString()} voters`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    className="btn-secondary"
                    aria-label={`Change registered voters for ${s.name}`}
                    onClick={() => {
                      const value = window.prompt(`Registered voters at ${s.name}`, String(s.registeredVoters ?? ''));
                      if (value === null || !/^\d{1,7}$/.test(value.trim())) return;
                      toggle.mutate({ path: `/admin/stations/${s.id}`, method: 'PATCH', body: { registeredVoters: Number(value) } }, { onSuccess: () => announce('Saved') });
                    }}
                  >
                    Voters
                  </Button>
                  <Button
                    className="btn-secondary"
                    aria-label={`${s.active ? 'Close' : 'Reopen'} ${s.name}`}
                    onClick={() => {
                      if (s.active && !window.confirm(`Close ${s.name}? Its observers can no longer report from it.`)) return;
                      toggle.mutate({ path: `/admin/stations/${s.id}`, method: 'PATCH', body: { active: !s.active } }, { onSuccess: () => announce('Saved') });
                    }}
                  >
                    {s.active ? 'Close' : 'Reopen'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={query.data!.pageSize} total={query.data!.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

export default function SetupPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Stations and ballot" intro="Observers can only choose from what is listed here." />
      <div className="grid gap-8 lg:grid-cols-2">
        <Stations />
        <Ballot />
      </div>
    </div>
  );
}
