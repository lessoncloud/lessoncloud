import { z } from 'zod';

const transcriptResponse = z.object({
  text: z.string().trim().max(4000),
  language_code: z.string().nullable().optional(),
});
export const STT_MODEL = 'scribe_v2';
export const TTS_MODEL = 'eleven_multilingual_v2';
export const AUDIO_MIME = 'audio/mpeg';

export class VoiceProviderError extends Error {
  constructor(readonly status: number) {
    super(
      status === 429
        ? 'Speech service is busy. Continue with text or retry shortly.'
        : status === 402
          ? 'Speech service credits are exhausted. Continue with text.'
          : 'Speech service is unavailable. Continue with text.',
    );
  }
}

export interface VoiceProviderConfig {
  key: string;
  baseUrl: string;
  voiceId: string;
}

async function providerFetch(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
) {
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
    if (!response.ok) throw new VoiceProviderError(response.status);
    return response;
  } catch (error) {
    if (signal.aborted || error instanceof VoiceProviderError) throw error;
    throw new VoiceProviderError(503);
  }
}

export async function transcribeAudio(
  config: VoiceProviderConfig,
  audio: Buffer,
  mime: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
) {
  const form = new FormData();
  form.set(
    'file',
    new Blob([new Uint8Array(audio)], { type: mime }),
    `question.${mime === 'audio/wav' ? 'wav' : 'webm'}`,
  );
  form.set('model_id', STT_MODEL);
  const response = await providerFetch(
    fetchImpl,
    `${config.baseUrl}/v1/speech-to-text`,
    {
      method: 'POST',
      headers: { 'xi-api-key': config.key },
      body: form,
    },
    signal,
  );
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new VoiceProviderError(502);
  }
  const parsed = transcriptResponse.safeParse(payload);
  if (!parsed.success) throw new VoiceProviderError(502);
  if (!parsed.data.text) throw new VoiceProviderError(422);
  return {
    text: parsed.data.text,
    languageCode: parsed.data.language_code ?? null,
    requestId: response.headers.get('request-id') ?? response.headers.get('x-request-id'),
  };
}

export async function synthesizeSpeech(
  config: VoiceProviderConfig,
  text: string,
  _languageCode: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
) {
  const response = await providerFetch(
    fetchImpl,
    `${config.baseUrl}/v1/text-to-speech/${encodeURIComponent(config.voiceId)}?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: { 'xi-api-key': config.key, 'content-type': 'application/json' },
      body: JSON.stringify({
        text,
        model_id: TTS_MODEL,
      }),
    },
    signal,
  );
  const audio = Buffer.from(await response.arrayBuffer());
  if (
    audio.length < 4 ||
    audio.length > 8_000_000 ||
    !(audio.toString('ascii', 0, 3) === 'ID3' || (audio[0] === 0xff && (audio[1]! & 0xe0) === 0xe0))
  )
    throw new VoiceProviderError(502);
  return {
    audio,
    requestId: response.headers.get('request-id') ?? response.headers.get('x-request-id'),
    characters: [...text].length,
  };
}
