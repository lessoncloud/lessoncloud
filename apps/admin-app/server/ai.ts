import 'server-only';
import { AI_PROMPTS, aiPrompt } from '@lessoncloud/db/ai-prompts';
import { promptHash } from '@lessoncloud/db/ai-prompt-store';
import type { AiCall, Build } from '@/lib/harness-requests';
import { iso, maybe, num, read, sql, str, type Row, type Value } from './db';

/** Before migration 13 the tables don't exist: every prompt uses its built-in text. */
const missingTables = (error: unknown) => /ai_prompt_(versions|active)/.test((error as Error).message);

export interface PromptVersion {
  id: string;
  version: string;
  text: string;
  source: 'code' | 'admin';
  basedOn: string | null;
  note: string | null;
  by: string | null;
  at: string | null;
}
export interface PromptInUse {
  version: string;
  /** Chosen in the portal, rather than following the code. */
  chosen: boolean;
  basedOn: string | null;
  by: string | null;
  at: string | null;
}

/** The version in use for every prompt. */
export async function promptsInUse(): Promise<{ ready: boolean; inUse: Record<string, PromptInUse> }> {
  const inUse: Record<string, PromptInUse> = Object.fromEntries(
    AI_PROMPTS.map((p) => [p.key, { version: p.version, chosen: false, basedOn: null, by: null, at: null }]),
  );
  try {
    const [rows] = await read(
      sql(`SELECT a.prompt_key, v.version, v.source, v.based_on, a.updated_at, u.full_name
           FROM ai_prompt_active a JOIN ai_prompt_versions v ON v.id = a.version_id
           LEFT JOIN users u ON u.id = a.updated_by`),
    );
    for (const r of rows)
      if (aiPrompt(str(r.prompt_key)))
        inUse[str(r.prompt_key)] = {
          version: str(r.version),
          chosen: true,
          basedOn: maybe(r.based_on) ?? str(r.version),
          by: maybe(r.full_name),
          at: iso(r.updated_at),
        };
    return { ready: true, inUse };
  } catch (error) {
    if (missingTables(error)) return { ready: false, inUse };
    throw error;
  }
}

/** Every version of one prompt, newest first. `activeId` is null while it follows the code. */
export async function promptHistory(
  key: string,
): Promise<{ ready: boolean; versions: PromptVersion[]; activeId: string | null; builtInId: string | null }> {
  const def = aiPrompt(key)!;
  const builtIn: PromptVersion = {
    id: '', version: def.version, text: def.text, source: 'code', basedOn: null, note: null, by: null, at: null,
  };
  try {
    const [rows, active] = await read(
      sql(
        `SELECT v.id, v.version, v.text_hash, v.body, v.source, v.based_on, v.note, v.created_at, u.full_name
         FROM ai_prompt_versions v LEFT JOIN users u ON u.id = v.created_by
         WHERE v.prompt_key = ? ORDER BY v.created_at DESC LIMIT 100`,
        [key],
      ),
      sql('SELECT version_id FROM ai_prompt_active WHERE prompt_key = ?', [key]),
    );
    const versions = rows.map(
      (r): PromptVersion => ({
        id: str(r.id),
        version: str(r.version),
        text: str(r.body),
        source: r.source === 'code' ? 'code' : 'admin',
        basedOn: maybe(r.based_on),
        note: maybe(r.note),
        by: maybe(r.full_name),
        at: iso(r.created_at),
      }),
    );
    const builtInId = str(rows.find((r) => r.text_hash === promptHash(def.text))?.id) || null;
    return {
      ready: true,
      versions: builtInId ? versions : [builtIn, ...versions],
      activeId: maybe(active[0]?.version_id),
      builtInId,
    };
  } catch (error) {
    if (missingTables(error)) return { ready: false, versions: [builtIn], activeId: null, builtInId: null };
    throw error;
  }
}

const parsed = (value: Value | undefined): unknown => {
  if (value === null || value === undefined || value === '') return null;
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return null;
  }
};
const time = (column: string) => `DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%s.%fZ')`;

/** What a slide or picture step was called, without the section title a teacher or Leo wrote. */
function stepName(feature: string, step: string | null, label: string | null) {
  if (!label) return null;
  if (step !== 'slides') return label; // "Quiz questions", "Question 2": fixed names.
  if (label === 'Plan the pictures') return label;
  const kind = /^(Picture|Extras|Fact check): /.exec(label)?.[1];
  return kind === 'Picture' ? 'Draw a picture' : kind === 'Extras' ? 'Add cards to slides' : kind ?? (feature === 'lesson_picture' ? 'Draw a picture' : 'Write the slides');
}

