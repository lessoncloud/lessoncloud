import { createHash, createHmac } from 'node:crypto';
import { z } from 'zod';
import type { ApiEnv } from '../../env';
import { ServiceUnavailableError, UnauthenticatedError } from '../../lib/errors';

function configuration(env: ApiEnv) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.GOOGLE_REDIRECT_URI)
    throw new ServiceUnavailableError('Google sign-in is not configured', 'GOOGLE_NOT_CONFIGURED');
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:') throw new Error('Supabase requires HTTPS');
  return { url, key: env.SUPABASE_PUBLISHABLE_KEY, callback: env.GOOGLE_REDIRECT_URI };
}
// The random state is public; its verifier is bound to a server-only secret.
function verifier(env: ApiEnv, state: string) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update('supabase-pkce:' + state)
    .digest('base64url');
}
export function supabaseGoogleStart(env: ApiEnv, state: string) {
  const config = configuration(env);
  const redirect = new URL(config.callback);
  redirect.searchParams.set('state', state);
  const url = new URL('/auth/v1/authorize', config.url);
  url.search = new URLSearchParams({
    provider: 'google',
    redirect_to: redirect.toString(),
    code_challenge: createHash('sha256').update(verifier(env, state)).digest('base64url'),
    code_challenge_method: 's256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}
export async function supabaseGoogleExchange(
  env: ApiEnv,
  code: string,
  state: string,
  transport: typeof fetch = fetch,
) {
  const config = configuration(env);
  let response: Response;
  try {
    response = await transport(new URL('/auth/v1/token?grant_type=pkce', config.url), {
      method: 'POST',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier(env, state) }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    throw new ServiceUnavailableError(
      'Google sign-in is temporarily unavailable',
      'AUTH_PROVIDER_UNAVAILABLE',
    );
  }
  if (!response.ok)
    throw new UnauthenticatedError('Sign-in expired. Please try again.', 'GOOGLE_CODE_REJECTED');
  const parsed = z
    .object({
      user: z.object({
        id: z.string().uuid(),
        email: z.string().email(),
        email_confirmed_at: z.string(),
        identities: z.array(
          z.object({
            provider: z.string(),
            id: z.string(),
            identity_data: z
              .object({ email_verified: z.boolean().optional() })
              .passthrough()
              .optional(),
          }),
        ),
        user_metadata: z
          .object({ full_name: z.string().optional(), name: z.string().optional() })
          .optional(),
      }),
    })
    .safeParse(await response.json());
  if (!parsed.success)
    throw new UnauthenticatedError(
      'Google identity could not be verified',
      'GOOGLE_PROFILE_FAILED',
    );
  const user = parsed.data.user,
    identity = user.identities.find((i) => i.provider === 'google');
  if (!identity || identity.identity_data?.email_verified !== true)
    throw new UnauthenticatedError('Google did not verify this email', 'GOOGLE_EMAIL_UNVERIFIED');
  // Display names are user-editable; authorization uses only the provider's stable UUID.
  return {
    email: user.email,
    email_verified: true,
    sub: identity.id,
    name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email,
    supabaseId: user.id,
  };
}
