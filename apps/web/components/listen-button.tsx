'use client';
import { useEffect } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { useVoice } from '../lib/voice';
import { guessLanguage } from '../lib/voice-text';

/** Set on the button itself: slides, lessons and panels all stretch or enlarge the buttons inside them. */
const SMALL = {
  alignSelf: 'flex-start',
  justifySelf: 'start',
  width: 'fit-content',
  minHeight: 28,
  fontSize: 13,
  borderRadius: 999,
} as const;

/** Reads a piece of text aloud; press again to stop. `label` adds the word beside the icon. */
export function ListenButton({
  text,
  language: given,
  label = false,
  centered = false,
  className,
}: {
  text: string;
  /** Left out, it is read from the script of the text. */
  language?: string;
  label?: boolean;
  /** For text that is centred: the button sits under its middle. */
  centered?: boolean;
  className?: string;
}) {
  const voice = useVoice();
  const language = given || guessLanguage(text);
  // Different words are now on screen, so the old ones stop.
  useEffect(() => voice.stop, [text, language, voice.stop]);
  if (!text.trim()) return null;
  const name = voice.state === 'preparing' ? 'Getting the voice ready. Press to stop' : voice.active ? 'Stop reading' : 'Read aloud';
  return (
    <button
      type="button"
      className={`listen-button${className ? ` ${className}` : ''}`}
      data-label={label || undefined}
      style={centered ? { ...SMALL, alignSelf: 'center', justifySelf: 'center' } : SMALL}
      aria-pressed={voice.active}
      aria-label={name}
      title={voice.problem || name}
      onClick={() => (voice.active ? voice.stop() : voice.speak(text, language))}
    >
      {voice.state === 'preparing' ? (
        <Loader2 size={16} className="studio-ai-spin" aria-hidden />
      ) : voice.active ? (
        <Square size={14} fill="currentColor" aria-hidden />
      ) : (
        <Volume2 size={16} aria-hidden />
      )}
      {label && <span aria-hidden>{voice.state === 'preparing' ? 'Getting ready…' : voice.active ? 'Stop' : 'Listen'}</span>}
    </button>
  );
}
