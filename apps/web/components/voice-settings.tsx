'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Square, Volume2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { setChosenVoices, useVoice } from '../lib/voice';
import { VOICE_SAMPLES, VOICES, type VoiceChoice } from '../lib/voice-text';
import { ErrorNote } from './ui/feedback';
import { RowsSkeleton } from './skeletons';
import { useToast } from './toast';

const languageName = new Intl.DisplayNames(['en'], { type: 'language' });
const LANGUAGES = Object.keys(VOICES).map((code) => [code, languageName.of(code) ?? code] as const);

/** The voice that reads lessons aloud, one for each language. A choice is saved at once. */
export function VoiceSettingsPanel() {
  const { session } = useSession();
  const user = session?.user.id ?? '';
  const toast = useToast();
  const client = useQueryClient();
  const queryKey = ['voice-settings', user];
  const saved = useQuery({
    queryKey,
    enabled: !!user,
    queryFn: () => apiFetch<{ voices: VoiceChoice }>('/voice/settings'),
  });
  const [language, setLanguage] = useState('en');
  const [saving, setSaving] = useState('');
  const [tried, setTried] = useState('');
  const sample = useVoice();
  if (saved.isPending) return <RowsSkeleton label="Loading voices…" count={4} compact />;
  if (saved.isError)
    return (
      <p role="alert">
        Couldn’t load your voices.{' '}
        <button type="button" className="underline" onClick={() => void saved.refetch()}>
          Retry
        </button>
      </p>
    );
  const voices = saved.data.voices;
  // Nothing chosen: each lesson's own voice, or the first in the list.
  const current = voices[language] ?? '';
  const name = languageName.of(language) ?? language;

  /** An empty voice goes back to following each lesson. */
  async function choose(voice: string) {
    if (voice === current || saving) return;
    setSaving(voice || 'auto');
    const { [language]: _old, ...others } = voices;
    try {
      const next = await apiFetch<{ voices: VoiceChoice }>('/voice/settings', {
        method: 'PUT',
        body: { voices: voice ? { ...voices, [language]: voice } : others },
      });
      client.setQueryData(queryKey, next);
      setChosenVoices(user, next.voices);
      toast.success(voice ? `${voice} now reads your ${name} lessons` : `Your ${name} lessons use each lesson’s own voice`);
    } catch (e) {
      toast.failure('Your voice was not saved', (e as Error).message);
    } finally {
      setSaving('');
    }
  }

  return (
    <div className="voice-settings">
      <p>
        Choose the voice you hear when you press Listen or Read aloud. Each language has its own, and
        your choice follows your account to every device. Automatic uses the voice the teacher set for the
        lesson, or the standard one.
      </p>
      <label>
        Lesson language
        <select
          value={language}
          onChange={(e) => {
            sample.stop();
            setTried('');
            setLanguage(e.target.value);
          }}
        >
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label} · {voices[code] ?? 'Automatic'}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>{name} voices</legend>
        <div data-chosen={!current || undefined}>
          <label>
            <input
              type="radio"
              name="lesson-voice"
              checked={!current}
              disabled={!!saving}
              onChange={() => void choose('')}
            />
            <span aria-hidden>{!current && <Check size={13} strokeWidth={3} />}</span>
            Automatic
            <small>The teacher’s choice</small>
          </label>
        </div>
        {VOICES[language]!.map((voice, i) => {
          const mine = tried === voice && sample.active;
          return (
            <div key={voice} data-chosen={voice === current || undefined}>
              <label>
                <input
                  type="radio"
                  name="lesson-voice"
                  checked={voice === current}
                  disabled={!!saving}
                  onChange={() => void choose(voice)}
                />
                <span aria-hidden>{voice === current && <Check size={13} strokeWidth={3} />}</span>
                {voice}
                {i === 0 && <small>Standard</small>}
              </label>
              <button
                type="button"
                aria-label={mine ? `Stop ${voice}` : `Hear ${voice}`}
                title={mine ? 'Stop' : 'Hear this voice'}
                onClick={() => {
                  if (mine) return sample.stop();
                  setTried(voice);
                  sample.speak(VOICE_SAMPLES[language]!, language, voice);
                }}
              >
                {mine && sample.state === 'preparing' ? (
                  <Loader2 size={16} className="studio-ai-spin" aria-hidden />
                ) : mine ? (
                  <Square size={13} fill="currentColor" aria-hidden />
                ) : (
                  <Volume2 size={16} aria-hidden />
                )}
              </button>
            </div>
          );
        })}
      </fieldset>
      {sample.problem && <ErrorNote message={sample.problem} />}
      <small>
        Trying a voice is free and takes a few seconds the first time. Malay and Indonesian lessons use
        your device’s own voice.
      </small>
    </div>
  );
}
