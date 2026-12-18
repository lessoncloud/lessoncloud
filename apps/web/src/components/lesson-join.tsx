'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../lib/api';
import { LearningLayout, Panel, Notice, action, control } from './learning-ui';
export function LessonJoin() {
  const router = useRouter(),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const open = useCallback(
    (value: string) => {
      setBusy(true);
      setError('');
      void apiFetch<{ releaseId: string; tenantId: string }>('/learning/lesson-plans/join', {
        method: 'POST',
        body: { code: value.trim() },
      })
        .then((r) => router.replace(`/console/learn/lessons/${r.releaseId}?tenant=${r.tenantId}`))
        .catch((e: Error & { status?: number }) => {
          setError(
            e.status === 400 || e.status === 404 || /validation|not found|invalid/i.test(e.message)
              ? 'This lesson code is not valid or has been turned off. Check it with your educator and try again.'
              : e.message,
          );
          setBusy(false);
        });
    },
    [router],
  );
  const opened = useRef(false);
  useEffect(() => {
    const fromLink = new URLSearchParams(location.search).get('code') ?? '';
    setCode(fromLink);
    // A sharing link is the request to open the lesson; only a typed code needs the button.
    if (fromLink.trim() && !opened.current) {
      opened.current = true;
      open(fromLink);
    }
  }, [open]);
  return (
    <LearningLayout
      title="Open a lesson"
      description="Use the link or code your educator shared. Your answers and learning progress stay individual."
    >
      <Panel>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            open(code);
          }}
        >
          <label className="grid gap-2">
            Lesson code
            <input
              className={control + ' w-full'}
              value={code}
              autoComplete="off"
              onChange={(e) => setCode(e.target.value)}
              required
              maxLength={160}
            />
          </label>
          <button className={action} disabled={busy || !code.trim()}>
            {busy ? 'Opening…' : 'Open lesson'}
          </button>
          {error && <Notice error>{error}</Notice>}
        </form>
      </Panel>
    </LearningLayout>
  );
}
