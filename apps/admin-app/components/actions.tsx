'use client';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, Fingerprint, X } from 'lucide-react';
import { beginPasskeyConfirm, confirmIdentity, confirmMethods, finishPasskeyConfirm } from '@/server/auth-actions';
import type { Result } from '@/server/run';
import { passkeysSupported, withPasskey } from './passkeys';

type Work<T> = () => Promise<Result<T>>;
interface Runner {
  /** Runs an action; asks for a passkey or authenticator code first when the server wants one. */
  perform<T>(work: Work<T>): Promise<Result<T>>;
}
const Context = createContext<Runner | null>(null);

export function useActions(): Runner {
  const runner = useContext(Context);
  if (!runner) throw new Error('useActions needs ActionProvider');
  return runner;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-card bg-surface p-0 text-ink shadow-float"
    >
      {open && (
        <div className="p-6">
          <div className="mb-3 flex items-start justify-between gap-4">
            <h2 id={heading} className="text-lg font-bold">{title}</h2>
            <button type="button" className="btn-quiet -mr-2 -mt-1 rounded-control p-2" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function CodeInput({ label, allowRecovery }: { label: string; allowRecovery?: boolean }) {
  return (
    <label className="grid gap-1.5 font-semibold">
      {label}
      <input
        name="code"
        className="field font-mono text-base tracking-widest"
        autoComplete="one-time-code"
        inputMode={allowRecovery ? 'text' : 'numeric'}
        maxLength={allowRecovery ? 24 : 7}
        spellCheck={false}
        required
        autoFocus
      />
    </label>
  );
}

export function ActionProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [methods, setMethods] = useState({ passkey: false, authenticator: true });
  const answer = useRef<((confirmed: boolean) => void) | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!asking) return;
    let open = true;
    confirmMethods().then(
      (result) => {
        if (open && result.ok && result.data)
          setMethods({ ...result.data, passkey: result.data.passkey && passkeysSupported() });
      },
      () => undefined, // The code form is already there.
    );
    return () => {
      open = false;
    };
  }, [asking]);

  const finish = (confirmed: boolean) => {
    answer.current?.(confirmed);
    answer.current = null;
    setAsking(false);
    setError('');
  };

  const perform = useCallback(async function perform<T>(work: Work<T>): Promise<Result<T>> {
    try {
      let result = await work();
      if (!result.ok && result.code === 'STEP_UP') {
        const confirmed = await new Promise<boolean>((resolve) => {
          answer.current = resolve;
          setAsking(true);
        });
        if (!confirmed) return { ok: false, error: 'Not confirmed, so nothing was changed.' };
        result = await work();
      }
      if (!result.ok && result.code === 'SIGNED_OUT') window.location.assign('/sign-in?reason=ended');
      if (result.ok && result.message) setToast({ id: Date.now(), text: result.message });
      return result;
    } catch {
      return { ok: false, error: 'The portal didn’t answer. Check your connection, then check whether the change was made before trying again.' };
    }
  }, []);

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '').replace(/\s/g, '');
    return confirm(() => confirmIdentity({ code }));
  }

  async function confirm(work: () => Promise<Result<unknown>>) {
    setBusy(true);
    setError('');
    const result = await work().catch(() => ({ ok: false as const, error: 'The portal didn’t answer. Try again.' }));
    setBusy(false);
    if (result.ok) finish(true);
    else setError(result.error);
  }

  return (
    <Context.Provider value={{ perform }}>
      {children}
      <Modal open={asking} onClose={() => finish(false)} title="Confirm it’s you">
        <div className="grid gap-4">
          <p className="text-ink-dim">This change is sensitive. {methods.authenticator ? `${methods.passkey ? 'Use your passkey or enter' : 'Enter'} a new code from your authenticator app` : 'Use your passkey'}; you won’t be asked again for 10 minutes.</p>
          {methods.passkey && (
            <button type="button" className={`btn ${methods.authenticator ? 'btn-plain' : 'btn-primary'}`} disabled={busy} onClick={() => confirm(() => withPasskey(beginPasskeyConfirm, finishPasskeyConfirm))}>
              <Fingerprint size={16} aria-hidden /> Use a passkey
            </button>
          )}
          {error && <p role="alert" className="font-semibold text-bad">{error}</p>}
          {methods.authenticator && (
            <form onSubmit={verify} className="grid gap-4">
              <CodeInput label="6-digit code" />
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Checking…' : 'Confirm'}</button>
            </form>
          )}
        </div>
      </Modal>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center">
        {toast && (
          <p key={toast.id} className="flex items-center gap-2 rounded-control bg-night px-4 py-3 font-semibold text-white shadow-float">
            <CheckCircle2 size={18} aria-hidden /> {toast.text}
          </p>
        )}
      </div>
    </Context.Provider>
  );
}

