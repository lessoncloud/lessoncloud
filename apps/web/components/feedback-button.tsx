'use client';

import { useRef, useState, useEffect } from 'react';
import { Check, Heart, Lightbulb, Loader2, MessageSquareText, ThumbsUp, TriangleAlert } from 'lucide-react';
import { ApiRequestError, apiFetch } from '../lib/api';

const moods = [
  { id: 'love', label: 'Love it', icon: Heart },
  { id: 'ok', label: 'It’s okay', icon: ThumbsUp },
  { id: 'problem', label: 'Problem', icon: TriangleAlert },
  { id: 'idea', label: 'Idea', icon: Lightbulb },
] as const;

/** Top-bar feedback: a small form that saves to the workspace's audit trail. */
export function FeedbackButton() {
  const menu = useRef<HTMLDetailsElement>(null);
  const [mood, setMood] = useState<(typeof moods)[number]['id']>('idea');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  // Other parts of the app (the Pioneer Circle) can open this menu: dispatch `lc:open-feedback`.
  useEffect(() => {
    const open = () => {
      if (menu.current) menu.current.open = true;
    };
    window.addEventListener('lc:open-feedback', open);
    return () => window.removeEventListener('lc:open-feedback', open);
  }, []);

  async function send() {
    if (message.trim().length < 3) return;
    setState('sending');
    setError('');
    try {
      await apiFetch('/feedback', {
        method: 'POST',
        body: { mood, message: message.trim(), page: location.pathname.slice(0, 300) },
      });
      setState('sent');
      setMessage('');
      setTimeout(() => {
        if (menu.current) menu.current.open = false;
        setState('idle');
      }, 1600);
    } catch (cause) {
      setState('idle');
      setError(cause instanceof ApiRequestError ? cause.message : 'Feedback could not be sent. Try again.');
    }
  }

  return (
    <details ref={menu} className="agent-feedback" data-menu>
      <summary className="agent-icon-btn" aria-label="Send feedback" title="Feedback">
        <MessageSquareText size={17} />
      </summary>
      <form
        className="agent-feedback-pop"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {state === 'sent' ? (
          <p className="agent-feedback-done">
            <Check size={16} /> Thanks! Your feedback reached the team.
          </p>
        ) : (
          <>
            <strong>How is LessonCloud working for you?</strong>
            <div className="agent-feedback-moods" role="radiogroup" aria-label="How it feels">
              {moods.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={mood === item.id}
                  onClick={() => setMood(item.id)}
                >
                  <item.icon size={15} /> {item.label}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              maxLength={2000}
              value={message}
              aria-label="Your feedback"
              placeholder="Tell us what worked, what broke, or what you’d like next…"
              onChange={(event) => setMessage(event.target.value)}
            />
            {error && <p className="agent-feedback-error">{error}</p>}
            <button
              type="submit"
              className="agent-chip-btn agent-chip-primary"
              disabled={state === 'sending' || message.trim().length < 3}
            >
              {state === 'sending' ? <Loader2 size={14} className="studio-ai-spin" /> : null} Send feedback
            </button>
          </>
        )}
      </form>
    </details>
  );
}
