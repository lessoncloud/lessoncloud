import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { verifyAccessToken } from './lessoncloud-token';

const secret = 'test-access-secret-0123456789';
const sub = '11111111-2222-4333-8444-555555555555';
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(claims: object, alg = 'HS256', key = secret) {
  const head = b64({ alg, typ: 'JWT' });
  const body = b64(claims);
  return `${head}.${body}.${createHmac('sha256', key).update(`${head}.${body}`).digest('base64url')}`;
}
const now = 1_800_000_000_000;
const live = { sub, typ: 'access', exp: now / 1000 + 600 };

test('a live lessoncloud.app access token is accepted', () => {
  assert.deepEqual(verifyAccessToken(token(live), secret, now), { sub });
});

test('expired, forged, API-key and odd tokens are refused', () => {
  assert.equal(verifyAccessToken(token({ ...live, exp: now / 1000 - 1 }), secret, now), null);
  assert.equal(verifyAccessToken(token(live, 'HS256', 'another-secret-0123456789'), secret, now), null);
  assert.equal(verifyAccessToken(token(live, 'none'), secret, now), null);
  assert.equal(verifyAccessToken(token({ ...live, kid: 'key1' }), secret, now), null);
  assert.equal(verifyAccessToken(token({ ...live, typ: 'onboarding' }), secret, now), null);
  assert.equal(verifyAccessToken(token({ ...live, sub: 'not-a-uuid' }), secret, now), null);
  assert.equal(verifyAccessToken('a.b', secret, now), null);
  assert.equal(verifyAccessToken(undefined, secret, now), null);
});
