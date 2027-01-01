import { gatewayQuery, type GatewayStatement } from './db-gateway';

// Migration 23 is installed manually. Cache a negative check for only a minute.
let checked = 0;
let ready = false;
export async function activityReady() {
  if (ready || Date.now() - checked < 60_000) return ready;
  const [r] = await gatewayQuery([{ sql: `SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name IN ('activity_events','activity_sessions','activity_daily_stats')` }]);
  ready = Number(r?.rows?.[0]?.[0]) === 3;
  checked = Date.now();
  return ready;
}

export async function countRegistration(event: 'signup_started' | 'signup_completed' | 'signup_failed') {
  if (!(await activityReady())) return;
  await gatewayQuery([{
    sql: `INSERT INTO activity_daily_stats (day,event_name,total) VALUES (UTC_DATE(),?,1)
          ON DUPLICATE KEY UPDATE total = total + 1`,
    params: [event],
  }]);
}

/** Only yesterday and the previous UTC day can need a recount after a delayed flush. */
export async function activityUpkeep() {
  if (!(await activityReady())) return;
  const statements: GatewayStatement[] = [
    { sql: `INSERT INTO activity_daily_stats (day,event_name,total)
            SELECT day_key, name_key, n FROM (
              SELECT DATE(created_at) day_key, event_name name_key, COUNT(*) n FROM activity_events
              WHERE created_at >= UTC_DATE() - INTERVAL 2 DAY AND created_at < UTC_DATE()
              GROUP BY DATE(created_at), event_name
            ) AS totals ON DUPLICATE KEY UPDATE total = totals.n` },
    { sql: 'DELETE FROM activity_events WHERE created_at < UTC_TIMESTAMP() - INTERVAL 90 DAY' },
    { sql: 'DELETE FROM activity_sessions WHERE last_seen < UTC_TIMESTAMP() - INTERVAL 90 DAY' },
    { sql: 'DELETE FROM activity_daily_stats WHERE day < UTC_DATE() - INTERVAL 12 MONTH' },
  ];
  await gatewayQuery(statements, { transaction: true });
}
