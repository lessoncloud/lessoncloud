/**
 * Sends one of the platform's template emails (`@lessoncloud/db/email-templates`), with any wording
 * an admin changed in the admin app. Best effort unless `strict`: a failed email is logged and the
 * request carries on, because none of these emails is the only place the information lives —
 * except the one-time codes, which are sent strictly.
 */
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { emailEnabled, emailTemplate, firstNameOf, renderEmail } from '@lessoncloud/db/email-templates';
import { emailOverrides } from '@lessoncloud/db/email-template-store';
import type { ApiEnv } from '../env';
import { ServiceUnavailableError } from './errors';
import { createMailer, type Mailer } from './mail';

/** The env fields email needs, which are read straight from the process when no ApiEnv is at hand. */
export type EmailEnv = Pick<
  ApiEnv,
  | 'PUBLIC_WEB_ORIGIN'
  | 'Microsoft_Graph_API_Tenant_ID'
  | 'Microsoft_Graph_API_Client_ID'
  | 'Microsoft_Graph_API_Client_Secret'
  | 'Microsoft_Graph_API_Platform_EMAIL'
  | 'Microsoft_Graph_API_SUPPORT_EMAIL'
>;

export function processEmailEnv(): EmailEnv {
  return process.env as unknown as EmailEnv;
}

type Recipient = { email: string; name?: string | null } | { userId: string };

export function appOrigin(env: Pick<EmailEnv, 'PUBLIC_WEB_ORIGIN'>): string {
  const origin = env.PUBLIC_WEB_ORIGIN;
  if (!origin || origin === 'https://localhost')
    return process.env.NODE_ENV === 'production' ? 'https://lessoncloud.app' : 'http://localhost:3000';
  return origin.replace(/\/$/, '');
}

export function academyOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_ACADEMY_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? 'https://academy.lessoncloud.app' : 'http://localhost:3100')
  ).replace(/\/$/, '');
}

async function resolve(to: Recipient): Promise<{ email: string; name: string | null } | null> {
  if ('email' in to) return { email: to.email, name: to.name ?? null };
  const [found] = await gatewayQuery([
    { sql: "SELECT email,full_name FROM users WHERE id=? AND status='active'", params: [to.userId] },
  ]);
  const [email, name] = (found?.rows?.[0] ?? []) as (string | null)[];
  return email ? { email, name: name ?? null } : null;
}

/** Whether email can be sent at all, to skip lookups that only feed an email. */
export function canEmail(env: EmailEnv): boolean {
  return createMailer(env).configured;
}

export async function sendTemplateEmail(
  env: EmailEnv,
  key: string,
  to: Recipient,
  values: Record<string, string | number | null | undefined> = {},
  options: { strict?: boolean; mailer?: Mailer } = {},
): Promise<boolean> {
  const def = emailTemplate(key);
  if (!def) throw new Error(`Unknown email template: ${key}`);
  const mailer = options.mailer ?? createMailer(env);
  try {
    if (!mailer.configured) {
      if (options.strict) throw new ServiceUnavailableError('Email is not configured', 'MAIL_NOT_CONFIGURED');
      return false;
    }
    const override = (await emailOverrides()).get(key) ?? null;
    if (!emailEnabled(def, override)) return false;
    const person = await resolve(to);
    if (!person) return false;
    const origin = appOrigin(env);
    const filled: Record<string, string> = {
      firstName: firstNameOf(person.name),
      appUrl: origin,
      academyUrl: academyOrigin(),
    };
    for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined) filled[k] = String(v);
    const message = renderEmail(def, filled, { override, origin });
    await mailer.send({ to: person.email, ...message });
    return true;
  } catch (error) {
    if (options.strict) throw error;
    console.warn(`[email] ${key} not sent`, (error as Error).message);
    return false;
  }
}
