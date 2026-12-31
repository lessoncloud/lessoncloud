'use server';
import { z } from 'zod';
import { plural } from '@/lib/format';
import { currentTeam, REVIEW_DAYS, teamFingerprint } from './audit';
import { eventStatement, read } from './db';
import { Refused, run, type Result } from './run';

/** Keeps a dated record that an administrator checked who can open the portal, and who that was. */
export async function reviewAccess(input: unknown): Promise<Result> {
  return run({ permission: 'team.manage', sensitive: true, schema: z.object({ seen: z.string().max(20_000) }).strict() }, input, async (me, data) => {
    const people = await currentTeam();
    if (teamFingerprint(people) !== data.seen) throw new Refused('The team changed since you opened this page. Reload it, then check the list again.');
    await read(eventStatement({ actorId: me.userId, action: 'platform.access.reviewed', details: { people } }));
    return { message: `Review recorded for ${plural(people.length, 'person', 'people')}. The next one is due in ${REVIEW_DAYS} days.` };
  });
}
