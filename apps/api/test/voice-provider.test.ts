import { describe, expect, it, vi } from 'vitest';
import {
  synthesizeSpeech,
  transcribeAudio,
  VoiceProviderError,
} from '../src/modules/voice/provider';

const config = {
  key: 'server-only-test-key',
  baseUrl: 'https://speech.example.test',
  voiceId: 'test-voice',
};
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(48)]);

describe('voice provider boundary', () => {
  it('sends recorded audio and the key server-side, then reads the transcript', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.headers).toEqual({ 'xi-api-key': config.key });
      const body = init.body as FormData;
      expect(body.get('model_id')).toBe('scribe_v2');
      expect((body.get('file') as File).type).toBe('audio/webm');
      return Response.json(
        {
          text: 'What is the turbine?',
          language_code: 'en',
        },
        { headers: { 'request-id': 'stt-1' } },
      );
    });
    const value = await transcribeAudio(
      config,
      Buffer.from('recorded audio'),
      'audio/webm',
      new AbortController().signal,
      fetchMock as typeof fetch,
    );
    expect(value).toEqual({
      text: 'What is the turbine?',
      languageCode: 'en',
      requestId: 'stt-1',
    });
  });

  it('returns validated audio and exact submitted characters', async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toContain('/v1/text-to-speech/test-voice?output_format=mp3_44100_128');
      expect(init.headers).toEqual({
        'xi-api-key': config.key,
        'content-type': 'application/json',
      });
      expect(JSON.parse(String(init.body))).toMatchObject({
        model_id: 'eleven_multilingual_v2',
        text: 'Turbine.',
      });
      return new Response(new Uint8Array(mp3), {
        headers: { 'request-id': 'tts-1', 'content-type': 'audio/mpeg' },
      });
    });
    const value = await synthesizeSpeech(
      config,
      'Turbine.',
      'en-IN',
      new AbortController().signal,
      fetchMock as typeof fetch,
    );
    expect(value.audio).toEqual(mp3);
    expect(value.characters).toBe(8);
    expect(value.requestId).toBe('tts-1');
  });

  it('provides a safe text fallback for provider limits', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 429 }));
    await expect(
      transcribeAudio(
        config,
        Buffer.from('x'),
        'audio/webm',
        new AbortController().signal,
        fetchMock as typeof fetch,
      ),
    ).rejects.toThrow(VoiceProviderError);
  });
});
