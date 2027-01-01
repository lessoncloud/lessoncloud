'use server';
import { z } from 'zod';
import { campaignKey, campaignLink, destinations, slug } from '@lessoncloud/db/campaign';
import { commit } from './db';
import { run, Refused } from './run';
import { env } from './env';

const tag = z.string().trim().toLowerCase().regex(slug, 'Use 1–48 lowercase letters, numbers, underscores or hyphens.');
const optional = tag.or(z.literal(''));
const schema = z.object({
  path: z.enum(destinations), campaign: tag, source: tag, medium: tag, term: optional, content: optional,
}).strict();

export async function createCampaign(input: unknown) {
  return run({ permission: 'campaigns.manage', schema }, input, async (me, tags) => {
    const key = await campaignKey(new URL(campaignLink(env().webOrigin, tags)));
    if (!key) throw new Refused('Check the campaign tags.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.campaign.created', details: { key, ...tags } },
      { from: 'DUAL', where: `NOT EXISTS (SELECT 1 FROM platform_events e WHERE e.action='platform.campaign.created'
        AND JSON_UNQUOTE(JSON_EXTRACT(e.details,'$.key'))=?)`, params: [key] },
      () => [],
    );
    if (!done) throw new Refused('This link already exists. Copy it from the table.');
    return { message: 'Campaign link created.' };
  });
}
