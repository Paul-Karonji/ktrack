'use client';

import { FormEvent, ReactNode, useState } from 'react';
import { announce } from '@/lib/announce';
import { errorText } from '@/lib/api';
import { Button, Dialog, Field, Notice } from './ui';

/** A consequential action with a reason that goes into the audit log. */
export function DecisionDialog({
  title,
  description,
  confirm,
  onConfirm,
  onClose,
}: {
  title: string;
  description: ReactNode;
  confirm: string;
  onConfirm: (comment: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [comment, setComment] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState({ busy: true });
    try {
      await onConfirm(comment);
      announce(`${confirm}: done`);
      onClose();
    } catch (e) {
      setState({ error: errorText(e) });
    }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="mb-3">{description}</div>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Reason" hint="Recorded permanently in the audit log">
          {(p) => <textarea {...p} className="input min-h-[96px]" required minLength={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
        {state.error && <Notice tone="bad">{state.error}</Notice>}
        <Button type="submit" className="btn-primary w-full" busy={state.busy} busyLabel="Saving…">
          {confirm}
        </Button>
      </form>
    </Dialog>
  );
}
