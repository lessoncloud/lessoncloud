import 'server-only';
import { emailEnabled, emailTemplate, firstNameOf, renderEmail } from '@lessoncloud/db/email-templates';
import { emailOverrides, forgetEmailOverrides } from '@lessoncloud/db/email-template-store';
import { raiseAlert, type AlertKind } from '@lessoncloud/db/team-alerts';
import { read, sql, str } from './db';
import { env } from './env';

/**
 * Sends a template email from the admin app (e.g. a Pioneer decision) through Microsoft Graph,
 * with the same settings as the web app. Best effort: without the Microsoft_Graph_API_* settings,
 * or if Graph refuses, nothing is sent and the action still succeeds — the person also gets an
 * in-app notification.
 */
const graph = () => ({
  tenant: process.env.Microsoft_Graph_API_Tenant_ID,
  clientId: process.env.Microsoft_Graph_API_Client_ID,
  secret: process.env.Microsoft_Graph_API_Client_Secret,
  from: process.env.Microsoft_Graph_API_Platform_EMAIL,
  replyTo: process.env.Microsoft_Graph_API_SUPPORT_EMAIL,
});

export const mailConfigured = () => {
  const g = graph();
  return Boolean(g.tenant && g.clientId && g.secret && g.from);
};

async function send(to: string, message: { subject: string; html: string }) {
  const g = graph();
  const token = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(g.tenant!)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: g.clientId!,
      client_secret: g.secret!,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!token.ok) throw new Error(`Graph sign-in ${token.status}`);
  const { access_token } = (await token.json()) as { access_token: string };
  const sent = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(g.from!)}/sendMail`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: message.subject,
        body: { contentType: 'HTML', content: message.html },
        toRecipients: [{ emailAddress: { address: to } }],
        ...(g.replyTo ? { replyTo: [{ emailAddress: { address: g.replyTo } }] } : {}),
      },
      saveToSentItems: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!sent.ok) throw new Error(`Graph send ${sent.status}`);
}

export async function sendTemplateEmail(
  key: string,
  to: { userId: string } | { email: string; name?: string | null },
  values: Record<string, string | number | null | undefined> = {},
  options: { ignoreSwitch?: boolean } = {},
): Promise<boolean> {
  const def = emailTemplate(key);
  if (!def || !mailConfigured()) return false;
  try {
    const override = (await emailOverrides()).get(key) ?? null;
    if (!options.ignoreSwitch && !emailEnabled(def, override)) return false;
    let email = 'email' in to ? to.email : '';
    let name = 'email' in to ? (to.name ?? null) : null;
    if ('userId' in to) {
      const [rows] = await read(sql(`SELECT email, full_name FROM users WHERE id = ? AND status = 'active'`, [to.userId]));
      email = str(rows?.[0]?.email);
      name = str(rows?.[0]?.full_name) || null;
    }
    if (!email) return false;
    const origin = env().webOrigin;
    const filled: Record<string, string> = { firstName: firstNameOf(name), appUrl: origin, academyUrl: academyOrigin() };
    for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined) filled[k] = String(v);
    await send(email, renderEmail(def, filled, { override, origin }));
    return true;
  } catch (error) {
    console.warn(`[admin] email ${key} not sent`, (error as Error).message);
    return false;
  }
}

export function academyOrigin() {
  return (
    process.env.NEXT_PUBLIC_ACADEMY_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? 'https://academy.lessoncloud.app' : 'http://localhost:3100')
  ).replace(/\/$/, '');
}

/** Emails every administrator about a problem the portal met. Never throws. */
export const alertTeam = (kind: AlertKind, detail?: string) => raiseAlert(kind, (to, values) => sendTemplateEmail('team_alert', { email: to.email, name: to.name }, values), { detail, adminOrigin: env().origin });

export { forgetEmailOverrides };
