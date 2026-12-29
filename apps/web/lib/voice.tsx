'use client';
/**
 * The site's one voice. `useVoice()` reads text aloud with the AI voice, piece by piece so it starts
 * within seconds, and falls back to the device's own voice when the AI voice can't be used: signed
 * out, busy, out of credits, or a language it doesn't speak. Only one thing is read at a time.
 */
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { apiFetch, ApiRequestError } from './api';
import { useSession } from './session';
import { baseLanguage, voiceFor, voicePieces, VOICES, type VoiceChoice } from './voice-text';

/** The voice a teacher set for the lesson on screen. Used unless the listener chose their own. */
export const LessonVoice = createContext<string | undefined>(undefined);

export type VoiceState = 'idle' | 'preparing' | 'speaking' | 'paused';
type Listener = (state: VoiceState, problem?: string) => void;
type Reading = { owner: string; listener: Listener; stopped: boolean; paused: boolean; device: boolean; wake?: () => void };

let current: Reading | null = null;
let player: HTMLAudioElement | null = null;
/** After a failure the device voice is used for a while, so people don't wait for each piece to fail. */
let avoidAiUntil = 0;
const clips = new Map<string, Promise<string>>();
const MOST_CLIPS = 60;
/** A moment of silence, played inside the click so the browser lets the voice start seconds later. */
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

/** The signed-in person's voices, asked for once, the first time something is read. */
let choice: { user: string; voices: Promise<VoiceChoice> } | null = null;
function chosenVoices(user: string) {
  if (choice?.user !== user) {
    const voices = apiFetch<{ voices: VoiceChoice }>('/voice/settings').then(
      (r) => r.voices ?? {},
      () => {
        choice = null; // Read with the default this time and ask again next time.
        return {};
      },
    );
    choice = { user, voices };
  }
  return choice.voices;
}
/** Settings saved new voices: use them from now on. */
export function setChosenVoices(user: string, voices: VoiceChoice) {
  choice = { user, voices: Promise.resolve(voices) };
}

function clip(text: string, language: string, voice: string) {
  const key = `${voice}\n${language}\n${text}`;
  const known = clips.get(key);
  if (known) return known;
  const made = apiFetch<{ mime: string; audio: string }>('/voice', { method: 'POST', body: { text, language, voice } }).then(
    ({ mime, audio }) => {
      const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    },
  );
  clips.set(key, made);
  made.catch(() => clips.delete(key));
  if (clips.size > MOST_CLIPS) {
    const [oldest, url] = clips.entries().next().value!;
    clips.delete(oldest);
    void url.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
  }
  return made;
}

export function stopVoice(owner?: string) {
  const reading = current;
  if (!reading || (owner && reading.owner !== owner)) return;
  current = null;
  reading.stopped = true;
  player?.pause();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  reading.wake?.();
  reading.listener('idle');
}

/** Waits while the reading is paused. */
const whilePaused = async (reading: Reading) => {
  while (reading.paused && !reading.stopped)
    await new Promise<void>((resume) => {
      reading.wake = resume;
    });
};

function playClip(reading: Reading, url: string) {
  return new Promise<void>((done, fail) => {
    const audio = player!;
    const finish = () => {
      audio.onended = audio.onerror = null;
      done();
    };
    reading.wake = () => reading.stopped && finish();
    audio.onended = finish;
    audio.onerror = () => {
      audio.onended = audio.onerror = null;
      fail(new Error('The recording could not be played.'));
    };
    audio.src = url;
    audio.play().catch((error: Error) => (reading.stopped || reading.paused ? undefined : fail(error)));
  });
}

function playDevice(reading: Reading, text: string, language: string) {
  return new Promise<void>((done, fail) => {
    if (!('speechSynthesis' in window)) return fail(new Error('This browser can’t read aloud.'));
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    const voice = synth.getVoices().find((v) => baseLanguage(v.lang) === baseLanguage(language));
    if (voice) utterance.voice = voice;
    utterance.onend = () => done();
    utterance.onerror = (event) =>
      ['canceled', 'interrupted'].includes(event.error) ? done() : fail(new Error('Read aloud could not start.'));
    reading.wake = () => reading.stopped && done();
    synth.speak(utterance);
  });
}

