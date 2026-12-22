'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { PASSWORD_MIN, SessionUser, USERNAME_HINT } from '@votewatch/shared';
import { api, errorText, safeNext } from '@/lib/api';
import { homeFor, useSession } from '@/lib/auth';
import { Button, Field, Notice, useTitle } from './ui';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const params = useSearchParams();
  const { signedIn } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signup = mode === 'signup';
  useTitle(signup ? 'Become an observer' : 'Sign in');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await api<SessionUser>(`/auth/${mode}`, { method: 'POST', body: { username, password } });
      signedIn(user);
      router.replace(user.mustChangePassword ? '/account' : safeNext(params.get('next'), homeFor(user)));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2">{signup ? 'Become an observer' : 'Sign in'}</h1>
      <p className="mb-4 text-muted">
        {signup
          ? 'No email or phone number is needed. A coordinator approves each account before it can send reports.'
          : 'Observers and coordinators sign in here.'}
      </p>
      {params.get('expired') && <Notice tone="warn">Your session ended. Sign in again; unsent reports are still saved.</Notice>}
      <form onSubmit={submit} className="sheet mt-3 space-y-4 p-5">
        <Field label="Username" hint={signup ? `${USERNAME_HINT}. Do not use your real name.` : undefined}>
          {(p) => (
            <input {...p} className="input" autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} />
          )}
        </Field>
        <Field label="Password" hint={signup ? `At least ${PASSWORD_MIN} characters` : undefined}>
          {(p) => (
            <input
              {...p}
              className="input"
              type={show ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              minLength={signup ? PASSWORD_MIN : undefined}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <label className="flex min-h-[44px] items-center gap-2">
          <input type="checkbox" className="h-5 w-5" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show password
        </label>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" className="btn-primary w-full" busy={busy} busyLabel={signup ? 'Creating account…' : 'Signing in…'}>
          {signup ? 'Create account' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-4 text-center">
        {signup ? 'Already registered? ' : 'New observer? '}
        <Link href={signup ? '/login' : '/signup'} className="font-semibold underline">
          {signup ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
      {!signup && <p className="mt-2 text-center text-sm text-muted">Forgot your password? Ask your coordinator for a temporary one.</p>}
    </div>
  );
}
