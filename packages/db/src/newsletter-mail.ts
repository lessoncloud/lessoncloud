/**
 * Sends one newsletter through Microsoft Graph. Unlike the service emails it goes as a complete MIME
 * message, because Graph's JSON format can't carry the List-Unsubscribe header. Mail apps use it for
 * their own Unsubscribe button, which here opens the person's notification settings.
 */
import { randomUUID } from 'node:crypto';

export interface NewsletterMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Where a signed-in person changes their choice. */
  manageUrl: string;
}
/** Graph said, before accepting it, that it wants no more mail for now: nothing was sent. */
export class MailBusy extends Error {}

const settings = () => ({
  tenant: process.env.Microsoft_Graph_API_Tenant_ID,
  clientId: process.env.Microsoft_Graph_API_Client_ID,
  secret: process.env.Microsoft_Graph_API_Client_Secret,
  from: process.env.Microsoft_Graph_API_Platform_EMAIL,
  replyTo: process.env.Microsoft_Graph_API_SUPPORT_EMAIL,
});
export const newsletterMailConfigured = () => {
  const s = settings();
  return Boolean(s.tenant && s.clientId && s.secret && s.from);
};

const b64 = (value: string) => Buffer.from(value, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
/** Encoded words may hold at most 75 characters each, and must not cut a letter in half. */
export function encodeHeader(value: string): string {
  const words: string[] = [];
  let part = '';
  for (const char of oneLine(value)) {
    if (Buffer.byteLength(part + char) > 42) {
      words.push(part);
      part = '';
    }
    part += char;
  }
  return [...words, part].map((w) => `=?UTF-8?B?${Buffer.from(w).toString('base64')}?=`).join('\r\n ');
}

export function mimeMessage(m: NewsletterMessage, from: string, replyTo?: string): string {
  const edge = `lc_${randomUUID().replaceAll('-', '')}`;
  const part = (type: string, body: string) => `--${edge}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(body)}\r\n`;
  return [
    `From: LessonCloud <${oneLine(from)}>`,
    `To: <${oneLine(m.to)}>`,
    ...(replyTo ? [`Reply-To: <${oneLine(replyTo)}>`] : []),
    `Subject: ${encodeHeader(m.subject)}`,
    `List-Unsubscribe: <${oneLine(m.manageUrl)}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${edge}"`,
    '',
    `${part('text/plain', m.text)}${part('text/html', m.html)}--${edge}--`,
    '',
  ].join('\r\n');
}

export type SendNewsletter = (message: NewsletterMessage) => Promise<void>;

/** Signs in to Graph first, so a sign-in problem is met before anyone's copy is recorded. */
export async function openNewsletterMail(): Promise<SendNewsletter> {
  const s = settings();
  if (!newsletterMailConfigured()) throw new Error('Email isn’t set up (Microsoft_Graph_API_* settings).');
  const answer = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(s.tenant!)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: s.clientId!, client_secret: s.secret!, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!answer.ok) throw new Error(`The email service refused to sign in (${answer.status}).`);
  const { access_token: token } = (await answer.json()) as { access_token: string };
  return async (message) => {
    const sent = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(s.from!)}/sendMail`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'text/plain' },
      body: Buffer.from(mimeMessage(message, s.from!, s.replyTo)).toString('base64'),
      signal: AbortSignal.timeout(20_000),
    });
    if (sent.status === 429) throw new MailBusy('The email service asked us to wait.');
    if (!sent.ok) throw new Error(`refused:${sent.status}`);
  };
}
