import type { GatewayParam } from './db-gateway';
import { projections } from './extension-sql';

// Prisma's engine runs outside the caller's async context. Match only its
// single-row prepared writes, never interpolate a bound value into SQL.
// Keep the parent and projection in one PHP gateway transaction.
export function accompanyingWrites(sql: string, params: GatewayParam[]) {
  const insert = /^INSERT INTO `(users|learning_sources|lesson_plans)` \(([^)]+)\) VALUES /i.exec(sql);
  const update = /^UPDATE `(learning_sources|lesson_plans)` SET (.+?) WHERE /i.exec(sql);
  if (!insert && !update) return [];
  const table = (insert ?? update)![1] as Parameters<typeof projections>[0];
  const columns = insert?.[2]?.replaceAll('`', '').split(/,\s*/);
  function bound(name: string) {
    if (columns) return params[columns.indexOf(name)];
    const index = sql.indexOf('`' + name + '` = ?', sql.indexOf(' WHERE '));
    return index < 0 ? undefined : params[sql.slice(0, index).split('?').length - 1];
  }
  if (table === 'learning_sources' && bound('storage_path') !== 'scene:json') return [];
  if (update && table === 'lesson_plans' && !update[2]!.includes('`definition`')) return [];
  const id = bound('id'), tenantId = bound('tenant_id');
  if (typeof id !== 'string' || typeof tenantId !== 'string' ||
      (columns && columns.length !== params.length))
    throw Error('Expected a single tenant-scoped write for ' + table);
  return projections(table, { id, tenantId });
}
