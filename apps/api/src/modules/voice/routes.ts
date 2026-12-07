import { createHash, randomUUID } from 'node:crypto';
import { withTenant } from '@void-space/db';
import { answerLessonQuestion } from '@void-space/ai/mentor';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ApiEnv } from '../../env';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { accessibleRelease, parsePlan } from '../lesson-plans/service';
import {
  AUDIO_MIME,
  STT_MODEL,
  TTS_MODEL,
  synthesizeSpeech,
  transcribeAudio,
  VoiceProviderError,
} from './provider';

const params = z.object({ id: z.string().uuid() });
const sessionParams = z.object({ id: z.string().uuid(), sessionId: z.string().uuid() });
const query = z.object({ tenant: z.string().uuid() });
const languages = [
  'en-IN',
  'hi-IN',
  'bn-IN',
  'gu-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'od-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
] as const;
const language = z.enum(languages);
const MAX_AUDIO_BYTES = 3_000_000;

function spokenReplyLanguage(code: string | null, transcript: string): 'English' | 'Hindi' {
  const detected = code?.toLowerCase().split('-')[0];
  return detected === 'hi' || detected === 'hin' || /[\u0900-\u097f]/u.test(transcript)
    ? 'Hindi'
    : 'English';
}

/** Small recorded turns are an initial path; this is not a realtime WebSocket service. */
export async function voiceRoutes(app: FastifyInstance, { env }: { env: ApiEnv }) {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  const auth = { preHandler: app.authenticate };
  const provider = env.ELEVENLABS_API_KEY
    ? {
        key: env.ELEVENLABS_API_KEY,
        baseUrl: env.ELEVENLABS_BASE_URL.replace(/\/$/, ''),
        voiceId: env.ELEVENLABS_VOICE_ID,
      }
    : null;
  app.get('/learning/voice/capabilities', auth, async () => ({
    available: !!provider,
    stt: { model: STT_MODEL, input: 'auto-detect', maxClipSeconds: 30 },
    tutor: {
      outputLanguages: ['English', 'Hindi'],
      followsInputLanguage: true,
      textFallback: true,
    },
    tts: { model: TTS_MODEL, languages: ['en-IN', 'hi-IN'] },
    narration: { languages: ['en-IN'], cached: true },
    maxSessionsPerAccount: env.VOICE_MAX_SESSIONS,
  }));
  app.get('/learning/voice/usage', auth, async (request) => {
    const p = request.principal!;
    const rows = await withTenant(p.tenantId, (db) =>
      db.voiceUsage.findMany({
        where: { ownerId: p.userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    );
    return {
      usage: rows.map((u) => ({
        id: u.id,
        sessionId: u.sessionId,
        kind: u.kind,
        status: u.status,
        provider: u.provider,
        model: u.model,
        requestId: u.requestId,
        audioSeconds: u.audioSeconds,
        characters: u.characters,
        createdAt: u.createdAt,
      })),
    };
  });

  app.post('/learning/lesson-plans/releases/:id/voice/sessions', auth, async (request, reply) => {
    if (!provider)
      throw new ConflictError('Voice is not configured. Continue with text.', 'VOICE_UNAVAILABLE');
    const p = request.principal!,
      { id } = params.parse(request.params);
    const { tenant } = parseBody(query, request.body);
    await accessibleRelease(p, tenant, id);
    const session = await withTenant(p.tenantId, async (db) => {
      // A user-row lock makes admission atomic across API processes.
      await db.$queryRaw`SELECT id FROM users WHERE id=${p.userId}::uuid FOR UPDATE`;
      await db.voiceSession.updateMany({
        where: {
          ownerId: p.userId,
          status: { in: ['active', 'processing'] },
          expiresAt: { lte: new Date() },
        },
        data: { status: 'expired' },
      });
      const active = await db.voiceSession.count({
        where: {
          ownerId: p.userId,
          status: { in: ['active', 'processing'] },
          expiresAt: { gt: new Date() },
        },
      });
      if (active >= env.VOICE_MAX_SESSIONS)
        throw new ConflictError(
          'Voice session limit reached. End a session or continue with text.',
          'VOICE_SESSION_LIMIT',
        );
      return db.voiceSession.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          releaseTenantId: tenant,
          releaseId: id,
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
    });
    return reply.code(201).send({ sessionId: session.id, expiresAt: session.expiresAt });
  });

  app.post(
    '/learning/lesson-plans/releases/:id/voice/sessions/:sessionId/cancel',
    auth,
    async (request) => {
      const p = request.principal!,
        { id, sessionId } = sessionParams.parse(request.params);
      const changed = await withTenant(p.tenantId, (db) =>
        db.voiceSession.updateMany({
          where: {
            id: sessionId,
            releaseId: id,
            ownerId: p.userId,
            status: { in: ['active', 'processing'] },
          },
          data: { status: 'cancelled' },
        }),
      );
      return { status: changed.count ? 'cancelled' : 'terminal' };
    },
  );

  app.get(
    '/learning/lesson-plans/releases/:id/voice/sessions/:sessionId',
    auth,
    async (request) => {
      const p = request.principal!,
        { id, sessionId } = sessionParams.parse(request.params);
      const row = await withTenant(p.tenantId, (db) =>
        db.voiceSession.findFirst({
          where: { id: sessionId, releaseId: id, ownerId: p.userId },
          include: { usage: { orderBy: { createdAt: 'asc' } } },
        }),
      );
      if (!row) throw new NotFoundError('Voice session');
      return {
        status: row.status,
        expiresAt: row.expiresAt,
        usage: row.usage.map((u) => ({
          kind: u.kind,
          status: u.status,
          model: u.model,
          requestId: u.requestId,
          audioSeconds: u.audioSeconds,
          characters: u.characters,
          createdAt: u.createdAt,
        })),
      };
    },
  );

  app.post(
    '/learning/lesson-plans/releases/:id/voice/sessions/:sessionId/turn',
    auth,
    async (request) => {
      if (!provider)
        throw new ConflictError(
          'Voice is not configured. Continue with text.',
          'VOICE_UNAVAILABLE',
        );
      const p = request.principal!,
        { id, sessionId } = sessionParams.parse(request.params);
      const part = await request.file({
        limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 3 },
      });
      if (!part || !['audio/webm', 'audio/wav'].includes(part.mimetype))
        throw new ValidationError('Record a WebM or WAV clip under 30 seconds.');
      const audio = await part.toBuffer();
      if (!audio.length || audio.length > MAX_AUDIO_BYTES)
        throw new ValidationError('Audio clip is empty or too large.');
      const fields = part.fields as Record<string, { value?: unknown }>;
      const sectionId = z.string().min(1).max(120).parse(fields.sectionId?.value);
      const durationMs = z.coerce.number().int().min(1).max(30_000).parse(fields.durationMs?.value);
      const session = await withTenant(p.tenantId, async (db) => {
        const changed = await db.voiceSession.updateMany({
          where: {
            id: sessionId,
            releaseId: id,
            ownerId: p.userId,
            status: 'active',
            expiresAt: { gt: new Date() },
          },
          data: { status: 'processing' },
        });
        if (!changed.count)
          throw new ConflictError(
            'Voice session is closed or a turn is already running.',
            'VOICE_SESSION_CLOSED',
          );
        return db.voiceSession.findUniqueOrThrow({ where: { id: sessionId } });
      });
      const controller = new AbortController();
      request.raw.on('aborted', () => controller.abort());
      try {
        const release = await accessibleRelease(p, session.releaseTenantId, id);
        const def = parsePlan(release.definition),
          section = def.sections.find((s) => s.id === sectionId);
        if (!section) throw new ValidationError('Unknown lesson section.');
        const study = await withTenant(session.releaseTenantId, (db) =>
          db.lessonStudy.findUnique({
            where: { releaseId_ownerId: { releaseId: id, ownerId: p.userId } },
          }),
        );
        const state = study?.state as
          { activities?: Record<string, { status?: string }> } | undefined;
        if (section.kind === 'quiz' && state?.activities?.[sectionId]?.status !== 'completed')
          throw new ConflictError(
            'Finish the quiz before asking the voice tutor.',
            'VOICE_QUIZ_LOCKED',
          );
        const stt = await transcribeAudio(provider, audio, part.mimetype, controller.signal);
        const replyLanguage = spokenReplyLanguage(stt.languageCode, stt.text);
        await withTenant(p.tenantId, (db) =>
          db.voiceUsage.create({
            data: {
              tenantId: p.tenantId,
              ownerId: p.userId,
              sessionId,
              kind: 'stt',
              status: 'completed',
              provider: 'elevenlabs',
              model: STT_MODEL,
              requestId: stt.requestId,
              // This is client-reported clip length, not an invoiced provider amount.
              audioSeconds: durationMs / 1000,
            },
          }),
        );
        const text = await answerLessonQuestion(
          {
            title: def.title,
            summary: def.summary,
            narration: section.body,
            outline: def.sections.map((s) => s.title),
          },
          stt.text,
          env,
          fetch,
          replyLanguage,
        );
        const stillActive = await withTenant(p.tenantId, (db) =>
          db.voiceSession.findFirst({
            where: { id: sessionId, ownerId: p.userId, status: 'processing' },
          }),
        );
        if (!stillActive) throw new ConflictError('Voice turn was cancelled.', 'VOICE_CANCELLED');
        let speech: Awaited<ReturnType<typeof synthesizeSpeech>> | null = null;
        let message: string | null = null;
        try {
          speech = await synthesizeSpeech(
            provider,
            text.answer.slice(0, 2500),
            replyLanguage === 'Hindi' ? 'hi-IN' : 'en-IN',
            controller.signal,
          );
        } catch (error) {
          message =
            error instanceof VoiceProviderError
              ? error.message
              : 'Spoken reply is unavailable. Read the answer below.';
        }
        await withTenant(p.tenantId, (db) =>
          db.voiceUsage.create({
            data: {
              tenantId: p.tenantId,
              ownerId: p.userId,
              sessionId,
              kind: 'tts',
              status: speech ? 'completed' : controller.signal.aborted ? 'cancelled' : 'failed',
              provider: 'elevenlabs',
              model: TTS_MODEL,
              requestId: speech?.requestId ?? null,
              characters: speech?.characters ?? 0,
            },
          }),
        );
        const final = await withTenant(p.tenantId, (db) =>
          db.voiceSession.updateMany({
            where: { id: sessionId, ownerId: p.userId, status: 'processing' },
            data: { status: 'active' },
          }),
        );
        if (!final.count) throw new ConflictError('Voice turn was cancelled.', 'VOICE_CANCELLED');
        return {
          status: speech ? 'completed' : 'text_fallback',
          transcript: stt.text,
          detectedLanguage: stt.languageCode,
          replyLanguage,
          answer: text.answer,
          answerMode: text.mode,
          audio: speech?.audio.toString('base64') ?? null,
          audioMime: speech ? AUDIO_MIME : null,
          message,
        };
      } catch (error) {
        await withTenant(p.tenantId, (db) =>
          db.voiceSession.updateMany({
            where: { id: sessionId, ownerId: p.userId, status: 'processing' },
            data: { status: 'active' },
          }),
        );
        if (error instanceof VoiceProviderError) {
          await withTenant(p.tenantId, (db) =>
            db.voiceUsage.create({
              data: {
                tenantId: p.tenantId,
                ownerId: p.userId,
                sessionId,
                kind: 'stt',
                status: 'failed',
                provider: 'elevenlabs',
                model: STT_MODEL,
              },
            }),
          );
          return {
            status: 'failed',
            transcript: null,
            answer: null,
            audio: null,
            message: error.message,
          };
        }
        throw error;
      }
    },
  );

  app.post('/learning/lesson-plans/releases/:id/voice/narration', auth, async (request) => {
    if (!provider)
      throw new ConflictError('Voice is not configured. Continue with text.', 'VOICE_UNAVAILABLE');
    const p = request.principal!,
      { id } = params.parse(request.params);
    const input = parseBody(
      z
        .object({
          tenant: z.string().uuid(),
          sectionId: z.string().min(1).max(120),
          languageCode: language.default('en-IN'),
        })
        .strict(),
      request.body,
    );
    if (input.languageCode !== 'en-IN')
      throw new ValidationError(
        'Recorded narration currently supports English. Use browser read aloud for another language.',
      );
    const release = await accessibleRelease(p, input.tenant, id);
    const section = parsePlan(release.definition).sections.find((s) => s.id === input.sectionId);
    if (!section) throw new ValidationError('Unknown lesson section.');
    const text = `${section.title}. ${section.body}`.slice(0, 2500);
    const contentHash = createHash('sha256')
      .update(
        JSON.stringify({
          text,
          provider: 'elevenlabs',
          model: TTS_MODEL,
          voiceId: provider.voiceId,
        }),
      )
      .digest('hex');
    const where = {
      tenantId_releaseId_sectionId_contentHash_languageCode: {
        tenantId: input.tenant,
        releaseId: id,
        sectionId: input.sectionId,
        contentHash,
        languageCode: input.languageCode,
      },
    };
    const cached = await withTenant(input.tenant, (db) => db.voiceNarration.findUnique({ where }));
    if (cached)
      return {
        audio: Buffer.from(cached.audio).toString('base64'),
        audioMime: AUDIO_MIME,
        cached: true,
      };
    const controller = new AbortController();
    request.raw.on('aborted', () => controller.abort());
    const speech = await synthesizeSpeech(provider, text, input.languageCode, controller.signal);
    await withTenant(input.tenant, (db) =>
      db.voiceNarration.upsert({
        where,
        create: {
          id: randomUUID(),
          tenantId: input.tenant,
          releaseId: id,
          sectionId: input.sectionId,
          contentHash,
          languageCode: input.languageCode,
          audio: speech.audio,
        },
        update: {},
      }),
    );
    // Narration without a live conversation has its own short, completed metering record.
    const usageSession = await withTenant(p.tenantId, (db) =>
      db.voiceSession.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          releaseTenantId: input.tenant,
          releaseId: id,
          status: 'completed',
          expiresAt: new Date(),
        },
      }),
    );
    await withTenant(p.tenantId, (db) =>
      db.voiceUsage.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          sessionId: usageSession.id,
          kind: 'tts',
          status: 'completed',
          provider: 'elevenlabs',
          model: TTS_MODEL,
          requestId: speech.requestId,
          characters: speech.characters,
        },
      }),
    );
    return { audio: speech.audio.toString('base64'), audioMime: AUDIO_MIME, cached: false };
  });
}
