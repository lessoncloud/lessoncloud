import type { GatewayStatement } from './db-gateway';

type Scope = { tenantId: string; id: string };
type Source = 'users' | 'learning_sources' | 'lesson_plans';

// The offline backfill only inserts missing rows. A live save locks one parent
// and rebuilds its projections from the latest committed JSON, never a stale request.
export function projections(source: Source, scope?: Scope): GatewayStatement[] {
  const batch: GatewayStatement[] = [];
  const where = scope ? 'p.tenant_id = ? AND p.id = ?' : '1=1';
  const add = (sql: string) => batch.push({ sql, params: scope ? [scope.tenantId, scope.id] : [] });
  if (scope) add(`SELECT p.id FROM ${source} p WHERE ${where} FOR UPDATE`);
  if (source === 'users') {
    add(`INSERT INTO subscriptions (user_id, plan_code, status)
      SELECT p.id, 'free', 'active' FROM users p WHERE ${where}
      AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=p.id)`);
    add(`INSERT INTO user_preferences (user_id, regional_settings, appearance, accessibility, notifications)
      SELECT p.id, JSON_EXTRACT(p.learning_profile,'$.regionalSettings'),
        JSON_EXTRACT(p.learning_profile,'$.appearance'), JSON_EXTRACT(p.learning_profile,'$.accessibility'),
        JSON_EXTRACT(p.learning_profile,'$.notifications') FROM users p WHERE ${where}
      AND NOT EXISTS (SELECT 1 FROM user_preferences u WHERE u.user_id=p.id)`);
    const balance = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p.learning_profile,'$.freeCredits')),200000)";
    add(`INSERT INTO credit_transactions (user_id,event_key,event_type,delta,balance_after)
      SELECT p.id,'initial','${scope ? 'grant' : 'opening'}',${balance},${balance}
      FROM users p WHERE ${where}
      AND NOT EXISTS (SELECT 1 FROM credit_transactions t WHERE t.user_id=p.id)`);
  } else if (source === 'lesson_plans') {
    if (scope) add(`DELETE o FROM lesson_objectives o JOIN lesson_plans p ON p.id=o.plan_id WHERE ${where}`);
    add(`INSERT INTO lesson_objectives (plan_id,position_index,objective_text,bloom_level)
      SELECT p.id, j.n-1, j.txt,
        JSON_UNQUOTE(JSON_EXTRACT(p.definition, CONCAT('$.bloomLevels[',j.n-1,']')))
      FROM lesson_plans p JOIN JSON_TABLE(p.definition,'$.objectives[*]'
        COLUMNS(n FOR ORDINALITY, txt TEXT PATH '$' ERROR ON ERROR)) j ON TRUE
      WHERE ${where} AND NOT EXISTS (SELECT 1 FROM lesson_objectives o
        WHERE o.plan_id=p.id AND o.position_index=j.n-1)`);
  } else {
    const scene = where + " AND p.storage_path='scene:json' AND JSON_EXTRACT(p.metadata,'$.scene.project') IS NOT NULL";
    add(`INSERT INTO scenes (source_id,project,view_settings,thumbnail,created_at)
      SELECT p.id, JSON_EXTRACT(p.metadata,'$.scene.project'), JSON_EXTRACT(p.metadata,'$.scene.view'),
        JSON_UNQUOTE(JSON_EXTRACT(p.metadata,'$.thumbnail')), p.created_at
      FROM learning_sources p WHERE ${scene}
      ${scope ? 'ON DUPLICATE KEY UPDATE project=VALUES(project), view_settings=VALUES(view_settings), thumbnail=VALUES(thumbnail)'
        : 'AND NOT EXISTS (SELECT 1 FROM scenes s WHERE s.source_id=p.id)'}`);
    if (scope) add(`DELETE sm FROM scene_models sm JOIN learning_sources p ON p.id=sm.scene_id WHERE ${scene}`);
    add(`INSERT INTO scene_models (scene_id,model_source_id)
      SELECT DISTINCT p.id,m.id FROM learning_sources p
      JOIN JSON_TABLE(p.metadata,'$.models[*]' COLUMNS(mid CHAR(36) PATH '$')) j ON TRUE
      JOIN learning_sources m ON m.id=j.mid COLLATE utf8mb4_unicode_ci
        AND m.tenant_id=p.tenant_id AND m.owner_id=p.owner_id AND m.storage_path='mss:glb'
      WHERE ${scene} AND NOT EXISTS (SELECT 1 FROM scene_models sm
        WHERE sm.scene_id=p.id AND sm.model_source_id=m.id)`);
  }
  return batch;
}
