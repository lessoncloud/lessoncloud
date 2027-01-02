import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  base32, hashRecoveryCode, newRecoveryCodes, newSessionToken, newTotpSecret, readSessionToken, sealer, totp, totpStep,
} from './crypto';
import { csvCell } from './csv';
import { PLATFORM_ACTIONS } from './format';
import { clientIp, ipAllowed } from './ip';
import { can, type Permission } from './permissions';

test('TOTP matches the RFC 6238 SHA-1 vectors', () => {
  const secret = base32(Buffer.from('12345678901234567890'));
  assert.equal(totp(secret, Math.floor(59 / 30)), '287082');
  assert.equal(totp(secret, Math.floor(1111111109 / 30)), '081804');
  assert.equal(totp(secret, Math.floor(20000000000 / 30)), '353130');
});

test('TOTP accepts one step of drift and nothing more', () => {
  const secret = newTotpSecret();
  const now = 1_800_000_000_000;
  const step = now / 30_000;
  assert.equal(totpStep(secret, totp(secret, step - 1), now), step - 1);
  assert.equal(totpStep(secret, totp(secret, step + 1), now), step + 1);
  assert.equal(totpStep(secret, 'abcdef', now), null);
  assert.equal(totpStep(secret, '12345', now), null);
});

test('recovery codes are unique and ignore case and punctuation', () => {
  const codes = newRecoveryCodes();
  assert.equal(new Set(codes).size, 10);
  assert.match(codes[0]!, /^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);
  assert.equal(hashRecoveryCode(codes[0]!), hashRecoveryCode(codes[0]!.toLowerCase().replaceAll('-', ' ')));
});

test('sealed values are bound to their purpose and secret, and reject tampering', () => {
  const box = sealer('s'.repeat(32), 'mfa');
  const sealed = box.seal({ a: 1 });
  assert.deepEqual(box.open(sealed), { a: 1 });
  assert.equal(sealer('s'.repeat(32), 'pending').open(sealed), null);
  assert.equal(sealer('t'.repeat(32), 'mfa').open(sealed), null);
  assert.equal(box.open((sealed[0] === 'A' ? 'B' : 'A') + sealed.slice(1)), null);
  assert.equal(box.open('AAAA'), null);
});

test('a session cookie needs a valid MAC', () => {
  const secret = 'k'.repeat(32);
  const { cookie, tokenHash } = newSessionToken(secret);
  assert.equal(readSessionToken(secret, cookie), tokenHash);
  assert.equal(readSessionToken('x'.repeat(32), cookie), null);
  assert.equal(readSessionToken(secret, `${'a'.repeat(64)}.${'b'.repeat(64)}`), null);
  assert.equal(readSessionToken(secret, undefined), null);
});

test('the IP allow-list handles ranges and fails closed', () => {
  assert.equal(ipAllowed('', '1.2.3.4'), true);
  assert.equal(ipAllowed('10.0.0.0/8, 1.2.3.4', '10.9.8.7'), true);
  assert.equal(ipAllowed('10.0.0.0/8, 1.2.3.4', '11.0.0.1'), false);
  assert.equal(ipAllowed('1.2.3.4', '::ffff:1.2.3.4'), true);
  assert.equal(ipAllowed('2001:db8::1', '2001:db8::1'), true);
  assert.equal(ipAllowed('not-an-ip', '1.2.3.4'), false);
  assert.equal(ipAllowed('1.2.3.4/99', '1.2.3.4'), false);
});

test('moderators cannot reach accounts, access, announcements or audit', () => {
  for (const permission of ['accounts.read', 'accounts.manage', 'team.manage', 'audit.read', 'workspaces.manage', 'announcements.manage', 'newsletters.manage', 'pioneers.export', 'accounts.export', 'academy.manage', 'analytics.read', 'privacy.manage'] as const)
    assert.equal(can('PlatformModerator', permission), false, permission);
  assert.equal(can('PlatformModerator', 'content.moderate'), true);
  assert.equal(can('SomethingElse', 'overview.read'), false);
  assert.equal(can('PlatformAdmin', 'team.manage'), true);
});

test('support can look people up and sign them out, and change nothing else about them', () => {
  const allowed = ['overview.read', 'workspaces.read', 'accounts.read', 'accounts.signout', 'feedback.read', 'feedback.manage'];
  const every = [...readFileSync(new URL('./permissions.ts', import.meta.url), 'utf8').matchAll(/^  \| '([a-z.]+)'/gm)].map((m) => m[1]!);
  assert.ok(every.length > 20);
  assert.deepEqual(every.filter((permission) => can('PlatformSupport', permission as Permission)).sort(), allowed.sort());
});

test('CSV cells cannot become formulas or break out of quotes', () => {
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell(null), '""');
});

test('an IPv4 visitor is recorded the plain way', () => {
  const from = (ip: string) => clientIp(new Headers({ 'x-forwarded-for': ip }));
  assert.equal(from('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(from('2001:db8::1'), '2001:db8::1');
});

test('a visitor cannot choose the address the portal sees', () => {
  const sent = { 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '10.0.0.1', 'x-vercel-forwarded-for': '10.0.0.1' };
  assert.equal(clientIp(new Headers(sent)), '203.0.113.7');
});

test('every action the portal records can be filtered in the audit log', () => {
  const recorded = ['actions.ts', 'auth.ts', 'auth-actions.ts', 'passkeys.ts', '../app/api/audit/export/route.ts', '../app/api/pioneers/export/route.ts', 'privacy.ts', 'report-actions.ts', '../../../packages/db/src/content-reports.ts', 'privacy-actions.ts', 'plan-actions.ts', 'approvals.ts', 'audit.ts', 'audit-actions.ts', 'consent-actions.ts', 'feedback-actions.ts', 'service-actions.ts', 'campaign-actions.ts', 'newsletter-actions.ts', 'academy-actions.ts', 'announcement-actions.ts', '../app/api/accounts/export/route.ts', '../../../packages/db/src/announcements.ts', '../../../packages/db/src/academy-decisions.ts', '../../../packages/db/src/guardian-consent.ts', '../../../packages/db/src/plan-requests.ts', '../app/api/privacy/export/route.ts', '../../../packages/db/src/privacy.ts', 'newsletter-actions.ts', '../../../packages/db/src/newsletter.ts']
    .flatMap((file) => readFileSync(new URL(`../server/${file}`, import.meta.url), 'utf8').match(/'platform\.[a-z_]+\.[a-z_]+'/g) ?? [])
    .map((name) => name.slice(1, -1))
    // Kinds of notification, not audit events.
    .filter((name) => !['platform.announcement', 'platform.message'].includes(name));
  assert.ok(recorded.length > 20);
  assert.deepEqual([...new Set(recorded)].filter((name) => !PLATFORM_ACTIONS.includes(name)), []);
});
