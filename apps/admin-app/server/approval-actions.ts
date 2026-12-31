'use server';
import { z } from 'zod';
import { approve, closeRequest } from './approvals';
import { run, type Result } from './run';

const id = z.string().uuid('That request no longer exists.');

export async function approveRequest(input: unknown): Promise<Result> {
  return run({ permission: 'approvals.decide', sensitive: true, schema: z.object({ id }).strict() }, input, async (me, data) => ({ message: await approve(me, data.id) }));
}

export async function closeApproval(input: unknown): Promise<Result> {
  const schema = z.object({ id, reason: z.string().trim().max(500).optional().default('') }).strict();
  return run({ permission: 'approvals.decide', schema }, input, async (me, data) => ({ message: await closeRequest(me, data.id, data.reason) }));
}
