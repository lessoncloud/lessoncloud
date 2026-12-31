'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BrandLogo } from '../../components/brand-logo';
import { action, control, Notice, primaryAction } from '../../components/learning-ui';
import { Splash } from '../../components/skeletons';
import { apiFetch } from '../../lib/api';

type Status = 'waiting' | 'given' | 'refused' | 'withdrawn';
interface Request {
  studentName: string;
  studentEmail: string;
  status: Status;
  guardianName: string | null;
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <main id="main" className="agent-workspace agent-onboarding">
    <div className="agent-onboarding-card">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-ink-dim hover:text-ink">
        <BrandLogo variant="light" size={26} /> LessonCloud
      </Link>
      <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      {children}
    </div>
  </main>
);

/** Where a parent or guardian agrees, refuses, or withdraws. Opened from the emailed link; needs no account. */
export function GuardianDecision() {
  const [token, setToken] = useState('');
  const [request, setRequest] = useState<Request | null>(null);
  const [failed, setFailed] = useState<{ gone: boolean; text: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    const value = window.location.hash.slice(1);
    setToken(value);
    apiFetch<Request>('/guardian-consent/view', { method: 'POST', body: { token: value }, skipRefresh: true })
      .then(setRequest)
      .catch((e: { status?: number; message: string }) => setFailed({ gone: e.status === 404 || e.status === 400, text: e.message }));
  }, []);

  async function answer(body: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      const { status } = await apiFetch<{ status: Status }>('/guardian-consent/decide', { method: 'POST', body: { token, ...body }, skipRefresh: true });
      setRequest((old) => old && { ...old, status });
      setAnswered(true);
      setSure(false);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function agree(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void answer({ answer: 'given', name: form.get('name'), relationship: form.get('relationship'), confirmed: true });
  }

  const support = <a className="underline" href="mailto:support@lessoncloud.app">support@lessoncloud.app</a>;
  if (failed)
    return failed.gone ? (
      <Card title="This link doesn’t work any more">
        <p className="text-ink-dim">It may have expired, or been replaced by a newer email. Ask the student to send a new one from their account, or write to {support}.</p>
      </Card>
    ) : (
      <Card title="This page can’t be shown right now">
        <p className="text-ink-dim">{failed.text}</p>
        <button type="button" className={primaryAction} onClick={() => window.location.reload()}>Try again</button>
      </Card>
    );
  if (!request)
    return (
      <main id="main">
        <Splash label="Opening the request…" />
      </main>
    );

  const name = request.studentName;
  const problem = error && <Notice error>{error}</Notice>;

  if (request.status === 'given')
    return (
      <Card title={answered ? 'Thank you, your permission is recorded' : `You allowed ${name} to use LessonCloud`}>
        <p className="text-ink-dim">
          {answered ? `${name} can use LessonCloud now. We emailed you this link, so you can come back.` : 'You can withdraw your permission at any time.'} To see, correct or delete
          their data, write to {support}.
        </p>
        {sure ? (
          <div className="grid gap-3 rounded-control border border-hairline p-4">
            <p>
              <b>Withdraw your permission?</b> {name}’s account closes straight away. To have its data deleted as well, write to {support}.
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={primaryAction} disabled={busy} onClick={() => void answer({ answer: 'withdrawn' })}>
                {busy ? 'Withdrawing…' : 'Withdraw permission'}
              </button>
              <button type="button" className={action} disabled={busy} onClick={() => setSure(false)}>Keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" className={`${action} justify-self-start`} onClick={() => setSure(true)}>Withdraw permission</button>
        )}
        {problem}
      </Card>
    );

  if (answered)
    return (
      <Card title={request.status === 'refused' ? 'Your answer is recorded' : 'Your permission is withdrawn'}>
        <p className="text-ink-dim">
          {name}’s account is closed. To have its data deleted, write to {support}. If you change your mind, open the link in our email again.
        </p>
      </Card>
    );

  return (
    <Card title={`Can ${name} use LessonCloud?`}>
      <p className="text-ink-dim">
        {request.status === 'waiting' ? (
          <>
            <b className="[overflow-wrap:anywhere]">{request.studentEmail}</b> signed up and named you as their parent or guardian. They are under 18, so their account stays closed until you agree.
          </>
        ) : (
          `You ${request.status === 'refused' ? 'said no' : 'withdrew your permission'} earlier, so this account is closed. You can still agree below.`
        )}
      </p>
      <section className="grid gap-2 text-sm leading-relaxed">
        <h2 className="text-base font-semibold !text-ink">What you’d be agreeing to</h2>
        <ul className="grid list-disc gap-1.5 pl-5">
          <li>They can study lessons, explore 3D models and simulations, and ask an AI assistant questions about them.</li>
          <li>We keep their name, email, age group, level and subjects, and what they do on LessonCloud: lessons, answers, files and questions to the AI.</li>
          <li>We use this to run their account. We don’t sell it, show adverts, or track them on other sites.</li>
          <li>You can withdraw your permission, or ask us to delete their data, at any time.</li>
        </ul>
        <p>
          More in our <Link className="underline" href="/privacy#children" target="_blank">Privacy Policy</Link> and <Link className="underline" href="/terms#who" target="_blank">Terms</Link>.
        </p>
      </section>
      <form className="grid gap-4" onSubmit={agree}>
        <label className="grid gap-2">
          Your full name
          <input className={control} name="name" autoComplete="name" required minLength={2} maxLength={120} disabled={busy} />
        </label>
        <label className="grid gap-2">
          You are their
          <select className={control} name="relationship" required defaultValue="" disabled={busy}>
            <option value="" disabled>Choose one</option>
            <option value="mother">Mother</option>
            <option value="father">Father</option>
            <option value="guardian">Legal guardian</option>
          </select>
        </label>
        <label className="flex items-start gap-3 text-sm leading-relaxed">
          <input type="checkbox" required className="mt-1 size-4 shrink-0 accent-brand" disabled={busy} />
          <span>I am 18 or older and this student’s parent or legal guardian. I agree to them using LessonCloud, and to LessonCloud using their data as described above.</span>
        </label>
        {problem}
        <div className="flex flex-wrap gap-3">
          <button className={primaryAction} disabled={busy}>{busy ? 'Saving…' : 'Yes, I agree'}</button>
          {request.status === 'waiting' && (
            <button type="button" className={action} disabled={busy} onClick={() => void answer({ answer: 'refused' })}>No, keep it closed</button>
          )}
        </div>
      </form>
    </Card>
  );
}
