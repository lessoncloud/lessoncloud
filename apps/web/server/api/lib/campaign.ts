import { createHmac, timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import { activityReady } from '@lessoncloud/db/activity';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';

const lifetime = 86400000;
export const codePattern = /^[0-9a-f]{24}$/;
type HeadersIn = Record<string, string | string[] | undefined>;

// An account-bound, short-lived receipt cannot sign anyone in. Never persist it in analytics.
function signature(secret: string, account: string, key: string, until: string) {
  return createHmac('sha256', secret).update(['campaign-v1', account, key, until].join('|')).digest('base64url');
}

export function verifiedCampaign(secret: string, account: string, receipt: unknown) {
  if (typeof receipt !== 'string') return;
  const match = /^([0-9a-f]{24})\.(\d{13})\.([a-zA-Z0-9_-]{43})$/.exec(receipt);
  if (!match) return;
  const [, key, until, mac] = match;
  if (Number(until) <= Date.now()) return;
  if (timingSafeEqual(Buffer.from(mac!), Buffer.from(signature(secret, account, key!, until!)))) return key;
}

export async function countCampaign(key: string, stage: 'visit' | 'signup' | 'lesson', first?: { owner: string; id: string }) {
  if (!codePattern.test(key) || !(await activityReady())) return;
  // Only campaign definitions approved in Admin can allocate a daily counter.
  await gatewayQuery([{
    sql: `INSERT INTO activity_daily_stats (day,event_name,total)
      SELECT UTC_DATE(), ?, 1 FROM DUAL WHERE EXISTS (
        SELECT 1 FROM platform_events WHERE action='platform.campaign.created' AND JSON_UNQUOTE(JSON_EXTRACT(details,'$.key'))=?
      ) ${first ? `AND ? = (SELECT id FROM lesson_plans WHERE owner_id=? ORDER BY created_at,id LIMIT 1)` : ''}
      ON DUPLICATE KEY UPDATE total=total+1`,
    params: ['utm:' + stage + ':' + key, key, ...(first ? [first.id, first.owner] : [])],
  }]);
}

export function campaignSignup(secret: string, account: string, headers: HeadersIn) {
  const key = headers['x-lc-campaign'];
  if (headers.dnt === '1' || headers['sec-gpc'] === '1' || typeof key !== 'string' || !codePattern.test(key)) return;
  const until = String(Date.now() + lifetime);
  try {
    after(() => countCampaign(key, 'signup').catch(() => console.warn('[campaign] signup count unavailable')));
    return [key, until, signature(secret, account, key, until)].join('.');
  } catch { return; }
}

export function lessonCampaign(secret: string, account: string, headers: HeadersIn) {
  if (headers.dnt === '1' || headers['sec-gpc'] === '1') return;
  return verifiedCampaign(secret, account, headers['x-lc-first']);
}

export async function firstLesson(key: string, owner: string, id: string) {
  await countCampaign(key, 'lesson', { owner, id }).catch(() => console.warn('[campaign] lesson count unavailable'));
}
