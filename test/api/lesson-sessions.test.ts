/**
 * Saved lesson conversations: create, list, reopen and save a conversation; another author never sees
 * or overwrites it; a malformed conversation is refused before it reaches the database.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { cookieHeader, createTestApp, removeTestTenants, type TestApp } from './helpers';

let context: TestApp;
let owner = '';
let outsider = '';

const teacher = async () => {
  const response = await context.app.inject({
    method: 'POST',
    url: '/api/v1/auth/individuals',
    payload: {
      fullName: 'Test session teacher',
      email: `sessions-${randomUUID()}@example.test`,
      password: 'LessonSessions2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
  });
  expect(response.statusCode).toBe(201);
  return cookieHeader(response.headers['set-cookie'], 'vs_access');
};

const call = (method: 'GET' | 'POST' | 'PUT', url: string, cookie: string, payload?: unknown) =>
  context.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { cookie },
    ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
  });

const brief = {
  topic: 'Photosynthesis',
  audience: 'Class 7',
  minutes: 40,
  language: null,
  format: null,
};

beforeAll(async () => {
  context = await createTestApp();
  owner = await teacher();
  outsider = await teacher();
});

afterAll(async () => {
  await removeTestTenants();
  await context?.close();
});

describe('saved lesson conversations', () => {
  it('saves, lists, reopens and updates a conversation for its author only', async () => {
    const created = await call('POST', '/learning/lesson-wizard/sessions', owner, {
      entries: [{ kind: 'user', text: 'Photosynthesis for class 7, 40 minutes' }],
      brief: null,
      chosen: [],
      sources: [],
      outline: null,
      baseline: null,
      outlineMode: null,
    });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().id as string;

    const saved = await call('PUT', `/learning/lesson-wizard/sessions/${id}`, owner, {
      entries: [
        { kind: 'user', text: 'Photosynthesis for class 7, 40 minutes' },
        { kind: 'agent', text: 'Looking for models.' },
      ],
      brief,
      chosen: [],
      sources: [],
      outline: null,
      baseline: null,
      outlineMode: null,
    });
    expect(saved.statusCode).toBe(200);

    const list = await call('GET', '/learning/lesson-wizard/sessions', owner);
    expect(list.statusCode).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');
    const item = list.json().sessions.find((s: { id: string }) => s.id === id);
    expect(item).toMatchObject({
      title: 'Photosynthesis',
      kind: 'lesson',
      status: 'started',
      detail: 'Class 7 · 40 min',
    });

    const statusOf = async () =>
      (await call('GET', '/learning/lesson-wizard/sessions', owner))
        .json()
        .sessions.find((s: { id: string }) => s.id === id);
    const base = {
      brief,
      chosen: [],
      sources: [],
      outline: null,
      baseline: null,
      outlineMode: null,
    };
    const entries = [
      { kind: 'user', text: 'Photosynthesis for class 7, 40 minutes' },
      { kind: 'agent', text: 'Looking for models.' },
    ];
    await call('PUT', `/learning/lesson-wizard/sessions/${id}`, owner, {
      ...base,
      entries: [...entries, { kind: 'build', taskId: randomUUID() }],
    });
    expect(await statusOf()).toMatchObject({ status: 'building' });
    await call('PUT', `/learning/lesson-wizard/sessions/${id}`, owner, {
      ...base,
      entries: [...entries, { kind: 'build', taskId: randomUUID() }],
      planId: 'plan-1',
    });
    expect(await statusOf()).toMatchObject({ status: 'ready', planId: 'plan-1' });
    await call('PUT', `/learning/lesson-wizard/sessions/${id}`, owner, { ...base, entries });

    const reopened = await call('GET', `/learning/lesson-wizard/sessions/${id}`, owner);
    expect(reopened.statusCode).toBe(200);
    expect(reopened.json().session.entries).toHaveLength(2);
    expect(reopened.json().session.brief).toEqual(brief);

    // Another teacher can neither read, list nor overwrite it.
    expect((await call('GET', `/learning/lesson-wizard/sessions/${id}`, outsider)).statusCode).toBe(
      404,
    );
    const theirs = await call('GET', '/learning/lesson-wizard/sessions', outsider);
    expect(theirs.json().sessions.some((s: { id: string }) => s.id === id)).toBe(false);
    const overwrite = await call('PUT', `/learning/lesson-wizard/sessions/${id}`, outsider, {
      entries: [],
      brief: null,
      chosen: [],
      sources: [],
      outline: null,
      baseline: null,
      outlineMode: null,
    });
    expect(overwrite.statusCode).toBe(404);
    const still = await call('GET', `/learning/lesson-wizard/sessions/${id}`, owner);
    expect(still.json().session.entries).toHaveLength(2);
  });

  it('refuses a malformed conversation and needs a signed-in author', async () => {
    const bad = await call('POST', '/learning/lesson-wizard/sessions', owner, {
      entries: 'not a list',
      brief: null,
    });
    expect(bad.statusCode).toBe(400);
    const tooMany = await call('POST', '/learning/lesson-wizard/sessions', owner, {
      entries: [],
      brief: null,
      chosen: Array.from({ length: 5 }, (_, i) => ({
        reference: { kind: 'library', id: randomUUID() },
        title: `Model ${i}`,
      })),
      sources: [],
      outline: null,
      baseline: null,
      outlineMode: null,
    });
    expect(tooMany.statusCode).toBe(400);
    const anonymous = await context.app.inject({
      method: 'GET',
      url: '/api/v1/learning/lesson-wizard/sessions',
    });
    expect(anonymous.statusCode).toBe(401);
    expect(
      (await call('GET', `/learning/lesson-wizard/sessions/not-a-uuid`, owner)).statusCode,
    ).toBe(400);
  });
});
