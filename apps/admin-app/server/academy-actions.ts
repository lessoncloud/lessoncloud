'use server';
import { z } from 'zod';
import { decided } from '@lessoncloud/db/academy-decisions';
import type { GatewayStatement } from '@lessoncloud/db/db-gateway';
import { plural } from '@/lib/format';
import { MAY_HOST, REWARDED } from './academy';
import type { AdminSession } from './auth';
import { APPLIED, commit, read, sql, str } from './db';
import { academyOrigin, sendTemplateEmail } from './mail';
import { Refused, run, type Result } from './run';

const id = z.string().uuid('That no longer exists.');
const onlyId = z.object({ id }).strict();
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const withReason = z.object({ id, reason }).strict();
const options = <S extends z.ZodTypeAny>(schema: S) => ({ permission: 'academy.manage' as const, sensitive: true, schema });

const LIVE = `NOT ${decided('cancelled', 'w.id')}`;
const change = (me: AdminSession, action: string, workshopId: string, details: Record<string, unknown>, where: string, params: string[], writes: (event: string) => GatewayStatement[]) =>
  commit({ actorId: me.userId, action, targetId: workshopId, details }, { from: 'academy_workshops w', where: `w.id = ? AND ${where}`, params: [workshopId, ...params] }, writes);

/** People in a workshop who are still working on it. */
const unfinished = async (workshopId: string) => {
  const [people, [w]] = await read(
    sql(`SELECT a.user_id FROM academy_progress a JOIN academy_workshops w ON w.id = a.workshop_id JOIN users u ON u.id = a.user_id AND u.status = 'active'
          WHERE a.workshop_id = ? AND a.user_id <> w.host_id AND a.certificate_id IS NULL`, [workshopId]),
    sql(`SELECT w.title, w.host_id, h.full_name FROM academy_workshops w LEFT JOIN users h ON h.id = w.host_id WHERE w.id = ?`, [workshopId]),
  );
  return { people: people.map((p) => str(p.user_id)), title: str(w?.title), hostId: str(w?.host_id), hostName: str(w?.full_name) || 'Your host' };
};
/** A few at a time, so a large workshop doesn't trip the mail service's limits. */
async function emailAll(key: string, people: string[], values: Record<string, string>) {
  for (let i = 0; i < people.length; i += 5) await Promise.all(people.slice(i, i + 5).map((userId) => sendTemplateEmail(key, { userId }, values)));
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.');
export async function editWorkshop(input: unknown): Promise<Result> {
  const schema = z
    .object({
      id,
      title: z.string().trim().min(3, 'Write a name of at least 3 characters.').max(100),
      institution: z.string().trim().min(2, 'Write the institution.').max(160),
      venue: z.string().trim().max(200),
      city: z.string().trim().min(2, 'Write the city.').max(100),
      country: z.string().trim().min(2, 'Write the country.').max(80),
      from: day,
      to: day,
      format: z.enum(['in_person', 'online', 'mixed']),
      expected: z.union([z.literal(''), z.coerce.number().int().min(1).max(5000)]),
      meeting: z.string().trim().max(300).refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), 'The meeting link must start with https://'),
    })
    .strict()
    .refine((v) => v.to >= v.from, 'The last day must be on or after the first day.');
  return run(options(schema), input, async (me, d) => {
    const done = await change(me, 'platform.workshop.edited', d.id, { title: d.title }, '1 = 1', [], (event) => [
      sql(
        `UPDATE academy_workshops SET title = ?, institution = ?, venue = ?, city = ?, country = ?, starts_on = ?, ends_on = ?, format = ?, expected_attendees = ?, meeting_link = ? WHERE id = ? AND ${APPLIED}`,
        [d.title, d.institution, d.venue || null, d.city, d.country, d.from, d.to, d.format, d.expected === '' ? null : d.expected, d.format === 'in_person' ? null : d.meeting || null, d.id, event],
      ),
    ]);
    if (!done) throw new Refused('That workshop no longer exists.');
    return { message: 'Workshop saved. Nobody was emailed about the change.' };
  });
}

export async function setJoining(input: unknown): Promise<Result> {
  return run(options(z.object({ id, open: z.boolean() }).strict()), input, async (me, d) => {
    const done = await change(me, d.open ? 'platform.workshop.joining_opened' : 'platform.workshop.joining_closed', d.id, {}, `w.accepting = ${d.open ? 0 : 1} AND ${LIVE}`, [], (event) => [
      sql(`UPDATE academy_workshops SET accepting = ${d.open ? 1 : 0} WHERE id = ? AND ${APPLIED}`, [d.id, event]),
    ]);
    if (!done) throw new Refused('Nothing changed. Reload the page to see the workshop as it is now.');
    return { message: d.open ? 'People can join with the code again.' : 'Nobody new can join. People already in it carry on.' };
  });
}

export async function releaseDayTwo(input: unknown): Promise<Result> {
  return run(options(onlyId), input, async (me, d) => {
    const done = await change(me, 'platform.workshop.day2_released', d.id, {}, `w.day_no = 1 AND ${LIVE}`, [], (event) => [
      sql(`UPDATE academy_workshops SET day_no = 2 WHERE id = ? AND ${APPLIED}`, [d.id, event]),
    ]);
    if (!done) throw new Refused('Nothing changed. Day 2 is already open, or the workshop is cancelled.');
    const w = await unfinished(d.id);
    await emailAll('workshop_day2', w.people, { workshopName: w.title, hostName: w.hostName, workshopUrl: `${academyOrigin()}/workshops` });
    return { message: `Day 2 is open for ${plural(w.people.length, 'person', 'people')}.` };
  });
}

