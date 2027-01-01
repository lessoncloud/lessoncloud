import 'server-only';
import { frictionSignals } from '../lib/friction';
import { activityReady } from '@lessoncloud/db/activity';
import { PEOPLE, TEACHERS, PERIODS } from './analytics';
import { isoOf, num, read, sql, str } from './db';
import { param, type Search } from './queries';

export const label = (name: string) => name.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()).replace(/\bpdf\b/i, 'PDF').replace(/\bai\b/i, 'AI');

export async function productActivity(search: Search) {
  const days = PERIODS.find((n) => n === Number(param(search, 'days'))) ?? 30;
  if (!(await activityReady())) return null;
  const start = `UTC_DATE() - INTERVAL ${days - 1} DAY`;
  const [[visits], features, [signup], [activation], [ai], [pdf], [builds], [credits]] = await read(
    sql(`SELECT COUNT(DISTINCT IF(v.last_seen >= UTC_DATE(), u.id, NULL)) AS today,
          COUNT(DISTINCT IF(v.last_seen >= UTC_DATE() - INTERVAL 6 DAY, u.id, NULL)) AS weekly,
          COUNT(DISTINCT IF(v.last_seen >= UTC_DATE() - INTERVAL 29 DAY, u.id, NULL)) AS monthly,
          COUNT(DISTINCT IF(v.last_seen >= UTC_TIMESTAMP() - INTERVAL 5 MINUTE, u.id, NULL)) AS online,
          COUNT(DISTINCT IF(v.last_seen >= ${start},u.id,NULL)) AS people,
          SUM(v.last_seen >= ${start}) AS visits, AVG(IF(v.last_seen >= ${start},v.active_seconds,NULL)) AS seconds
         FROM activity_sessions v JOIN users u ON u.id=v.user_id WHERE v.last_seen >= UTC_DATE() - INTERVAL ${Math.max(days,30)-1} DAY AND ${TEACHERS}`),
    sql(`SELECT e.event_name, COUNT(*) AS n, COUNT(DISTINCT e.user_id) AS people
         FROM activity_events e JOIN users u ON u.id=e.user_id WHERE e.created_at >= ${start} AND ${TEACHERS}
         GROUP BY e.event_name ORDER BY n DESC, e.event_name`),
    sql(`SELECT SUM(IF(event_name='signup_started',total,0)) AS starts, SUM(IF(event_name='signup_completed',total,0)) AS completed, SUM(IF(event_name='signup_failed',total,0)) AS failed
         FROM activity_daily_stats WHERE day >= ${start}`),
    sql(`SELECT SUM(u.created_at >= ${start} AND u.created_at <= UTC_TIMESTAMP(3) - INTERVAL 24 HOUR) AS eligible,
          SUM(u.created_at >= ${start} AND u.created_at <= UTC_TIMESTAMP(3) - INTERVAL 24 HOUR
              AND EXISTS(SELECT 1 FROM lesson_plans l WHERE l.owner_id=u.id
               AND l.created_at BETWEEN u.created_at AND u.created_at + INTERVAL 24 HOUR)) AS activated,
          SUM(u.created_at < UTC_DATE() - INTERVAL 7 DAY) AS mature,
          SUM(u.created_at < UTC_DATE() - INTERVAL 7 DAY AND
              EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=u.id
                  AND s.created_at >= u.created_at + INTERVAL 1 DAY AND s.created_at < u.created_at + INTERVAL 7 DAY)) AS returned
         FROM users u WHERE u.created_at >= ${start} - INTERVAL 7 DAY AND ${TEACHERS}`),
    sql(`SELECT COUNT(*) AS n, SUM(j.status='completed') AS succeeded, SUM(j.status='failed') AS failed,
          AVG(IF(j.finished_at IS NULL,NULL,TIMESTAMPDIFF(MICROSECOND,j.created_at,j.finished_at)/1000000)) AS seconds
         FROM jobs j JOIN users u ON u.id=LEFT(j.entity_id,36) WHERE j.entity_type='ai_call' AND j.created_at >= ${start} AND ${PEOPLE}`),
    sql(`SELECT COUNT(*) AS n, SUM(f.status='ready' AND JSON_LENGTH(f.passages)>0) AS succeeded,
          SUM(f.status='failed' OR (f.status='ready' AND JSON_LENGTH(f.passages)=0)) AS failed
         FROM learning_sources f JOIN users u ON u.id=f.owner_id WHERE f.mime='application/pdf' AND f.created_at >= ${start} AND ${PEOPLE}`),
    sql(`SELECT COUNT(*) AS n, SUM(t.status='completed') AS succeeded, SUM(t.status='failed') AS failed
         FROM learning_tasks t JOIN users u ON u.id=t.owner_id WHERE t.kind='agent_turn' AND t.created_at >= ${start} AND ${PEOPLE}`),
    sql(`SELECT -SUM(t.delta) AS used FROM credit_transactions t JOIN users u ON u.id=t.user_id
         WHERE t.created_at >= ${start} AND (t.event_type='usage' OR t.event_key LIKE 'refund:%') AND ${PEOPLE}`),
  );
  return {
    days, today: num(visits?.today), weekly: num(visits?.weekly), monthly: num(visits?.monthly),
    starts: num(signup?.starts), online: num(visits?.online), people: num(visits?.people), visits: num(visits?.visits),
    seconds: Math.round(num(visits?.seconds)), eligible: num(activation?.eligible), activated: num(activation?.activated),
    mature: num(activation?.mature), returned: num(activation?.returned),
    features: features.map((row) => ({ name: label(str(row.event_name)), people: num(row.people), count: num(row.n) })),
    aiSeconds: ai?.seconds == null ? null : num(ai.seconds).toFixed(1), credits: num(credits?.used),
    outcomes: [
      { name: 'Signup submissions', total: num(signup?.completed) + num(signup?.failed), success: num(signup?.completed), failed: num(signup?.failed) },
      ...([['PDF uploads', pdf], ['AI calls', ai], ['Lesson builds and revisions', builds]] as const).map(([name,row]) =>
        ({ name, total: num(row?.n), success: num(row?.succeeded), failed: num(row?.failed) })),
    ],
  };
}

