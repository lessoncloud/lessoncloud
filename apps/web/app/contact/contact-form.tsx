'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { TurnstileWidget, turnstileEnabled } from '../../components/turnstile';
import { apiFetch, ApiRequestError } from '../../lib/api';
import { contactTopics } from '../../lib/contact';
import { InlineProblem } from '../../components/ui/problem';

export function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [reset, setReset] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (turnstileEnabled && !token)) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await apiFetch('/contact', {
        method: 'POST', skipRefresh: true,
        body: {
          name: data.get('name'), email: data.get('email'), topic: data.get('topic'),
          message: data.get('message'), turnstileToken: token ?? undefined,
        },
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiRequestError && err.status === 429
        ? 'Too many attempts. Please wait a minute before trying again.'
        : err instanceof ApiRequestError && err.status === 400
          ? 'Check your name and email, and include at least 10 characters in your message.'
          : 'We couldn’t confirm delivery. Please try again or email support@lessoncloud.app.');
    } finally {
      setBusy(false);
      setToken(null);
      setReset((value) => value + 1);
    }
  }

  if (sent) return (
    <section className="contact-panel" role="status">
      <CheckCircle2 size={36} className="text-brand" aria-hidden />
      <h2>Message received</h2>
      <p>Thanks for getting in touch. Our team will use the email address you provided to reply.</p>
      <button type="button" onClick={() => setSent(false)}>Send another message</button>
    </section>
  );
  return (
    <form className="contact-panel" onSubmit={submit}>
      <div className="contact-pair">
        <label>Your name<input name="name" autoComplete="name" required maxLength={100} pattern=".*\S.*" /></label>
        <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      </div>
      <label>Topic<select name="topic">{contactTopics.map((topic) => <option key={topic}>{topic}</option>)}</select></label>
      <label>Message<textarea name="message" rows={5} required minLength={10} maxLength={3000} placeholder="Tell us a little more about your question." /></label>
      <p>Leave out passwords and student details. See our <Link href="/privacy">Privacy Policy</Link>.</p>
      {turnstileEnabled && <TurnstileWidget action="contact" onToken={setToken} resetKey={reset} />}
      {error && <InlineProblem>{error}</InlineProblem>}
      <button type="submit" disabled={busy || (turnstileEnabled && !token)}>
        {busy ? 'Sending…' : 'Send message'} <ArrowRight size={18} aria-hidden />
      </button>
    </form>
  );
}
