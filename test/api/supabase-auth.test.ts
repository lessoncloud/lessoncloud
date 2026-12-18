import { describe, expect, it, vi } from 'vitest';
import { supabaseCredentials } from '../../src/server/api/modules/auth/supabase';
const user = {
  id: '12345678-1234-4234-8234-123456789012',
  email: 'teacher@example.com',
  email_confirmed_at: '2026-12-05T00:00:00Z',
};
const config = {
  url: 'https://example.supabase.co',
  key: 'public-test-key',
  webOrigin: 'https://learning.example.com',
};
function transport(body: unknown, status = 200) {
  return vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));
}
describe('Supabase credential boundary', () => {
  it('accepts only the verified provider identity for the requested email', async () => {
    const fetcher = transport({ user, access_token: 'proof' });
    expect(await supabaseCredentials(config, fetcher).authenticate(user.email, 'password')).toEqual(
      { id: user.id, accessToken: 'proof' },
    );
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error', method: 'POST' });
  });
  it('rejects a mismatched identity', async () => {
    await expect(
      supabaseCredentials(config, transport({ user, access_token: 'proof' })).authenticate(
        'another@example.com',
        'password',
      ),
    ).rejects.toMatchObject({ code: 'EMAIL_CONFIRMATION_REQUIRED' });
  });
  it('requires email confirmation', async () => {
    await expect(
      supabaseCredentials(
        config,
        transport({ user: { ...user, email_confirmed_at: null }, access_token: 'proof' }),
      ).authenticate(user.email, 'password'),
    ).rejects.toMatchObject({ code: 'EMAIL_CONFIRMATION_REQUIRED' });
  });
  it('preserves rate limits without exposing provider response details', async () => {
    await expect(
      supabaseCredentials(
        config,
        transport({ message: 'private provider detail' }, 429),
      ).authenticate(user.email, 'password'),
    ).rejects.toMatchObject({ code: 'AUTH_RATE_LIMITED' });
  });
  it('fails closed on provider errors', async () => {
    await expect(
      supabaseCredentials(config, transport({ message: 'secret' }, 503)).authenticate(
        user.email,
        'password',
      ),
    ).rejects.toMatchObject({ code: 'AUTH_PROVIDER_UNAVAILABLE' });
  });
  it('resumes confirmed signup without creating another provider user', async () => {
    const fetcher = transport({ user, access_token: 'proof' });
    await supabaseCredentials(config, fetcher).register(user.email, 'password', 'Teacher');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
