'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { PASSWORD_MIN, SessionUser } from '@votewatch/shared';
import { Guard } from '@/components/guard';
import { AccountBadge, Button, Field, Notice, PageHeader } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { homeFor, useSession } from '@/lib/auth';

function Account({ user }: { user: SessionUser }) {
  const router = useRouter();
  const { signedIn } = useSession();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api('/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
      const forced = user.mustChangePassword;
      signedIn({ ...user, mustChangePassword: false });
      setCurrent('');
      setNew('');
      setState({ done: true });
      if (forced) router.replace(homeFor(user));
    } catch (e) {
      setState({ error: errorText(e) });
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Your account" intro={user.username} actions={<AccountBadge value={user.status} />} />
      {user.mustChangePassword && <Notice tone="warn" title="Choose a new password">You signed in with a temporary one.</Notice>}
      <form onSubmit={submit} className="sheet mt-3 space-y-4 p-5">
        <h2>Change password</h2>
        <Field label={user.mustChangePassword ? 'Temporary password' : 'Current password'}>
          {(p) => <input {...p} className="input" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <Field label="New password" hint={`At least ${PASSWORD_MIN} characters`}>
          {(p) => <input {...p} className="input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required value={newPassword} onChange={(e) => setNew(e.target.value)} />}
        </Field>
        {state.error && <Notice tone="bad">{state.error}</Notice>}
        {state.done && <Notice tone="ok">Password changed. Other devices have been signed out.</Notice>}
        <Button type="submit" className="btn-primary w-full" busy={state.busy} busyLabel="Saving…">
          Change password
        </Button>
      </form>
    </div>
  );
}

export default function AccountPage() {
  return <Guard role="ANY">{(user) => <Account user={user} />}</Guard>;
}
