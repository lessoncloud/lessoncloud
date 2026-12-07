'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { action } from './learning-ui';

type Turn = {
  status: string;
  transcript: string | null;
  answer: string | null;
  audio: string | null;
  audioMime?: string | null;
  replyLanguage?: 'English' | 'Hindi';
  message?: string | null;
};

export function LessonVoice({
  releaseId,
  tenant,
  sectionId,
}: {
  releaseId: string;
  tenant: string;
  sectionId: string;
}) {
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState<'idle' | 'recording' | 'processing'>('idle');
  const [sessionId, setSessionId] = useState('');
  const [result, setResult] = useState<Turn | null>(null);
  const [message, setMessage] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const controller = useRef<AbortController | null>(null);
  const narrationController = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const replyPlayer = useRef<HTMLAudioElement | null>(null);
  const playbackEpoch = useRef(0);
  const [narrationPending, setNarrationPending] = useState(false);
  const began = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSession = useRef('');
  const base = `/learning/lesson-plans/releases/${releaseId}/voice`;
  useEffect(() => {
    void apiFetch<{ available: boolean }>('/learning/voice/capabilities')
      .then((v) => setAvailable(v.available))
      .catch(() => setAvailable(false));
  }, []);
  useEffect(
    () => () => {
      controller.current?.abort();
      narrationController.current?.abort();
      playbackEpoch.current += 1;
      recorder.current?.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      player.current?.pause();
      if (timer.current) clearTimeout(timer.current);
      if (activeSession.current)
        void apiFetch(`${base}/sessions/${activeSession.current}/cancel`, { method: 'POST' }).catch(
          () => undefined,
        );
    },
    [base],
  );
  async function ensureSession() {
    if (sessionId) return sessionId;
    const value = await apiFetch<{ sessionId: string }>(`${base}/sessions`, {
      method: 'POST',
      body: { tenant },
    });
    setSessionId(value.sessionId);
    activeSession.current = value.sessionId;
    return value.sessionId;
  }
  function stopPlayback() {
    playbackEpoch.current += 1;
    narrationController.current?.abort();
    narrationController.current = null;
    setNarrationPending(false);
    player.current?.pause();
    player.current = null;
  }
  async function playExclusive(element: HTMLAudioElement) {
    stopPlayback();
    player.current = element;
    element.currentTime = 0;
    await element.play();
  }
  async function start() {
    stopPlayback();
    setMessage('');
    setResult(null);
    replyPlayer.current = null;
    try {
      await ensureSession();
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error(
          'Microphone recording is unavailable in this browser. Type your question instead.',
        );
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      if (!mime)
        throw new Error('This browser cannot record WebM audio. Type your question instead.');
      const chunks: BlobPart[] = [];
      const recording = new MediaRecorder(media, { mimeType: mime });
      recorder.current = recording;
      recording.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recording.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        if (timer.current) clearTimeout(timer.current);
        const durationMs = Math.min(30000, Math.max(1, Date.now() - began.current));
        void send(new Blob(chunks, { type: mime }), durationMs);
      };
      began.current = Date.now();
      recording.start();
      setState('recording');
      timer.current = setTimeout(() => recording.state === 'recording' && recording.stop(), 29_000);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Voice could not start.');
      setState('idle');
    }
  }
  async function send(audio: Blob, durationMs: number) {
    if (!audio.size || !activeSession.current) {
      setState('idle');
      return;
    }
    setState('processing');
    stopPlayback();
    const turnEpoch = playbackEpoch.current;
    const form = new FormData();
    form.set('sectionId', sectionId);
    form.set('durationMs', String(durationMs));
    form.set('file', audio, 'question.webm');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await fetch(
        `${API_PUBLIC_BASE}${base}/sessions/${activeSession.current}/turn`,
        {
          method: 'POST',
          body: form,
          credentials: 'include',
          signal: abort.signal,
        },
      );
      const value = (await response.json()) as Turn & { message?: string };
      if (!response.ok)
        throw new Error(value.message || `Voice request failed (${response.status}).`);
      setResult(value);
      setMessage(value.message || '');
      if (value.audio) {
        const element = new Audio(`data:${value.audioMime || 'audio/wav'};base64,${value.audio}`);
        replyPlayer.current = element;
        if (turnEpoch === playbackEpoch.current)
          await playExclusive(element).catch(() =>
            setMessage('Audio is ready but autoplay was blocked. Use Play reply.'),
          );
      }
    } catch (error) {
      if (!abort.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : 'Voice request failed. Type your question instead.',
        );
    } finally {
      controller.current = null;
      setState('idle');
    }
  }
  async function interrupt() {
    if (state === 'recording' && recorder.current?.state === 'recording') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    controller.current?.abort();
    stopPlayback();
    setState('idle');
    if (activeSession.current) {
      await apiFetch(`${base}/sessions/${activeSession.current}/cancel`, { method: 'POST' }).catch(
        () => undefined,
      );
      activeSession.current = '';
      setSessionId('');
    }
    setMessage('Voice stopped. Your text study tools remain available.');
  }
  async function narration() {
    stopPlayback();
    const narrationEpoch = playbackEpoch.current;
    const abort = new AbortController();
    narrationController.current = abort;
    setNarrationPending(true);
    setMessage('');
    try {
      const value = await apiFetch<{ audio: string; audioMime: string; cached: boolean }>(
        `${base}/narration`,
        {
          method: 'POST',
          body: { tenant, sectionId, languageCode: 'en-IN' },
          signal: abort.signal,
        },
      );
      if (narrationEpoch !== playbackEpoch.current) return;
      const element = new Audio(`data:${value.audioMime};base64,${value.audio}`);
      narrationController.current = null;
      await playExclusive(element);
      setMessage(value.cached ? 'Playing saved narration.' : 'Playing newly generated narration.');
    } catch {
      if (!abort.signal.aborted)
        setMessage('Narration is unavailable. Continue reading the section.');
    } finally {
      if (narrationController.current === abort) {
        narrationController.current = null;
        setNarrationPending(false);
      }
    }
  }
  if (!available)
    return (
      <p className="text-sm text-slate-500">
        Voice is unavailable here. You can still type a question and read the lesson.
      </p>
    );
  return (
    <div className="grid gap-2" aria-label="Voice tutor">
      <div className="flex flex-wrap gap-2">
        {state === 'idle' ? (
          <button type="button" className={action} onClick={() => void start()}>
            Record voice question
          </button>
        ) : (
          <button
            type="button"
            className={action}
            onClick={() => state === 'recording' && recorder.current?.stop()}
            disabled={state !== 'recording'}
          >
            Finish question
          </button>
        )}
        <button
          type="button"
          className={action}
          onClick={() => void interrupt()}
          disabled={!sessionId && !player.current && !narrationPending}
        >
          Stop voice
        </button>
        <button
          type="button"
          className={action}
          disabled={state !== 'idle' || narrationPending}
          onClick={() => void narration()}
        >
          Play section narration (English)
        </button>
        {result?.audio && (
          <button
            type="button"
            className={action}
            disabled={state !== 'idle'}
            onClick={() => {
              if (replyPlayer.current) void playExclusive(replyPlayer.current);
            }}
          >
            Play reply
          </button>
        )}
      </div>
      {state === 'recording' && <p role="status">Recording. Speak for up to 30 seconds.</p>}
      {state === 'processing' && <p role="status">Transcribing and preparing your answer…</p>}
      {result?.transcript && (
        <p>
          <strong>You said:</strong> {result.transcript}
        </p>
      )}
      {result?.replyLanguage && <p>Reply language: {result.replyLanguage}</p>}
      {result?.answer && (
        <p>
          <strong>Tutor:</strong> {result.answer}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