/** Account page already verifies accounts.read and records the view. The caller also checks analytics.read. */
export async function accountActivity(id: string) {
  if (!(await activityReady())) return [];
  const parts = [
    ['created_at', 'event_name', 'activity_events', 'user_id=?'],
    ['started_at', "'visit_started'", 'activity_sessions', 'user_id=?'],
    ['created_at', "'pdf_uploaded'", 'learning_sources', "owner_id=? AND mime='application/pdf'"],
    ['t.updated_at', "CONCAT('pdf_extraction_',t.status)",
      "learning_tasks t JOIN learning_sources f ON f.id=JSON_UNQUOTE(JSON_EXTRACT(t.input,'$.sourceId')) AND f.owner_id=t.owner_id",
      "t.owner_id=? AND t.kind='extract' AND f.mime='application/pdf' AND t.status IN ('completed','failed')"],
    ['created_at', "'lesson_saved'", 'lesson_plans', 'owner_id=?'],
    ['created_at', "'lesson_released'", 'lesson_plan_releases', 'owner_id=?'],
    ['created_at', "'lesson_task_started'", 'learning_tasks', "owner_id=? AND kind='agent_turn'"],
    ['updated_at', "CONCAT('lesson_task_',status)", 'learning_tasks', "owner_id=? AND kind='agent_turn' AND status IN ('completed','failed')"],
    ['finished_at', "'ai_call_failed'", 'jobs', "entity_id LIKE CONCAT(?,':%') AND entity_type='ai_call' AND status='failed'"],
  ] as const;
  const query = parts.map(([time, name, from, where]) =>
    `(SELECT ${time} AS at_time, ${name} AS name FROM ${from} WHERE ${where}
      AND ${time} >= UTC_TIMESTAMP() - INTERVAL 90 DAY ORDER BY 1 DESC LIMIT 40)`
  ).join(' UNION ALL ');
  const [rows] = await read(sql(query + ' ORDER BY 1 DESC LIMIT 40', parts.map(() => id)));
  return rows.map((r) => ({ name: label(str(r.name)), at: isoOf(r.at_time) }));
}

/** Complete UTC days avoid overlapping checks when cron starts late. */
export async function dailyFriction() {
  if (!(await activityReady())) return [];
  const yesterday = (column: string) => `${column} >= UTC_DATE() - INTERVAL 1 DAY AND ${column} < UTC_DATE()`;
  const [[row]] = await read(sql(`SELECT
    (SELECT SUM(total) FROM activity_daily_stats WHERE day=UTC_DATE()-INTERVAL 1 DAY AND event_name='signup_failed') AS signup,
    (SELECT COUNT(DISTINCT f.owner_id) FROM learning_sources f JOIN users u ON u.id=f.owner_id
      WHERE ${yesterday('f.created_at')} AND ${PEOPLE} AND f.mime='application/pdf'
      AND (f.status='failed' OR (f.status='ready' AND COALESCE(JSON_LENGTH(f.passages),0)=0))) AS pdf,
    (SELECT COUNT(DISTINCT t.owner_id) FROM learning_tasks t JOIN users u ON u.id=t.owner_id
      WHERE ${yesterday('t.updated_at')} AND ${PEOPLE} AND t.kind='agent_turn' AND t.status='failed') AS build,
    (SELECT COUNT(DISTINCT e.user_id) FROM activity_events e JOIN users u ON u.id=e.user_id
      WHERE ${yesterday('e.created_at')} AND ${TEACHERS} AND e.event_name='grade_with_files') AS grade,
    (SELECT COUNT(DISTINCT e.user_id) FROM activity_events e JOIN users u ON u.id=e.user_id
      WHERE e.created_at >= UTC_DATE()-INTERVAL 2 DAY AND e.created_at < UTC_DATE()-INTERVAL 1 DAY
      AND ${TEACHERS} AND e.event_name='lesson_requested'
      AND NOT EXISTS (SELECT 1 FROM lesson_plans l WHERE l.owner_id=e.user_id
        AND l.created_at BETWEEN e.created_at AND e.created_at + INTERVAL 24 HOUR)) AS unfinished`));
  return frictionSignals(Object.fromEntries(Object.entries(row ?? {}).map(([k,v]) => [k, Number(v)])));
}

export async function acquisition(days: number) {
  if (!PERIODS.some(n => n === days)) throw new Error('Invalid period');
  const [rows] = await read(sql(`SELECT event_name, SUM(total) AS n FROM activity_daily_stats
    WHERE day >= UTC_DATE() - INTERVAL ${days-1} DAY AND event_name LIKE 'public:%'
    GROUP BY event_name ORDER BY n DESC, event_name`));
  return ['page','source','channel','device','browser'].map(group => ({
    group, items: rows.filter(r => str(r.event_name).startsWith('public:'+group+':'))
      .map(r => ({ name: label(str(r.event_name).slice(('public:'+group+':').length)), total: num(r.n) })),
  }));
}
