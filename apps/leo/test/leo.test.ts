import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { leoResultSchema } from '@lessoncloud/types';
import sharp from 'sharp';
import { Ai, AiUnavailable, jsonText, WorkError } from '../src/ai';
import type { LeoConfig } from '../src/config';
import { JobGone, JobsClient, JobsError, type LeoJob } from '../src/jobs';
import { Reporter } from '../src/reporter';
import { ordered } from '../src/turn';
import { work } from '../src/work';

const SOURCE = '11111111-1111-4111-8111-111111111111';
const quiz = {
  prompt: 'Which chamber pumps blood to the body?',
  choices: [
    { id: 'a', label: 'Left ventricle' },
    { id: 'b', label: 'Right atrium' },
  ],
  correctIds: ['a'],
  explanation: 'The left ventricle pumps blood into the aorta.',
};
const section = (id: string, kind: string, extra = {}) => ({
  id,
  kind,
  title: `Section ${id}`,
  minutes: 5,
  body: 'The heart has four chambers. Blood returns to the atria and leaves from the ventricles.',
  notes: '',
  sourceRefs: [],
  ...extra,
});
const lesson = {
  title: 'How the heart works',
  summary: 'A short tour of the heart and its chambers.',
  audience: 'Class 9',
  durationMinutes: 30,
  objectives: ['Name the four chambers'],
  sections: [
    section('intro', 'introduction'),
    section('chambers', 'explanation'),
    section('look', 'exploration'),
    section('check', 'quiz', { quiz }),
    section('recap', 'recap'),
  ],
};
const decision = {
  scope: 'learning',
  message: 'I will draft a lesson about the heart.',
  action: 'create_lesson',
  topic: 'The heart',
  citations: [],
  questions: [],
  illustrationBriefs: [],
};

