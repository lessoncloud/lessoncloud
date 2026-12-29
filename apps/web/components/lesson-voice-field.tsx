'use client';
import { useState } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { useVoice } from '../lib/voice';
import { baseLanguage, VOICE_SAMPLES, voiceFor, VOICES } from '../lib/voice-text';
import { action, control } from './learning-ui';

/** The voice a teacher sets for one lesson. Left on its first choice, nothing is saved with the lesson. */
export function LessonVoiceField({
  language: given,
  value,
  onChange,
}: {
  language?: string;
  value?: string;
  onChange: (voice: string | undefined) => void;
}) {
  const sample = useVoice();
  const [tried, setTried] = useState('');
  const language = baseLanguage(given);
  const voices = VOICES[language];
  if (!voices)
    return <p className="text-sm text-ink-dim">Lessons in this language are read by each student’s own device, so there is no voice to choose.</p>;
  // A voice kept from before the lesson changed language doesn't speak this one.
  const chosen = value && voiceFor(language, value) === value ? value : '';
  const heard = chosen || voices[0];
  const playing = sample.active && tried === heard;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-2">
          Voice for this lesson
          <select
            className={control}
            value={chosen}
            onChange={(e) => {
              sample.stop();
              onChange(e.target.value || undefined);
            }}
          >
            <option value="">Standard voice ({voices[0]})</option>
            {voices.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={action}
          onClick={() => {
            if (playing) return sample.stop();
            setTried(heard);
            sample.speak(VOICE_SAMPLES[language]!, language, heard);
          }}
        >
          {playing && sample.state === 'preparing' ? (
            <Loader2 size={16} className="studio-ai-spin" aria-hidden />
          ) : playing ? (
            <Square size={13} fill="currentColor" aria-hidden />
          ) : (
            <Volume2 size={16} aria-hidden />
          )}
          {playing ? 'Stop' : `Hear ${heard}`}
        </button>
      </div>
      <p className="text-sm text-ink-dim">
        {sample.problem ||
          'Everyone hears this voice, except people who chose their own in Settings. For a published lesson, publish the update so students get it.'}
      </p>
    </div>
  );
}