export interface Field {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'date' | 'datetime' | 'textarea' | 'select';
  optional?: boolean;
  max?: number;
  options?: { value: string; label: string }[];
  value?: string;
  hint?: string;
  minLength?: number;
  maxLength?: number;
}

/** A button that opens a dialog saying what will happen, collects what is needed, then acts. */
export function ActionButton({
  label, title, text, confirm, action, input, fields = [], tone = 'plain', linkResult, disabled, name, small,
}: {
  label: ReactNode;
  title: string;
  text: ReactNode;
  confirm: string;
  action: (input: Record<string, unknown>) => Promise<Result<unknown>>;
  input?: Record<string, unknown>;
  fields?: Field[];
  tone?: 'plain' | 'primary' | 'danger';
  /** Shows the one-time link the action returns. */
  linkResult?: string;
  disabled?: boolean;
  /** Read out instead of the label, where several buttons share one. */
  name?: string;
  small?: boolean;
}) {
  const { perform } = useActions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const close = () => {
    if (busy) return;
    setOpen(false);
    setError('');
    setLink('');
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    const result = await perform(() => action({ ...input, ...form }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    const created = (result.data as { link?: string } | undefined)?.link;
    if (linkResult && created) setLink(created);
    else setOpen(false);
  }
  return (
    <>
      <button type="button" aria-label={name} className={`btn btn-${tone === 'danger' ? 'plain text-bad' : tone}${small ? ' !min-h-8 !px-2.5 !text-xs' : ''}`} onClick={() => setOpen(true)} disabled={disabled}>
        {label}
      </button>
      <Modal open={open} onClose={close} title={link ? 'Copy the invitation link' : title}>
        {link ? (
          <div className="grid gap-4">
            <p className="text-ink-dim">{linkResult}</p>
            <CopyText text={link} label="Copy link" />
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <div className="text-ink-dim">{text}</div>
            {fields.map((field) => <FormField key={field.name} field={field} />)}
            {error && <p role="alert" className="font-semibold text-bad">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-plain" onClick={close} disabled={busy}>Cancel</button>
              <button className={`btn btn-${tone === 'danger' ? 'danger' : 'primary'}`} disabled={busy}>{busy ? 'Working…' : confirm}</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

export const REASON: Field = {
  name: 'reason', label: 'Reason', type: 'textarea', minLength: 5, maxLength: 500, hint: 'Kept in the audit log.',
};

export function FormField({ field }: { field: Field }) {
  const hint = useId();
  const [when, setWhen] = useState('');
  const props = {
    name: field.name, className: 'field font-normal', required: !field.optional, defaultValue: field.value,
    'aria-describedby': field.hint ? hint : undefined,
  };
  return (
    <label className="grid gap-1.5 font-semibold">
      {field.label}
      {field.type === 'select' ? (
        <select {...props}>{field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      ) : field.type === 'textarea' ? (
        <textarea {...props} rows={3} minLength={field.minLength} maxLength={field.maxLength} />
      ) : field.type === 'datetime' ? (
        <>
          {/* Picked in the administrator's own time zone; the server is sent the exact moment. */}
          <input {...props} name={undefined} type="datetime-local" defaultValue={undefined} value={when} onChange={(event) => setWhen(event.target.value)} />
          <input type="hidden" name={field.name} value={when && new Date(when).toISOString()} />
        </>
      ) : (
        <input {...props} type={field.type ?? 'text'} {...(field.type === 'number' ? { min: 1, max: field.max, step: 1, inputMode: 'numeric' as const } : {})} minLength={field.minLength} maxLength={field.maxLength} autoComplete="off" />
      )}
      {field.hint && <span id={hint} className="text-xs font-normal text-ink-dim">{field.hint}</span>}
    </label>
  );
}

export function CopyText({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState('');
  return (
    <div className="grid gap-2">
      <code className="max-h-48 select-all overflow-auto whitespace-pre-wrap break-all rounded-control bg-ground p-3 text-xs">{text}</code>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => navigator.clipboard.writeText(text).then(() => setState('Copied'), () => setState('Select the text and copy it'))}
      >
        {state || label}
      </button>
    </div>
  );
}

export function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="grid gap-3">
      <p className="text-ink-dim">Each code signs you in once if you lose your passkey or authenticator. They are shown only now, so keep them somewhere private, such as a password manager.</p>
      <CopyText text={codes.join('\n')} label="Copy codes" />
    </div>
  );
}
