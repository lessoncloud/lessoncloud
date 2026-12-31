import { createHash } from 'node:crypto';
import { z } from 'zod';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { baseLanguage, VOICE_PIECE, VOICE_SAMPLES, voiceCredits, voiceFor, type VoiceChoice } from '@/lib/voice-text';
import { AiError, aiConfig, requireAi, runAiJob } from '../../lib/ai';
import { chargeCredits, requireCredits } from '../../lib/credit-ledger';
import { ConflictError, ForbiddenError, ValidationError } from '../../lib/errors';
import { halveWav } from '../../lib/wav';
import { assertFeatureOn } from '../../lib/switches';

/** Changing this makes every recording be made again. See docs/AI-SERVICES-VERSIONING.md (`voice.read`). */
export const VOICE_VERSION = '1.0.0';
/** Recordings are kept this long, then made again when someone asks. */
const KEEP_DAYS = 120;

const request_ = z
  .object({ text: z.string().trim().min(1).max(VOICE_PIECE + 20), language: z.string().trim().max(20).default('en'), voice: z.string().max(40).optional() })
  .strict();
const choice_ = z.object({ voices: z.record(z.string().max(10), z.string().max(40)) }).strict();

/** Only languages and voices the AI service has. A chosen default stays: it wins over a lesson's own voice. */
const cleanChoice = (voices: Record<string, unknown>): VoiceChoice =>
  Object.fromEntries(
    Object.entries(voices).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && voiceFor(e[0], e[1]) === e[1],
    ),
  );

/** Until migration 12 has run there is no `voice_clips` table; the voice then works without a store. */
let storeMissing = 0;
async function stored(key: string) {
  if (Date.now() - storeMissing < 10 * 60_000) return null;
  try {
    const [r] = await gatewayQuery([{ sql: 'SELECT mime, audio FROM voice_clips WHERE clip_key = ?', params: [key] }]);
    return (r?.rows?.[0] as [string, string] | undefined) ?? null;
  } catch (error) {
    storeMissing = Date.now();
    console.warn('[voice] recordings can’t be read', (error as Error).message);
    return null;
  }
}
async function keep(key: string, voice: string, language: string, mime: string, audio: Buffer) {
  if (Date.now() - storeMissing < 10 * 60_000) return;
  await gatewayQuery([
    {
      sql: `INSERT IGNORE INTO voice_clips (clip_key, language, voice, mime, bytes, audio) VALUES (?, ?, ?, ?, ?, ?)`,
      params: [key, language, voice, mime, audio.length, audio.toString('base64')],
    },
  ]).catch((error: Error) => console.warn('[voice] a recording was not kept', error.message));
}

/** Removes old recordings (daily job). */
export async function sweepVoiceClips() {
  await gatewayQuery([
    { sql: `DELETE FROM voice_clips WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL ${KEEP_DAYS} DAY LIMIT 5000`, params: [] },
  ]);
}

export async function voiceRoutes(app: ApiApp, { env }: { env: ApiEnv }): Promise<void> {
  /** The person's own voices, kept with their profile and used wherever the site reads aloud. */
  app.get('/voice/settings', { preHandler: app.authenticate }, async (request, reply) => {
    const p = request.principal!;
    reply.header('Cache-Control', 'private, no-store');
    const [r] = await gatewayQuery([
      {
        sql: "SELECT CAST(JSON_EXTRACT(learning_profile, '$.voices') AS CHAR) FROM users WHERE id = ? AND tenant_id = ?",
        params: [p.userId, p.tenantId],
      },
    ]);
    const saved = r?.rows?.[0]?.[0];
    return { voices: cleanChoice(saved ? ((JSON.parse(String(saved)) as Record<string, unknown> | null) ?? {}) : {}) };
  });
  app.put('/voice/settings', { preHandler: app.authenticate }, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    const voices = cleanChoice(choice_.parse(request.body).voices);
    reply.header('Cache-Control', 'private, no-store');
    await gatewayQuery([
      {
        sql: `UPDATE users SET learning_profile = JSON_SET(COALESCE(learning_profile, JSON_OBJECT()), '$.voices', CAST(? AS JSON))
          WHERE id = ? AND tenant_id = ?`,
        params: [JSON.stringify(voices), p.userId, p.tenantId],
      },
    ]);
    return { voices };
  });

  /**
   * One short piece of text as speech. Recordings are shared: the same words in the same voice are
   * made once, whoever asks. Only a new one costs credits, charged to the person who asked.
   */
  app.post(
    '/voice',
    { preHandler: app.authenticate, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const p = request.principal!;
      const { text, language: asked, voice: wanted } = request_.parse(request.body);
      const language = baseLanguage(asked);
      const voice = voiceFor(language, wanted);
      if (!voice) throw new ValidationError('The AI voice doesn’t speak this language yet.');
      reply.header('Cache-Control', 'private, no-store');
      const key = createHash('sha256').update([VOICE_VERSION, voice, text].join('\n')).digest('hex');
      const known = await stored(key);
      if (known) return { mime: known[0], audio: known[1] };

      assertFeatureOn('voice');
      const ai = requireAi(aiConfig(env, p));
      const free = text === VOICE_SAMPLES[language];
      const price = voiceCredits(text);
      try {
        const result = await runAiJob<{ mime?: string; base64?: string }>(
          ai,
          { type: 'speech', text, voice },
          30_000,
          async (_answer, jobId) => {
            if (!free) await chargeCredits(p, `ai:voice:${jobId}`, price);
          },
          'voice',
          free ? undefined : requireCredits(p, price),
        );
        if (!result.base64) throw new AiError(502, 'No recording came back.');
        const audio = halveWav(Buffer.from(result.base64, 'base64'));
        await keep(key, voice, language, 'audio/wav', audio);
        return { mime: 'audio/wav', audio: audio.toString('base64') };
      } catch (error) {
        if (error instanceof AiError) throw new ConflictError('The AI voice is busy right now.', 'AI_UNAVAILABLE');
        throw error;
      }
    },
  );
}
