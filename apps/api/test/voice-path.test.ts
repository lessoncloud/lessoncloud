import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { withPlatform, withTenant } from '@void-space/db';
import { buildApp } from '../src/app';
import { createTestApp, cookieHeader, type TestApp } from './helpers';

let ctx: TestApp, app: Awaited<ReturnType<typeof buildApp>>;
let cookie = '',
  otherCookie = '',
  tenant = '',
  otherTenant = '',
  releaseId = '',
  sectionId = '',
  sessionId = '';
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(48)]);
const speechFetch = vi.fn(async (url: string) => {
  if (url.endsWith('/v1/speech-to-text'))
    return Response.json({
      text: 'Explain this geometry.',
      language_code: 'en',
    });
  if (url.includes('/v1/text-to-speech/'))
    return new Response(new Uint8Array(mp3), { headers: { 'content-type': 'audio/mpeg' } });
  throw new Error(`Unexpected request ${url}`);
});
const call = async (
  method: 'GET' | 'POST',
  path: string,
  payload?: Record<string, unknown>,
  auth = cookie,
) =>
  app.inject({
    method,
    url: `/api/v1${path}`,
    headers: { cookie: auth },
    ...(payload === undefined ? {} : { payload }),
  });

beforeAll(async () => {
  ctx = await createTestApp();
  app = await buildApp({
    ...ctx.env,
    ELEVENLABS_API_KEY: 'fixture-key',
    ELEVENLABS_BASE_URL: 'https://speech.example.test',
    ELEVENLABS_VOICE_ID: 'test-voice',
    VOICE_MAX_SESSIONS: 1,
  });
  await app.ready();
  vi.stubGlobal('fetch', speechFetch);
  const registered = await call(
    'POST',
    '/auth/individuals',
    {
      fullName: 'Voice QA Teacher',
      email: `voice-${randomUUID()}@example.test`,
      password: 'VoiceTest2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
    '',
  );
  expect(registered.statusCode, registered.body).toBe(201);
  cookie = cookieHeader(registered.headers['set-cookie'], 'vs_access');
  tenant = registered.json().user.activeTenantId;
  const example = await call('POST', '/learning/lesson-plans/examples/geometry', {});
  expect(example.statusCode, example.body).toBe(201);
  const planId = example.json().plan.id;
  const draft = await call('GET', `/learning/lesson-plans/${planId}`);
  sectionId = draft.json().plan.definition.sections[0].id;
  const published = await call('POST', `/learning/lesson-plans/${planId}/publish`, {
    revision: draft.json().plan.revision,
    review: { facts: true, answers: true, mappings: true, rights: true },
    visibility: 'private',
  });
  expect(published.statusCode, published.body).toBe(201);
  releaseId = published.json().release.id;
  const outsider = await call(
    'POST',
    '/auth/individuals',
    {
      fullName: 'Voice QA Outsider',
      email: `voice-outsider-${randomUUID()}@example.test`,
      password: 'VoiceTest2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
    '',
  );
  expect(outsider.statusCode).toBe(201);
  otherCookie = cookieHeader(outsider.headers['set-cookie'], 'vs_access');
  otherTenant = outsider.json().user.activeTenantId;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await app?.close();
  await ctx?.close();
  for (const id of [tenant, otherTenant].filter(Boolean))
    await withPlatform((db) => db.tenant.deleteMany({ where: { id } }));
});

it('keeps private voice and usage scoped to the authorized learner', async () => {
  const hidden = await call(
    'POST',
    `/learning/lesson-plans/releases/${releaseId}/voice/sessions`,
    { tenant },
    otherCookie,
  );
  expect(hidden.statusCode).toBe(404);
  const unauth = await call('GET', '/learning/voice/usage', undefined, '');
  expect(unauth.statusCode).toBe(401);
});

it('admits one session, rejects the next, and terminates cancellation', async () => {
  const one = await call('POST', `/learning/lesson-plans/releases/${releaseId}/voice/sessions`, {
    tenant,
  });
  expect(one.statusCode, one.body).toBe(201);
  sessionId = one.json().sessionId;
  const extra = await call('POST', `/learning/lesson-plans/releases/${releaseId}/voice/sessions`, {
    tenant,
  });
  expect(extra.statusCode).toBe(409);
  expect(extra.json().code).toBe('VOICE_SESSION_LIMIT');
});

async function turn() {
  const form = new FormData();
  form.set('sectionId', sectionId);
  form.set('durationMs', '1800');
  form.set(
    'file',
    new Blob([new Uint8Array(Buffer.from('fixture-audio'))], { type: 'audio/webm' }),
    'question.webm',
  );
  const request = new Request('http://fixture.test', { method: 'POST', body: form });
  return app.inject({
    method: 'POST',
    url: `/api/v1/learning/lesson-plans/releases/${releaseId}/voice/sessions/${sessionId}/turn`,
    headers: { cookie, 'content-type': request.headers.get('content-type')! },
    payload: Buffer.from(await request.arrayBuffer()),
  });
}

it('runs STT → lesson tutor → TTS and records separate usage without audio or transcript', async () => {
  const response = await turn();
  expect(response.statusCode, response.body).toBe(200);
  expect(response.json()).toMatchObject({
    status: 'completed',
    transcript: 'Explain this geometry.',
    audioMime: 'audio/mpeg',
  });
  const usage = await withTenant(tenant, (db) =>
    db.voiceUsage.findMany({ where: { sessionId }, orderBy: { createdAt: 'asc' } }),
  );
  expect(usage.map((u) => u.kind)).toEqual(['stt', 'tts']);
  expect(usage[0]!.audioSeconds).toBe(1.8);
  expect(usage[1]!.characters).toBeGreaterThan(0);
  expect(JSON.stringify(usage)).not.toContain('Explain this geometry');
});

it('keeps the text answer when TTS fails and records a non-billed failed step', async () => {
  speechFetch.mockImplementationOnce(async () =>
    Response.json({ text: 'Explain this geometry.', language_code: 'en' }),
  );
  speechFetch.mockImplementationOnce(async () => new Response('', { status: 503 }));
  const response = await turn();
  expect(response.statusCode, response.body).toBe(200);
  expect(response.json()).toMatchObject({
    status: 'text_fallback',
    transcript: 'Explain this geometry.',
    audio: null,
  });
  expect(response.json().answer).toBeTruthy();
  const failed = await withTenant(tenant, (db) =>
    db.voiceUsage.findFirstOrThrow({ where: { sessionId, kind: 'tts', status: 'failed' } }),
  );
  expect(failed.characters).toBe(0);
});

it('answers a Hindi recording in Hindi and sends Hindi text to speech', async () => {
  speechFetch.mockImplementationOnce(async () =>
    Response.json({ text: 'इस पाठ का मुख्य विचार क्या है?', language_code: 'hi' }),
  );
  const response = await turn();
  expect(response.statusCode, response.body).toBe(200);
  expect(response.json()).toMatchObject({
    status: 'completed',
    detectedLanguage: 'hi',
    replyLanguage: 'Hindi',
    audioMime: 'audio/mpeg',
  });
  expect(response.json().answer).toMatch(/[\u0900-\u097f]/u);
});

it('returns cached narration without a second billed TTS call', async () => {
  const path = `/learning/lesson-plans/releases/${releaseId}/voice/narration`;
  const first = await call('POST', path, { tenant, sectionId, languageCode: 'en-IN' });
  const second = await call('POST', path, { tenant, sectionId, languageCode: 'en-IN' });
  expect(first.statusCode, first.body).toBe(200);
  expect(first.json().cached).toBe(false);
  expect(second.json().cached).toBe(true);
  expect(second.json().audio).toBe(first.json().audio);
});

it('closes the session and bars a later turn', async () => {
  const cancelled = await call(
    'POST',
    `/learning/lesson-plans/releases/${releaseId}/voice/sessions/${sessionId}/cancel`,
    {},
  );
  expect(cancelled.json().status).toBe('cancelled');
  const status = await call(
    'GET',
    `/learning/lesson-plans/releases/${releaseId}/voice/sessions/${sessionId}`,
  );
  expect(status.json().status).toBe('cancelled');
  expect(status.json().usage).toHaveLength(6);
});
