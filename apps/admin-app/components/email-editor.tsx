'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, PencilLine, RotateCcw, Send } from 'lucide-react';
import clsx from 'clsx';
import { emailEnabled, emailTemplate, renderEmail, sampleValues } from '@lessoncloud/db/email-templates';
import { resetEmailTemplate, saveEmailTemplate, sendTestEmail } from '@/server/actions';
import type { EmailEdit } from '@/server/queries';
import { useActions } from './actions';

/** View an email as people receive it, or edit its wording with a live preview. */
export function EmailEditor({
  templateKey,
  edit,
  ready,
  canSendTest,
  origin,
}: {
  templateKey: string;
  edit: EmailEdit | null;
  ready: boolean;
  canSendTest: boolean;
  origin: string;
}) {
  const def = emailTemplate(templateKey)!;
  const router = useRouter();
  const { perform } = useActions();
  const saved = {
    subject: edit?.subject ?? def.subject,
    heading: edit?.heading ?? def.heading,
    body: edit?.body ?? def.body,
    buttonLabel: edit?.buttonLabel ?? def.button?.label ?? '',
    note: edit?.note ?? def.note ?? '',
    enabled: emailEnabled(def, edit),
  };
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = mode === 'edit' ? form : saved;
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const preview = useMemo(
    () =>
      renderEmail(def, sampleValues(def), {
        origin,
        override: {
          subject: shown.subject,
          heading: shown.heading,
          body: shown.body,
          buttonLabel: shown.buttonLabel,
          note: shown.note,
        },
      }),
    [def, origin, shown.subject, shown.heading, shown.body, shown.buttonLabel, shown.note],
  );

  async function act(name: string, work: () => ReturnType<typeof saveEmailTemplate>, after?: () => void) {
    setBusy(name);
    setMessage(null);
    const result = await perform(work);
    setBusy('');
    setMessage(result.ok ? { ok: true, text: result.message ?? 'Done.' } : { ok: false, text: result.error });
    if (result.ok) {
      after?.();
      router.refresh();
    }
  }

  const field = (label: string, key: 'subject' | 'heading' | 'buttonLabel' | 'note', hint?: string) => (
    <label className="grid gap-1.5 text-sm font-semibold">
      {label}
      <input className="field font-normal" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      {hint && <span className="text-xs font-normal text-ink-faint">{hint}</span>}
    </label>
  );

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-flex rounded-control border border-line bg-surface p-1">
          {(
            [
              ['view', 'View', Eye],
              ['edit', 'Edit', PencilLine],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => {
                setMode(value);
                setMessage(null);
                if (value === 'edit') setForm(saved);
              }}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold',
                mode === value ? 'bg-brand text-white' : 'text-ink-dim hover:text-ink',
              )}
            >
              <Icon size={15} aria-hidden /> {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {canSendTest && (
            <button
              type="button"
              className="btn btn-plain"
              disabled={!!busy}
              title={dirty ? 'Sends the saved version' : undefined}
              onClick={() => act('test', () => sendTestEmail({ key: def.key }))}
            >
              <Send size={15} aria-hidden /> {busy === 'test' ? 'Sending…' : 'Send test to me'}
            </button>
          )}
          {edit && (
            <button
              type="button"
              className="btn btn-plain"
              disabled={!!busy || !ready}
              onClick={() => {
                if (confirm('Go back to the default wording? Your changes to this email are removed.'))
                  void act('reset', () => resetEmailTemplate({ key: def.key }), () => setMode('view'));
              }}
            >
              <RotateCcw size={15} aria-hidden /> Reset to default
            </button>
          )}
        </div>
      </div>

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={clsx('text-sm font-semibold', message.ok ? 'text-good' : 'text-bad')}>
          {message.text}
        </p>
      )}

      <div className={clsx('grid gap-5', mode === 'edit' && 'xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]')}>
        {mode === 'edit' && (
          <form
            className="grid content-start gap-4 rounded-card border border-line bg-surface p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void act('save', () => saveEmailTemplate({ key: def.key, ...form }), () => setMode('view'));
            }}
          >
            {!ready && <p className="text-sm text-warn">Run database migration 11 before saving.</p>}
            {def.required ? (
              <p className="text-sm text-ink-dim">Always sent: sign-up and passwords depend on it.</p>
            ) : (
              <label className="flex items-center justify-between gap-3 text-sm font-semibold">
                Send this email
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--color-brand,#4338ca)]"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
              </label>
            )}
            {field('Subject', 'subject')}
            {field('Heading', 'heading')}
            <label className="grid gap-1.5 text-sm font-semibold">
              Message
              <textarea
                className="field min-h-56 py-2 font-normal leading-relaxed"
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
              <span className="text-xs font-normal text-ink-faint">
                A blank line starts a paragraph. **Bold**, and lines starting with “- ” make a list.
                {def.highlight ? ' A line with just [code] places the code box.' : ''}
              </span>
            </label>
            {def.button && field('Button label', 'buttonLabel', `Opens ${def.button.url}`)}
            {field('Small print', 'note', 'Shown in grey under the button. Leave empty for none.')}
            <div>
              <p className="mb-1.5 text-sm font-semibold">Values you can use</p>
              <div className="flex flex-wrap gap-1.5">
                {def.variables.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    title={`${v.label} — e.g. ${v.sample}`}
                    className="rounded-md bg-ground px-2 py-1 font-mono text-xs text-ink-dim hover:text-ink"
                    onClick={() => void navigator.clipboard?.writeText(`{{${v.key}}}`)}
                  >
                    {`{{${v.key}}}`}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-ink-faint">Click one to copy it.</p>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button type="submit" className="btn btn-primary" disabled={!!busy || !dirty || !ready}>
                {busy === 'save' ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" className="btn btn-plain" disabled={!!busy || !dirty} onClick={() => setForm(saved)}>
                Undo changes
              </button>
            </div>
          </form>
        )}

        <div className="min-w-0 overflow-hidden rounded-card border border-line bg-surface">
          <div className="grid gap-0.5 border-b border-line px-5 py-3 text-sm">
            <span className="text-ink-dim">
              From LessonCloud · {shown.enabled ? 'sent' : <strong className="text-warn">switched off</strong>}
            </span>
            <span className="font-semibold">{preview.subject}</span>
          </div>
          <iframe
            title="Email preview"
            srcDoc={preview.html}
            sandbox=""
            className="block h-[720px] w-full bg-[#f4f4f7]"
          />
        </div>
      </div>
    </div>
  );
}
