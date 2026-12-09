import { z } from 'zod';
import { AppError, ServiceUnavailableError, UnauthenticatedError } from '../../lib/errors';
const identity = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  email_confirmed_at: z.string().nullable().optional(),
});
export interface CredentialIdentity {
  id: string;
  accessToken: string;
}
export interface CredentialProvider {
  register(email: string, password: string, fullName: string): Promise<CredentialIdentity>;
  authenticate(email: string, password: string): Promise<CredentialIdentity>;
  changePassword(email: string, currentPassword: string, newPassword: string): Promise<void>;
}
/** Supabase proves identity. App roles and tenant authorization remain server-controlled. */
export function supabaseCredentials(
  config: { url: string; key: string; webOrigin: string },
  transport: typeof fetch = fetch,
): CredentialProvider {
  const base = new URL(config.url);
  if (base.protocol !== 'https:' || base.username || base.password)
    throw new Error('Supabase Auth requires an HTTPS project URL');
  async function call(path: string, body: unknown, token?: string) {
    let response: Response;
    try {
      response = await transport(new URL('/auth/v1/' + path, base), {
        method: path === 'user' ? 'PUT' : 'POST',
        headers: {
          apikey: config.key,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
    } catch {
      throw new ServiceUnavailableError(
        'Authentication is temporarily unavailable. Please try again.',
        'AUTH_PROVIDER_UNAVAILABLE',
      );
    }
    const value = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 429)
        throw new AppError('Too many authentication attempts. Please try again later.', {
          statusCode: 429,
          code: 'AUTH_RATE_LIMITED',
        });
      if (response.status >= 500)
        throw new ServiceUnavailableError(
          'Authentication is temporarily unavailable. Please try again.',
          'AUTH_PROVIDER_UNAVAILABLE',
        );
      if (z.object({ code: z.string() }).safeParse(value).data?.code === 'email_not_confirmed')
        throw new AppError('Confirm your email before signing in.', {
          statusCode: 403,
          code: 'EMAIL_CONFIRMATION_REQUIRED',
        });
      throw new UnauthenticatedError(
        'Email or password could not be verified.',
        'INVALID_CREDENTIALS',
      );
    }
    return value;
  }
  function verified(value: unknown, email: string): CredentialIdentity {
    const data = z.object({ user: identity, access_token: z.string().min(1) }).safeParse(value);
    if (
      !data.success ||
      data.data.user.email.toLowerCase() !== email.toLowerCase() ||
      !data.data.user.email_confirmed_at
    )
      throw new AppError(
        'Check your email to confirm your account, then return to complete signup with the same details.',
        { statusCode: 403, code: 'EMAIL_CONFIRMATION_REQUIRED' },
      );
    return { id: data.data.user.id, accessToken: data.data.access_token };
  }
  const authenticate = async (email: string, password: string) =>
    verified(await call('token?grant_type=password', { email, password }), email);
  return {
    authenticate,
    register: async (email, password, fullName) => {
      // A verified signup can be resumed after confirmation without creating a duplicate identity.
      try {
        return await authenticate(email, password);
      } catch (e) {
        if (!(e instanceof UnauthenticatedError)) throw e;
      }
      return verified(
        await call(
          'signup?redirect_to=' +
            encodeURIComponent(new URL('/learn/signup?confirmed=1', config.webOrigin).toString()),
          { email, password, data: { full_name: fullName } },
        ),
        email,
      );
    },
    changePassword: async (email, currentPassword, newPassword) => {
      const proof = await authenticate(email, currentPassword);
      await call('user', { password: newPassword }, proof.accessToken);
    },
  };
}