/** `only`: a voice being tried. It plays or fails, because another voice would mislead. */
async function read(reading: Reading, text: string, language: string, user: string | undefined, only?: string, lessonVoice?: string) {
  const pieces = voicePieces(text);
  const useAi = () => !!user && !!VOICES[baseLanguage(language)] && (!!only || Date.now() > avoidAiUntil);
  try {
    const voice =
      only ?? (useAi() ? voiceFor(language, (await chosenVoices(user!))[baseLanguage(language)] ?? lessonVoice) : undefined) ?? '';
    if (reading.stopped) return;
    for (const [i, piece] of pieces.entries()) {
      let url: string | null = null;
      if (!reading.device && useAi()) {
        const wanted = clip(piece, language, voice);
        // The next one is made while this one plays.
        if (pieces[i + 1]) clip(pieces[i + 1]!, language, voice).catch(() => undefined);
        const slow = setTimeout(() => !reading.stopped && !reading.paused && reading.listener('preparing'), i ? 250 : 0);
        try {
          url = await Promise.race([
            wanted,
            new Promise<never>((_, late) => setTimeout(() => late(new Error('late')), 20_000)),
          ]);
        } catch (error) {
          if (only) throw new Error('This voice is busy right now. Try again in a minute.');
          // Credits come back next month and the queue clears; try the AI voice again later.
          const status = error instanceof ApiRequestError ? error.status : 0;
          avoidAiUntil = Date.now() + (status === 429 ? 30_000 : 120_000);
          reading.device = true;
        } finally {
          clearTimeout(slow);
        }
      } else reading.device = true;
      if (reading.stopped) return;
      await whilePaused(reading);
      if (reading.stopped) return;
      reading.listener('speaking');
      if (url)
        await playClip(reading, url).catch(() => {
          reading.device = true;
          return reading.stopped ? undefined : playDevice(reading, piece, language);
        });
      else await playDevice(reading, piece, language);
      if (reading.stopped) return;
    }
    if (current === reading) current = null;
    reading.listener('idle');
  } catch (error) {
    if (reading.stopped) return;
    if (current === reading) current = null;
    reading.listener('idle', (error as Error).message);
  }
}

export function useVoice() {
  const owner = useId();
  const { session } = useSession();
  const [state, setState] = useState<VoiceState>('idle');
  const [problem, setProblem] = useState('');
  const mounted = useRef(true);
  const user = session?.user.id;
  const lessonVoice = useContext(LessonVoice);

  const stop = useCallback(() => stopVoice(owner), [owner]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopVoice(owner);
    };
  }, [owner]);

  const speak = useCallback(
    (text: string, language = 'en', only?: string) => {
      stopVoice();
      setProblem('');
      player ??= new Audio();
      player.src = SILENCE;
      void player.play().catch(() => undefined);
      const reading: Reading = {
        owner,
        stopped: false,
        paused: false,
        device: false,
        listener: (next, why) => {
          if (!mounted.current) return;
          setState(next);
          if (why) setProblem(why);
        },
      };
      current = reading;
      setState('preparing');
      void read(reading, text, language, user, only, lessonVoice);
    },
    [owner, user, lessonVoice],
  );
  const pause = useCallback(() => {
    if (current?.owner !== owner || current.paused) return;
    current.paused = true;
    player?.pause();
    if (current.device) window.speechSynthesis.pause();
    setState('paused');
  }, [owner]);
  const resume = useCallback(() => {
    if (current?.owner !== owner || !current.paused) return;
    current.paused = false;
    if (current.device) window.speechSynthesis.resume();
    else if (player && !player.ended && player.src !== SILENCE) void player.play().catch(() => undefined);
    current.wake?.();
    setState('speaking');
  }, [owner]);

  return { state, active: state !== 'idle', problem, speak, stop, pause, resume };
}