/**
 * The AI calls and lesson builds of the last 24 hours: when each ran, for which step, with which
 * prompt versions and textbook pages. What was asked or answered is never read. Titles are only
 * included for the administrator's own work, because they describe private lessons.
 */
export async function aiRequests(mine: boolean, ownerOf: () => Promise<string>) {
  const me = await ownerOf();
  const [jobs, tasks] = await read(
    sql(
      `SELECT id, tenant_id, LEFT(entity_id, 36) AS owner, SUBSTRING(entity_id, 38) AS feature, status, error,
          ${time('created_at')} AS created, ${time('started_at')} AS started, ${time('finished_at')} AS finished,
          JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.step')) AS step,
          JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.label')) AS label,
          JSON_UNQUOTE(JSON_EXTRACT(payload, '$.trace.run')) AS run,
          JSON_EXTRACT(payload, '$.prompts') AS promptIds,
          JSON_EXTRACT(payload, '$.library') AS bookSearch, JSON_EXTRACT(result, '$.books') AS booksUsed,
          CAST(JSON_EXTRACT(result, '$.usage.input') AS CHAR) AS tokensIn,
          CAST(JSON_EXTRACT(result, '$.usage.output') AS CHAR) AS tokensOut,
          CHAR_LENGTH(JSON_UNQUOTE(JSON_EXTRACT(result, '$.text'))) AS charsOut
        FROM jobs
        -- Only ids are sorted: an answer can be over a megabyte, too much for MySQL's sort buffer.
        JOIN (SELECT id AS latest FROM jobs
          WHERE entity_type = 'ai_call' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY
            ${mine ? "AND entity_id LIKE CONCAT(?, ':%')" : ''}
          ORDER BY created_at DESC LIMIT 300) recent ON recent.latest = jobs.id`,
      mine ? [me] : [],
    ),
    sql(
      `SELECT id, owner_id AS owner, status, error, progress, ${time('created_at')} AS created, ${time('updated_at')} AS updated,
          IF(owner_id = ?, LEFT(JSON_UNQUOTE(JSON_EXTRACT(input, '$.context.outline.title')), 200), NULL) AS title
        FROM learning_tasks
        WHERE kind = 'agent_turn' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY ${mine ? 'AND owner_id = ?' : ''}
        ORDER BY created_at DESC LIMIT 40`,
      mine ? [me, me] : [me],
    ),
  );
  const people = new Map<string, number>([[me, 0]]);
  const person = (r: Row) => {
    // Calls from app versions before 28 December 2026 don't say who made them.
    const owner = r.feature === '' ? str(r.tenant_id) : str(r.owner);
    if (!people.has(owner)) people.set(owner, people.size);
    return people.get(owner)!;
  };
  const count = (value: Value | undefined) => (value === null || value === undefined || value === 'null' ? null : num(value));
  const text = (value: Value | undefined) => (value === 'null' ? null : maybe(value));
  const calls = jobs.map((r): AiCall => {
    const search = parsed(r.bookSearch) as AiCall['library'] & { query?: string };
    const ids = parsed(r.promptIds);
    const step = text(r.step);
    const label = text(r.label);
    return {
      id: str(r.id),
      person: person(r),
      feature: str(r.feature),
      status: str(r.status),
      error: maybe(r.error),
      createdAt: str(r.created),
      startedAt: maybe(r.started),
      finishedAt: maybe(r.finished),
      step,
      label: str(r.owner) === me ? label : stepName(str(r.feature), step, label),
      run: text(r.run),
      tokensIn: count(r.tokensIn),
      tokensOut: count(r.tokensOut),
      charsOut: count(r.charsOut),
      library: search ? { class: search.class, board: search.board, country: search.country, subject: search.subject } : null,
      books: parsed(r.booksUsed) as AiCall['books'],
      prompts: Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : null,
    };
  });
  const builds = tasks.map((r): Build => ({
    id: str(r.id),
    person: person(r),
    title: maybe(r.title),
    status: str(r.status),
    error: maybe(r.error),
    createdAt: str(r.created),
    updatedAt: str(r.updated),
    progress: ((parsed(r.progress) ?? []) as { id: string; label: string; status: string }[]).map(({ id, label, status }) => ({ id, label, status })),
  }));
  return { calls, builds, loadedAt: Date.now() };
}
