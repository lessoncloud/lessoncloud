'use server';
import { z } from 'zod';
import { plural } from '@/lib/format';
import { addCredits, messageAccount, restoreAccount, signOutAccount, suspendAccount } from './actions';
import { SOLO_CREDITS } from './approvals';
import { PAGE_SIZE } from './queries';
import { Refused, run, type Result } from './run';

const people = z.array(z.object({ id: z.string().uuid(), name: z.string().max(200) }).strict()).min(1, 'Choose at least one person.').max(PAGE_SIZE);
const text = z.string().optional();
const schema = z
  .object({ people, change: z.enum(['suspend', 'restore', 'signout', 'credits', 'message']), reason: text, amount: z.coerce.number().int().positive().optional(), note: text, title: text, body: text })
  .strict();
const DONE = { suspend: 'suspended', restore: 'restored', signout: 'signed out', credits: 'given credits', message: 'messaged' };

export interface BulkOutcome {
  problems: { name: string; why: string }[];
}

/**
 * The same change for several people. Each one goes through the action for a single account, with its
 * own rules, audit event and email, so one that is refused doesn't stop the others.
 */
export async function changeAccounts(input: unknown): Promise<Result<BulkOutcome>> {
  return run({ permission: 'accounts.manage', sensitive: true, schema }, input, async (_me, d) => {
    // Otherwise a large grant could avoid a second administrator by being spread over many people.
    if (d.change === 'credits' && (d.amount ?? 0) * d.people.length > SOLO_CREDITS)
      throw new Refused(`That is ${((d.amount ?? 0) * d.people.length).toLocaleString('en-US')} credits in all. Up to ${SOLO_CREDITS.toLocaleString('en-US')} can be given to a group at once.`);
    const one = (id: string): Promise<Result> => {
      if (d.change === 'suspend') return suspendAccount({ id, reason: d.reason });
      if (d.change === 'restore') return restoreAccount({ id, reason: d.reason });
      if (d.change === 'signout') return signOutAccount({ id });
      if (d.change === 'credits') return addCredits({ id, amount: d.amount, reason: d.reason, note: d.note });
      return messageAccount({ id, title: d.title, body: d.body });
    };
    const problems: BulkOutcome['problems'] = [];
    let waiting = 0;
    const chosen = [...new Map(d.people.map((p) => [p.id, p])).values()];
    for (let i = 0; i < chosen.length; i += 5) {
      const group = chosen.slice(i, i + 5);
      const results = await Promise.all(group.map((p) => one(p.id)));
      results.forEach((r, n) => {
        if (!r.ok) problems.push({ name: group[n]!.name, why: r.error });
        else if (r.message?.startsWith('Sent for approval')) waiting++;
      });
    }
    const done = chosen.length - problems.length - waiting;
    if (!done && !waiting) throw new Refused(`Nobody was changed. ${problems[0]!.name}: ${problems[0]!.why}`);
    return {
      message: [done && `${plural(done, 'account')} ${DONE[d.change]}.`, waiting && `${waiting} waiting for approval.`, problems.length && `${problems.length} not changed.`].filter(Boolean).join(' '),
      data: { problems },
    };
  });
}

export async function prepareAccountExport(): Promise<Result> {
  return run({ permission: 'accounts.export', sensitive: true, schema: z.undefined(), refresh: false }, undefined, async () => undefined);
}