export async function cancelWorkshop(input: unknown): Promise<Result> {
  return run(options(withReason), input, async (me, d) => {
    const w = await unfinished(d.id);
    const everyone = [...new Set([w.hostId, ...w.people])].filter(Boolean);
    const done = await change(me, 'platform.workshop.cancelled', d.id, { reason: d.reason }, LIVE, [], (event) => [
      sql(`UPDATE academy_workshops SET accepting = 0 WHERE id = ? AND ${APPLIED}`, [d.id, event]),
      sql(
        `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
         SELECT UUID(), u.tenant_id, u.id, 'workshop.cancelled', ?, UTC_TIMESTAMP(3) FROM users u JOIN academy_workshops w ON w.id = ?
          WHERE (u.id = w.host_id OR EXISTS (SELECT 1 FROM academy_progress a WHERE a.workshop_id = w.id AND a.user_id = u.id AND a.certificate_id IS NULL)) AND u.status = 'active' AND ${APPLIED}`,
        [JSON.stringify({ title: `${w.title} is cancelled`, body: d.reason }), d.id, event],
      ),
    ]);
    if (!done) throw new Refused('This workshop is already cancelled.');
    await emailAll('workshop_cancelled', everyone, { workshopName: w.title, cancelReason: d.reason });
    return { message: `Workshop cancelled. ${plural(everyone.length, 'person was', 'people were')} told.` };
  });
}

export async function reinstateWorkshop(input: unknown): Promise<Result> {
  return run(options(withReason), input, async (me, d) => {
    const done = await change(me, 'platform.workshop.reinstated', d.id, { reason: d.reason }, decided('cancelled', 'w.id'), [], () => []);
    if (!done) throw new Refused('This workshop isn’t cancelled.');
    return { message: 'The workshop is on again. Open joining if new people may still join.' };
  });
}

export async function changeHost(input: unknown): Promise<Result> {
  return run(options(z.object({ id, host: z.string().uuid('Choose a host.'), reason }).strict()), input, async (me, d) => {
    const done = await change(
      me, 'platform.workshop.host_changed', d.id, { host: d.host, reason: d.reason },
      // The reward is paid once per host, so a second host could otherwise earn it again.
      `w.host_id <> ? AND NOT ${REWARDED} AND NOT EXISTS (SELECT 1 FROM academy_progress a WHERE a.workshop_id = w.id AND a.user_id = ?) AND EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND ${MAY_HOST})`,
      [d.host, d.host, d.host],
      (event) => [sql(`UPDATE academy_workshops SET host_id = ? WHERE id = ? AND ${APPLIED}`, [d.host, d.id, event])],
    );
    if (!done) throw new Refused('Nothing changed. The person must be allowed to host and not attend this workshop, and its hosting reward must not have been paid yet.');
    return { message: 'The new host sees the workshop on their Academy page now. They weren’t emailed.' };
  });
}

// --------------------------------------------------------------- certificates

const certificate = (me: AdminSession, action: string, d: { id: string; reason: string }, where: string, writes: (event: string) => GatewayStatement[]) =>
  commit(
    { actorId: me.userId, action, targetId: d.id, details: { reason: d.reason } },
    { from: 'academy_progress a', where: `a.certificate_id = ? AND a.completed_at IS NOT NULL AND ${where}`, params: [d.id] },
    writes,
  );
const WITHDRAWN = decided('withdrawn', 'a.certificate_id');

export async function correctName(input: unknown): Promise<Result> {
  const schema = z.object({ id, name: z.string().trim().min(2, 'Write the full name.').max(120), reason }).strict();
  return run(options(schema), input, async (me, d) => {
    // The name itself stays out of the audit log, which is kept after an account is closed.
    const done = await certificate(me, 'platform.certificate.name_corrected', d, '1 = 1', (event) => [
      sql(`UPDATE academy_progress SET recipient = ? WHERE certificate_id = ? AND ${APPLIED}`, [d.name, d.id, event]),
    ]);
    if (!done) throw new Refused('That certificate no longer exists.');
    return { message: 'The certificate shows the new name. Its link stays the same.' };
  });
}

export async function withdrawCertificate(input: unknown): Promise<Result> {
  return run(options(withReason), input, async (me, d) => {
    if (!(await certificate(me, 'platform.certificate.withdrawn', d, `NOT ${WITHDRAWN}`, () => []))) throw new Refused('This certificate is already withdrawn.');
    return { message: 'Certificate withdrawn. Its public page now says it’s no longer valid.' };
  });
}

export async function restoreCertificate(input: unknown): Promise<Result> {
  return run(options(withReason), input, async (me, d) => {
    if (!(await certificate(me, 'platform.certificate.restored', d, WITHDRAWN, () => []))) throw new Refused('This certificate isn’t withdrawn.');
    return { message: 'The certificate is valid again.' };
  });
}

// ---------------------------------------------------------------------- hosts

export async function setHosting(input: unknown): Promise<Result> {
  return run(options(z.object({ id, allowed: z.boolean(), reason }).strict()), input, async (me, d) => {
    const stopped = decided('stopped', 'u.id');
    const done = await commit(
      { actorId: me.userId, action: d.allowed ? 'platform.host.allowed' : 'platform.host.stopped', targetId: d.id, details: { reason: d.reason } },
      { from: 'users u', where: `u.id = ? AND ${d.allowed ? stopped : `NOT ${stopped}`}`, params: [d.id] },
      () => [],
    );
    if (!done) throw new Refused('Nothing changed. Reload the page to see the host as they are now.');
    return { message: d.allowed ? 'They can host workshops again.' : 'They can’t host workshops any more.' };
  });
}