let server: Server;
let config: LeoConfig;
let png: Buffer;
let requests: { path: string; body: any }[] = [];
let cut = false;
let answer: (path: string, body: any) => unknown;
before(async () => {
  png = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#88aacc' },
  })
    .png()
    .toBuffer();
  server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => {
      const body = text ? JSON.parse(text) : undefined;
      requests.push({ path: request.url!, body });
      if (request.url === '/v1/jobs')
        return response.end(JSON.stringify({ id: 'job_1', status: 'queued', steps: [] }));
      if (request.url === '/v1/jobs/job_1')
        return response.end(
          JSON.stringify({
            id: 'job_1',
            status: 'succeeded',
            steps: [{ output: { files: [{ url: '/v1/jobs/job_1/files/main-0.png' }] } }],
          }),
        );
      if (request.url === '/v1/jobs/job_1/files/main-0.png') return response.end(png);
      if (request.url === '/v1/jobs/job_1/cancel') return response.end('{}');
      const value = answer(request.url!, body);
      const content = typeof value === 'string' ? value : JSON.stringify(value);
      if (body.stream) {
        for (const delta of content.match(/.{1,7}/gs) ?? [])
          response.write(
            `data: ${JSON.stringify({ choices: [{ delta: { content: delta } }] })}\n\n`,
          );
        if (cut) return response.end();
        response.write(
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`,
        );
        response.write(
          `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\n`,
        );
        return response.end('data: [DONE]\n\n');
      }
      // Cloudflare drops a silent request after 100 seconds, so Leo must always stream text.
      response.statusCode = 524;
      response.end();
    });
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  config = {
    LEO_JOBS_URL: 'http://127.0.0.1:9/jobs.php',
    LEO_JOBS_ENV: 'staging',
    LEO_JOBS_TOKEN: 'x'.repeat(32),
    LEO_AI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    LEO_AI_KEY: 'test-key-1',
    LEO_TEXT_MODEL: 'auto',
    LEO_IMAGES: 'true',
  };
});
after(() => server.close());
beforeEach(() => {
  cut = false;
  requests = [];
});

async function run(kind: string, input: unknown, workspace: unknown = undefined) {
  const events: any[] = [];
  const report = new Reporter(
    {
      progress: async (_id, _steps, sent = []) => {
        events.push(...sent);
        return { cancelled: false };
      },
    },
    'job',
  );
  const job = {
    id: 'job',
    attempt: 1,
    maxAttempts: 2,
    payload: { workspace },
    task: { id: 'task', kind, input },
  } as LeoJob;
  try {
    // The web app refuses anything outside this contract.
    return {
      result: leoResultSchema.parse(await work(new Ai(config, report), report, job)),
      events,
    };
  } finally {
    await report.close();
  }
}
const turn = (message: string, context = {}) => ({
  threadId: SOURCE,
  messages: [{ role: 'user', content: message }],
  context: {
    message,
    mode: 'act',
    durationMinutes: 30,
    audience: 'Class 9',
    sourceIds: [],
    illustrations: 'off',
    ...context,
  },
});
const systemOf = (body: any) => String(body.messages[0].content);

test('a greeting needs no model at all', async () => {
  const { result } = await run('agent_turn', turn('hello'));
  assert.match(String(result.reply.message), /^Hi\./);
  assert.equal(requests.length, 0);
});

test('conversation is streamed in full', async () => {
  const reply = 'Evaporation turns liquid water into vapour.';
  answer = () => reply;
  const { result, events } = await run('agent_turn', turn('What is evaporation?'));
  assert.equal(result.reply.message, reply);
  const words = events.filter((e) => e.type === 'text-delta').map((e) => e.delta);
  assert.equal(words.join(''), reply);
});

test('an answer cut off by a lost connection is not taken as complete', async () => {
  cut = true;
  answer = () => 'Evaporation turns liquid';
  await assert.rejects(run('agent_turn', turn('What is evaporation?')), AiUnavailable);
});

test('a lesson request becomes a checked lesson', async () => {
  answer = (_path, body) => (systemOf(body).includes('learning agent') ? decision : lesson);
  const { result } = await run(
    'agent_turn',
    turn('Create a lesson about the heart', { visualPreference: 'illustrations', allowIllustrationsOnly: true }),
  );
  assert.equal(result.definition?.title, lesson.title);
  const check = result.definition?.sections.find((s) => s.kind === 'quiz');
  assert.ok(check);
  assert.match(JSON.stringify(check), /"correctIds":\["a"\]/);
});

test('made-up keys and folders do not stop a lesson', async () => {
  const clutter = { draft: { title: 'x' }, folderId: 'none', folderScope: 'learning', query: null };
  answer = (_path, body) =>
    systemOf(body).includes('learning agent') ? { ...decision, ...clutter } : lesson;
  const { result } = await run(
    'agent_turn',
    turn('Create a lesson about the heart', {
      visualPreference: 'illustrations',
      allowIllustrationsOnly: true,
    }),
  );
  assert.equal(result.definition?.title, lesson.title);
  assert.equal(requests.filter((r) => r.body?.messages && systemOf(r.body).includes('learning agent')).length, 1);
});

test('stopping the work cancels its image', async () => {
  let cancelled = false;
  const report = new Reporter({ progress: async () => ({ cancelled }) }, 'job');
  const image = new Ai(config, report).image('A leaf');
  await new Promise((resolve) => setTimeout(resolve, 200));
  cancelled = true;
  await report.flush();
  await assert.rejects(image, JobGone);
  await report.close();
  assert.ok(requests.some((r) => r.path === '/v1/jobs/job_1/cancel'));
});

test('a made-up folder is still refused when the action uses it', async () => {
  answer = () => ({ ...decision, action: 'rename_folder', folderId: SOURCE, folderTitle: 'New' });
  await assert.rejects(run('agent_turn', turn('Rename my folder to New')), WorkError);
});

test('illustrations are WebP and belong to a section', async () => {
  answer = (_path, body) => {
    if (systemOf(body).includes('learning agent')) return decision;
    return /assignments/.test(systemOf(body)) ? 'not json' : lesson;
  };
  const { result } = await run(
    'agent_turn',
    turn('Create a lesson about the heart', {
      visualPreference: 'illustrations',
      illustrations: 'auto',
      allowIllustrationsOnly: true,
    }),
  );
  assert.ok(result.images.length > 0);
  for (const image of result.images) {
    assert.equal(Buffer.from(image.data, 'base64').subarray(8, 12).toString(), 'WEBP');
    assert.ok(result.definition!.sections.some((s) => s.id === image.sectionId));
  }
});

test('an invented citation is sent back once, then refused', async () => {
  const bad = structuredClone(lesson) as any;
  bad.sections[1].sourceRefs = [{ sourceId: SOURCE, passageId: 'made_up' }];
  let calls = 0;
  answer = () => (calls++ ? lesson : bad);
  const input = {
    request: {
      topic: 'The heart',
      audience: 'Class 9',
      durationMinutes: 30,
      instructions: '',
      sourceIds: [SOURCE],
    },
  };
  const workspace = {
    sources: [
      {
        id: SOURCE,
        title: 'Notes',
        passages: [{ id: 'page1_1', page: 1, text: 'Heart' }],
      },
    ],
  };
  const { result } = await run('plan_generate', input, workspace);
  assert.equal(calls, 2);
  assert.ok(result.definition);
  answer = () => bad;
  await assert.rejects(run('plan_generate', input, workspace), WorkError);
});

test('folder requests become operations for the web app', async () => {
  answer = () => ({
    ...decision,
    action: 'create_folder',
    topic: undefined,
    folderTitle: 'Biology',
    message: 'I will create the folder.',
  });
  const { result } = await run('agent_turn', turn('Create a folder called Biology'));
  assert.equal(result.operations.length, 1);
  assert.match(JSON.stringify(result.operations[0]), /"action":"create_folder","title":"Biology"/);
});

test('steps run after what they depend on, even in a circular plan', () => {
  const step = (id: string, ...dependsOn: string[]) =>
    ({ id, action: 'respond', dependsOn }) as Parameters<typeof ordered>[0][number];
  assert.deepEqual(
    ordered([step('b', 'a'), step('a')]).map((s) => s.id),
    ['a', 'b'],
  );
  assert.equal(ordered([step('a', 'b'), step('b', 'a')]).length, 2);
});

test('JSON is found inside fences and thoughts', () => {
  assert.equal(jsonText('<think>{no}</think>```json\n{"a":1}\n```'), '{"a":1}');
});

test('a cancelled job stops the work', async () => {
  const report = new Reporter({ progress: async () => ({ cancelled: true }) }, 'job');
  await report.flush();
  await report.close();
  assert.ok(report.signal.reason instanceof JobGone);
});

test('the job client explains a missing token and a stopped job', async () => {
  let status = 401;
  let error = 'unknown_env';
  const php = createServer((_request, response) => {
    response.statusCode = status;
    response.end(JSON.stringify({ ok: false, error }));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => php.once('listening', resolve));
  const jobs = new JobsClient({
    ...config,
    LEO_JOBS_URL: `http://127.0.0.1:${(php.address() as AddressInfo).port}/`,
  });
  await assert.rejects(jobs.claim(), (e) => e instanceof JobsError && /jobs_token/.test(e.message));
  status = 409;
  error = 'job_not_active';
  await assert.rejects(jobs.progress('x'), JobGone);
  php.close();
});
