import 'server-only';
import { campaignLink, type Tags } from '@lessoncloud/db/campaign';
import { activityReady } from '@lessoncloud/db/activity';
import { PERIODS } from './analytics';
import { read, sql, num, str } from './db';
import { env } from './env';
import { param, type Search } from './queries';

export async function campaigns(search: Search) {
  const days = PERIODS.find(n => n === Number(param(search, 'days'))) ?? 30;
  if (!(await activityReady())) return null;
  const [links, counts] = await read(
    sql("SELECT details FROM platform_events WHERE action='platform.campaign.created' ORDER BY created_at DESC"),
    sql(`SELECT event_name, SUM(total) AS n FROM activity_daily_stats
      WHERE event_name LIKE 'utm:%' AND day >= UTC_DATE() - INTERVAL ${days-1} DAY GROUP BY event_name`),
  );
  const totals = new Map(counts.map(r => [str(r.event_name), num(r.n)]));
  const unique = new Map<string, Tags>();
  for (const row of links) {
    const tags = (typeof row.details === 'string' ? JSON.parse(row.details) : row.details) as Tags & { key: string };
    unique.set(tags.key, tags);
  }
  return { days, rows: Array.from(unique, ([key, tags]) => ({
    ...tags, key, url: campaignLink(env().webOrigin, tags), visits: totals.get('utm:visit:' + key) ?? 0,
    signups: totals.get('utm:signup:' + key) ?? 0, lessons: totals.get('utm:lesson:' + key) ?? 0,
  })) };
}
