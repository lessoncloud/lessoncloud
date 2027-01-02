'use client';
/** One AI prompt: its versions, what changed between them, a new version, and going back. */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PencilLine } from 'lucide-react';
import clsx from 'clsx';
import { aiPrompt, checkPrompt, diffWords } from '@lessoncloud/db/ai-prompts';
import { ago } from '@/lib/format';
import { savePrompt, activatePrompt } from '@/server/actions';
import type { PromptVersion } from '@/server/ai';
import { ActionButton, useActions } from './actions';
import { Badge, Notice } from './ui';
import { Problem } from './problem';

export function PromptEditor({
  promptKey, versions, activeId, builtInId, ready,
}: {
  promptKey: string;
  versions: PromptVersion[];
  activeId: string | null;
  /** The saved copy of the text in the code, when there is one. */
  builtInId: string | null;
  ready: boolean;
}) {
  const def = aiPrompt(promptKey)!;
  const router = useRouter();
  const { perform } = useActions();
  const builtIn = versions.find((v) => (builtInId ? v.id === builtInId : v.id === ''))!;
  const active = (activeId && versions.find((v) => v.id === activeId)) || builtIn;
  const [openId, setOpenId] = useState(active.id);
  const [compare, setCompare] = useState(true);
  const [draft, setDraft] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const open = versions.find((v) => v.id === openId) ?? active;
  const editing = draft !== null;
  const text = draft ?? open.text;
  // The version in use is compared with the one it replaced; any other with the one in use.
  const other = editing ? open : open.id === active.id ? versions[versions.indexOf(open) + 1] : active;
  const problem = editing ? checkPrompt(def, text) : null;
  const parts = useMemo(() => (compare && other ? diffWords(other.text, text) : null), [compare, other, text]);
  const changed = parts?.some((l) => l.kind !== 'same');
  const outdated = active.id !== builtIn.id && (active.basedOn ?? active.version) !== def.version;

  async function save(use: boolean) {
    setBusy(use ? 'use' : 'save');
    setMessage(null);
    const result = await perform(() => savePrompt({ key: promptKey, text, note, basedOn: open.version.split('-')[0], use }));
    setBusy('');
    if (!result.ok) return setMessage({ ok: false, text: result.error });
    setDraft(null);
    setNote('');
    setOpenId(result.data?.id ?? active.id);
    router.refresh();
  }

  return (
    <div className="grid gap-5">
      {!ready && <Notice>Run database migration 13 to save and switch versions.</Notice>}
      {outdated && (
        <Notice>
          The version in use was written for built-in v{active.basedOn ?? active.version}. The code now has v{def.version}, so check whether its changes are needed here too.
        </Notice>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <section aria-label="Versions" className="overflow-hidden rounded-card border border-line bg-surface">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Versions</h2>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {versions.map((v) => (
              <li key={v.id || 'built-in'}>
                <button
                  type="button"
                  aria-current={v.id === open.id || undefined}
                  disabled={editing}
                  onClick={() => setOpenId(v.id)}
                  className={clsx('block w-full px-4 py-3 text-left disabled:opacity-60', v.id === open.id ? 'bg-brand-tint' : 'hover:bg-ground')}
                >
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    v{v.version}
                    {v.id === active.id && <Badge tone="good">In use</Badge>}
                    {v.id === builtIn.id && <Badge>Built in</Badge>}
                  </span>
                  {v.note && <span className="mt-0.5 block break-words">{v.note}</span>}
                  <span className="mt-0.5 block text-xs text-ink-dim">
                    {v.source === 'code' ? 'From the code' : `Saved by ${v.by ?? 'an administrator'}`}
                    {v.at ? `, ${ago(v.at).toLowerCase()}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Prompt text" className="min-w-0 rounded-card border border-line bg-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{editing ? `New version, from v${open.version}` : `v${open.version}`}</h2>
            <div className="flex flex-wrap items-center gap-3">
              {other && (
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
                  Show changes from v{other.version}
                </label>
              )}
              {!editing && ready && (
                <button type="button" className="btn btn-plain" onClick={() => { setDraft(open.text); setMessage(null); }}>
                  <PencilLine size={15} aria-hidden /> Edit as a new version
                </button>
              )}
              {!editing && ready && open.id !== active.id && (
                <ActionButton
                  key={open.id}
                  tone="primary"
                  label={`Use v${open.version}`}
                  title={`Use v${open.version}?`}
                  confirm="Use this version"
                  action={activatePrompt}
                  input={{ key: promptKey, id: open.id === builtIn.id ? null : open.id }}
                  text={`${open.id === builtIn.id ? '' : 'Another administrator must approve this first. '}New AI requests then use it instead of v${active.version} within about a minute. Lessons already made don’t change, and you can switch back at any time.`}
                />
              )}
            </div>
          </div>

          {editing && (
            <div className="mb-5 grid gap-4">
              <label className="grid gap-1.5 font-semibold">
                Prompt
                <textarea className="field min-h-80 font-mono text-[13px] font-normal leading-relaxed" value={text} spellCheck={false} onChange={(e) => setDraft(e.target.value)} />
              </label>
              <label className="grid gap-1.5 font-semibold">
                What changed, and why
                <input className="field font-normal" value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} />
              </label>
              {problem && text !== open.text && <Problem>{problem}</Problem>}
              {message && <p role="alert" className={clsx('font-semibold', message.ok ? 'text-good' : 'text-bad')}>{message.text}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" disabled={!!busy || !!problem || text === open.text || note.trim().length < 3} onClick={() => save(true)}>
                  {busy === 'use' ? 'Saving…' : 'Save and ask to use it'}
                </button>
                <button type="button" className="btn btn-plain" disabled={!!busy || !!problem || text === open.text || note.trim().length < 3} onClick={() => save(false)}>
                  {busy === 'save' ? 'Saving…' : 'Save without using'}
                </button>
                <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => { setDraft(null); setMessage(null); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {parts && changed ? (
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-ground p-3 font-mono text-[13px] leading-relaxed" aria-label={`Changes from version ${other!.version}`}>
              {parts.map((p, i) =>
                p.kind === 'old' ? (
                  <del key={i} className="bg-bad-tint text-bad">{p.text}</del>
                ) : p.kind === 'new' ? (
                  <ins key={i} className="bg-good-tint font-semibold text-good no-underline">{p.text}</ins>
                ) : (
                  <span key={i}>{p.text}</span>
                ),
              )}
            </pre>
          ) : (
            !editing && <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-ground p-3 font-mono text-[13px] leading-relaxed">{text}</pre>
          )}
        </section>
      </div>

      <section className="rounded-card border border-line bg-surface p-5">
        <h2 className="mb-3 text-base font-semibold">What it is given</h2>
        {Object.keys(def.values).length || def.switches ? (
          <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[max-content_1fr]">
            {Object.entries(def.values).map(([name, about]) => (
              <div key={name} className="contents"><dt className="font-mono text-[13px]">{`{{${name}}}`}</dt><dd className="text-ink-dim">{about}</dd></div>
            ))}
            {Object.entries(def.switches ?? {}).map(([name, about]) => (
              <div key={name} className="contents"><dt className="font-mono text-[13px]">{`{{#${name}}}…{{/${name}}}`}</dt><dd className="text-ink-dim">Kept only when: {about}. With ^ instead of #, only when not.</dd></div>
            ))}
          </dl>
        ) : (
          <p className="text-ink-dim">Only the text itself. The request is sent beside it.</p>
        )}
        <p className="mt-4 text-ink-dim">Used in <code className="break-all font-mono text-[13px]">{def.file}</code></p>
      </section>
    </div>
  );
}
