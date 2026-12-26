import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  gatewayQuery,
  rowsToObjects,
  type GatewayParam,
  type GatewayStatement,
} from '@lessoncloud/db/db-gateway';

/**
 * Every call to the MySQL gateway is one HTTPS round trip, so a page sends all its reads together
 * and a change sends its writes and its audit event as one real transaction. (Prisma's
 * transactions over the gateway commit each statement on its own, which is not enough here.)
 */
export type Value = string | number | null;
export type Row = Record<string, Value>;

export const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });

/** One row list per statement, in order. Typed as a tuple so results can be destructured. */
type Lists = [Row[], Row[], Row[], Row[], Row[], Row[], Row[], Row[]];

export async function read(...statements: GatewayStatement[]): Promise<Lists> {
  return (await gatewayQuery(statements)).map((result) => rowsToObjects<Row>(result)) as Lists;
}

export async function transaction(statements: GatewayStatement[]) {
  return gatewayQuery(statements, { transaction: true });
}

export const num = (value: Value | undefined) => Number(value ?? 0);
export const str = (value: Value | undefined) => (value === null || value === undefined ? '' : String(value));
export const maybe = (value: Value | undefined) =>
  value === null || value === undefined || value === '' ? null : String(value);
/** MySQL UTC DATETIME → ISO. */
export const iso = (value: Value | undefined) =>
  value ? new Date(`${String(value).replace(' ', 'T')}Z`).toISOString() : null;
export const isoOf = (value: Value | undefined) => iso(value) ?? new Date(0).toISOString();
/** JS date → MySQL UTC DATETIME(3). */
export const stamp = (date: Date) => date.toISOString().slice(0, 23).replace('T', ' ');
export const like = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

export function json(value: Value | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export interface EventInput {
  actorId: string;
  action: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}

const EVENT = 'INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)';

export const eventStatement = (event: EventInput, id: string = randomUUID()) =>
  sql(`${EVENT} VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`, [
    id,
    event.actorId,
    event.action,
    event.targetId ?? null,
    JSON.stringify(event.details ?? {}),
  ]);

/** Put this in the WHERE of every change passed to `commit`, with the event id as its parameter. */
export const APPLIED = 'EXISTS (SELECT 1 FROM platform_events applied WHERE applied.id = ?)';

/**
 * Makes a change and its audit event together or not at all.
 *
 * The event is written first, and only if `guard` still matches a row inside the transaction; each
 * change then requires that event. So a rule such as "never remove the last administrator" holds
 * even when two administrators act at the same moment, and nothing changes without a record.
 */
export async function commit(
  event: EventInput,
  guard: { from: string; where: string; params: GatewayParam[] },
  changes: (eventId: string) => GatewayStatement[],
): Promise<boolean> {
  const id = randomUUID();
  const [first] = await transaction([
    sql(
      `${EVENT} SELECT ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM ${guard.from} WHERE ${guard.where} LIMIT 1`,
      [
        id,
        event.actorId,
        event.action,
        event.targetId ?? null,
        JSON.stringify(event.details ?? {}),
        ...guard.params,
      ],
    ),
    ...changes(id),
  ]);
  return (first?.affectedRows ?? 0) > 0;
}

/** A line in the workspace's own audit trail, so its administrators see what the platform did. */
export const workspaceAudit = (
  eventId: string,
  entry: { tenantId: string; action: string; entityType: string; entityId: string; after?: unknown },
) =>
  sql(
    `INSERT INTO audit_logs (id, tenant_id, actor_label, action, entity_type, entity_id, after_state, created_at)
     SELECT UUID(), ?, 'LessonCloud platform team', ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
    [entry.tenantId, entry.action, entry.entityType, entry.entityId, JSON.stringify(entry.after ?? {}), eventId],
  );
