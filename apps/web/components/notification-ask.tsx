'use client';
import { useEffect, useState } from 'react';
import { BellRing, Check, X } from 'lucide-react';
import { askLater, shouldAsk, turnOff, turnOn } from '../lib/browser-notify';
import { useSession } from '../lib/session';
import { action, primaryAction } from './learning-ui';
import { InlineProblem } from './ui/problem';

/** On Home after signing in: what browser notifications do, until the person switches them on or says no. */
export function NotificationAsk() {
  const { session } = useSession();
  const userId = session?.user.id;
  const teaches = !!session?.user.permissions.includes('learning:manage');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!userId || open) return;
    // The welcome video and other windows come first.
    const timer = setInterval(() => {
      if (!shouldAsk(userId)) return clearInterval(timer);
      if (!document.querySelector('dialog[open], [role="dialog"]')) setOpen(true);
    }, 2000);
    return () => clearInterval(timer);
  }, [userId, open]);

  if (!open || !userId) return null;
  async function accept() {
    if (!userId) return;
    setBusy(true);
    setProblem('');
    try {
      const state = await turnOn(userId);
      if (state === 'on') setOpen(false);
      else if (state === 'blocked')
        setProblem('Your browser is blocking them. You can allow LessonCloud in its site settings at any time.');
      else setProblem('Choose Allow when your browser asks.');
    } catch {
      setProblem('This browser couldn’t switch them on. You can try again in Settings.');
    } finally {
      setBusy(false);
    }
  }
  const benefits = teaches
    ? ['Your lesson or simulation is ready', 'Leo has answered', 'You have a new update or reply']
    : ['Leo has answered', 'You have a new update or reply'];
  return (
    <section className="notify-ask" aria-labelledby="notify-ask-title">
      <header>
        <BellRing size={20} aria-hidden />
        <h2 id="notify-ask-title">Turn on browser notifications?</h2>
        <button
          type="button"
          className="notify-ask-close"
          aria-label="Close and ask me next time I sign in"
          title="Ask me next time"
          onClick={() => {
            askLater(userId);
            setOpen(false);
          }}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      <p>Work in another tab. We’ll tell you when:</p>
      <ul>
        {benefits.map((text) => (
          <li key={text}>
            <Check size={16} aria-hidden />
            {text}
          </li>
        ))}
      </ul>
      <p>Works while LessonCloud is open in a tab.</p>
      {problem && <InlineProblem>{problem}</InlineProblem>}
      <footer>
        <button type="button" className={primaryAction} disabled={busy} onClick={() => void accept()}>
          {busy ? 'Turning on…' : 'Turn on'}
        </button>
        <button
          type="button"
          className={action}
          disabled={busy}
          onClick={() => {
            turnOff(userId);
            setOpen(false);
          }}
        >
          No thanks
        </button>
      </footer>
    </section>
  );
}
