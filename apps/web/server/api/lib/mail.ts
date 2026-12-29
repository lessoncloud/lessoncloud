/**
 * Outgoing email through Microsoft Graph (client-credentials flow).
 *
 * The Entra app needs the *application* permission Mail.Send, with admin consent, and should be
 * limited to the platform mailbox by an Exchange application access policy.
 */
import type { ApiEnv } from '../env';
import { ServiceUnavailableError } from './errors';

type MailEnv = Pick<
  ApiEnv,
  | 'Microsoft_Graph_API_Tenant_ID'
  | 'Microsoft_Graph_API_Client_ID'
  | 'Microsoft_Graph_API_Client_Secret'
  | 'Microsoft_Graph_API_Platform_EMAIL'
  | 'Microsoft_Graph_API_SUPPORT_EMAIL'
>;

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface Mailer {
  readonly configured: boolean;
  send(message: MailMessage): Promise<void>;
}

const TIMEOUT_MS = 15_000;

export function createMailer(env: MailEnv): Mailer {
  const tenant = env.Microsoft_Graph_API_Tenant_ID;
  const clientId = env.Microsoft_Graph_API_Client_ID;
  const secret = env.Microsoft_Graph_API_Client_Secret;
  const from = env.Microsoft_Graph_API_Platform_EMAIL;
  const replyTo = env.Microsoft_Graph_API_SUPPORT_EMAIL;
  const configured = Boolean(tenant && clientId && secret && from);
  let token: { value: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > Date.now() + 60_000) return token.value;
    const response = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(tenant!)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId!,
          client_secret: secret!,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials',
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!response.ok)
      throw new ServiceUnavailableError('Email service sign-in failed', 'MAIL_UNAVAILABLE', {
        upstreamStatus: response.status,
      });
    const body = (await response.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return token.value;
  }

  return {
    configured,
    async send(message) {
      if (!configured)
        throw new ServiceUnavailableError('Email is not configured', 'MAIL_NOT_CONFIGURED');
      const response = await fetch(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(from!)}/sendMail`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await accessToken()}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              subject: message.subject,
              body: { contentType: 'HTML', content: message.html },
              toRecipients: [{ emailAddress: { address: message.to } }],
              ...(replyTo ? { replyTo: [{ emailAddress: { address: replyTo } }] } : {}),
            },
            saveToSentItems: false,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (response.status === 401) token = null;
      if (!response.ok)
        throw new ServiceUnavailableError('The email could not be sent', 'MAIL_UNAVAILABLE', {
          upstreamStatus: response.status,
        });
    },
  };
}
