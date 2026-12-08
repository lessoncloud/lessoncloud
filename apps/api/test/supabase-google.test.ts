import { describe, expect, it, vi } from 'vitest';
import { envSchema } from '../src/env';
import { supabaseGoogleStart, supabaseGoogleExchange } from '../src/modules/auth/supabase-google';
const env = envSchema.parse({
  DATABASE_URL: 'postgresql://app:pass@localhost/db',
  PLATFORM_DATABASE_URL: 'postgresql://platform:pass@localhost/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'server-secret-for-testing-only',
  JWT_REFRESH_SECRET: 'separate-secret-for-testing',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'public-key',
  GOOGLE_REDIRECT_URI: 'https://learning.example.com/api/v1/auth/google/callback',
});
const state = 'df14b143-215d-4dc3-ad7c-33c3e1d92d56';
describe('Supabase Google PKCE', () => {
  it('uses a secret-bound challenge and preserves callback state', () => {
    const url = new URL(supabaseGoogleStart(env, state));
    expect(url.origin).toBe('https://example.supabase.co');
    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
    expect(new URL(url.searchParams.get('redirect_to')!).searchParams.get('state')).toBe(state);
    expect(url.searchParams.get('code_challenge')).not.toBe(state);
  });
  it('accepts a verified Google identity from the provider response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: '8719052b-b57e-4dfe-a312-7cbd32f4933c',
            email: 'teacher@example.com',
            email_confirmed_at: '2026-12-05',
            identities: [
              {
                provider: 'google',
                id: 'google-subject',
                identity_data: { email_verified: true },
              },
            ],
            user_metadata: { full_name: 'Teacher' },
          },
        }),
      ),
    );
    expect(await supabaseGoogleExchange(env, 'one-use-code', state, fetcher)).toMatchObject({
      sub: 'google-subject',
      supabaseId: '8719052b-b57e-4dfe-a312-7cbd32f4933c',
    });
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
  });
  it('rejects user metadata as a substitute for a Google identity', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: '8719052b-b57e-4dfe-a312-7cbd32f4933c',
            email: 'teacher@example.com',
            email_confirmed_at: '2026-12-05',
            identities: [],
            user_metadata: { full_name: 'Teacher', provider: 'google' },
          },
        }),
      ),
    );
    await expect(supabaseGoogleExchange(env, 'code', state, fetcher)).rejects.toMatchObject({
      code: 'GOOGLE_EMAIL_UNVERIFIED',
    });
  });
});
