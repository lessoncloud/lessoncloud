import { loadRootEnv } from '@lessoncloud/db/env';
import { gatewayConfigFromEnv, gatewayQuery, rowsToObjects } from '@lessoncloud/db/db-gateway';
import { projections } from '../packages/db/src/extension-sql';
import { CATEGORIES } from '../packages/types/src/dto/lesson-categories';

loadRootEnv({ override: false });
const { env } = gatewayConfigFromEnv();
const apply = process.argv.includes('--apply-' + env);
const checks = [
  `SELECT c.id, s.id AS sub FROM lesson_categories c JOIN lesson_subcategories s ON s.category_id=c.id`,
  `SELECT COUNT(*) AS invalid FROM users WHERE JSON_EXTRACT(learning_profile,'$.freeCredits') IS NOT NULL
    AND (JSON_TYPE(JSON_EXTRACT(learning_profile,'$.freeCredits')) <> 'INTEGER'
      OR JSON_EXTRACT(learning_profile,'$.freeCredits') NOT BETWEEN 0 AND 200000)`,
  `SELECT COUNT(*) AS invalid FROM lesson_plans p JOIN JSON_TABLE(p.definition,'$.objectives[*]'
    COLUMNS(txt TEXT PATH '$' ERROR ON ERROR)) j ON TRUE WHERE j.txt IS NULL OR CHAR_LENGTH(j.txt)>300`,
];
const [taxonomy, ...preflight] = await gatewayQuery(checks.map(sql => ({sql})));
const pairs = new Set(taxonomy!.rows!.map(row => row.join('/')));
if (CATEGORIES.some(c => c.subcategories.some(s => !pairs.has(c.id+'/'+s.id))) ||
    preflight.some(r => Number(r.rows![0]![0]) !== 0)) throw Error('Check taxonomy, credits and objective lengths before migrating');
const batch = [...projections('users'), ...projections('lesson_plans'), ...projections('learning_sources')];
console.log(env, apply ? 'Applying missing rows' : 'Read-only check');
if (apply) {
  const results = await gatewayQuery(batch, { transaction: true });
  console.log('Inserted', results.map(r => r.affectedRows));
}
const verify = [
  `SELECT COUNT(*) AS accounts, COUNT(s.user_id) AS subscriptions, COUNT(u.user_id) AS preferences,
    COUNT(t.id) AS balances, SUM(NOT (u.regional_settings <=> JSON_EXTRACT(p.learning_profile,'$.regionalSettings'))) AS region_differences,
    SUM(t.balance_after <> COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p.learning_profile,'$.freeCredits')),200000)) AS balance_differences
    FROM users p LEFT JOIN subscriptions s ON s.user_id=p.id LEFT JOIN user_preferences u ON u.user_id=p.id
    LEFT JOIN credit_transactions t ON t.id=(SELECT MAX(id) FROM credit_transactions WHERE user_id=p.id)`,
  `SELECT COUNT(*) AS objectives, COUNT(o.plan_id) AS migrated,
    SUM(NOT (BINARY o.objective_text <=> BINARY j.txt) OR NOT (BINARY o.bloom_level <=>
      BINARY JSON_UNQUOTE(JSON_EXTRACT(p.definition,CONCAT('$.bloomLevels[',j.n-1,']'))))) AS differences
    FROM lesson_plans p JOIN JSON_TABLE(p.definition,'$.objectives[*]' COLUMNS(n FOR ORDINALITY, txt TEXT PATH '$')) j ON TRUE
    LEFT JOIN lesson_objectives o ON o.plan_id=p.id AND o.position_index=j.n-1`,
  `SELECT COUNT(*) AS scenes, COUNT(s.source_id) AS migrated,
    SUM(NOT (s.project <=> JSON_EXTRACT(p.metadata,'$.scene.project')) OR
        NOT (s.view_settings <=> JSON_EXTRACT(p.metadata,'$.scene.view')) OR
        NOT (BINARY s.thumbnail <=> BINARY JSON_UNQUOTE(JSON_EXTRACT(p.metadata,'$.thumbnail')))) AS differences
    FROM learning_sources p LEFT JOIN scenes s ON s.source_id=p.id WHERE p.storage_path='scene:json'`,
  `SELECT COUNT(*) AS links, COUNT(sm.model_source_id) AS migrated FROM learning_sources p
    JOIN JSON_TABLE(p.metadata,'$.models[*]' COLUMNS(mid CHAR(36) PATH '$')) j ON TRUE
    LEFT JOIN scene_models sm ON sm.scene_id=p.id AND sm.model_source_id=j.mid COLLATE utf8mb4_unicode_ci
    WHERE p.storage_path='scene:json'`,
];
for (const r of await gatewayQuery(verify.map(sql => ({sql})))) console.log(rowsToObjects(r)[0]);
