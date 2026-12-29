import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clearAuthCookies, configureCookieDomain, setAccessCookie, setRefreshCookie } from './cookies';
import type { ApiReply } from './router';

type Call = { kind: 'set' | 'clear'; name: string; domain?: string; path?: string };
function fakeReply() {
  const calls: Call[] = [];
  const reply = {
    setCookie: (name: string, _value: string, o: { domain?: string; path?: string } = {}) => (calls.push({ kind: 'set', name, domain: o.domain, path: o.path }), reply),
    clearCookie: (name: string, o: { domain?: string; path?: string } = {}) => (calls.push({ kind: 'clear', name, domain: o.domain, path: o.path }), reply),
  };
  return { reply: reply as unknown as ApiReply, calls };
}
const options = { secure: true, sameSite: 'lax' as const, maxAgeSeconds: 900 };

test('without COOKIE_DOMAIN the sign-in cookies stay host-only', () => {
  configureCookieDomain(undefined);
  const { reply, calls } = fakeReply();
  setAccessCookie(reply, 't', options);
  assert.deepEqual(calls, [{ kind: 'set', name: 'vs_access', domain: undefined, path: '/' }]);
});

test('with COOKIE_DOMAIN they are shared, and old host-only copies are expired', () => {
  configureCookieDomain('.lessoncloud.app');
  const { reply, calls } = fakeReply();
  setAccessCookie(reply, 't', options);
  setRefreshCookie(reply, 'r', options);
  assert.deepEqual(calls, [
    { kind: 'clear', name: 'vs_access', domain: undefined, path: '/' },
    { kind: 'set', name: 'vs_access', domain: '.lessoncloud.app', path: '/' },
    { kind: 'clear', name: 'vs_refresh', domain: undefined, path: '/api/v1/auth' },
    { kind: 'set', name: 'vs_refresh', domain: '.lessoncloud.app', path: '/api/v1/auth' },
  ]);
  const signOut = fakeReply();
  clearAuthCookies(signOut.reply, true);
  assert.equal(signOut.calls.filter((c) => c.kind === 'clear').length, 4);
  configureCookieDomain(undefined);
});
