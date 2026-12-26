import assert from 'node:assert/strict';
import test from 'node:test';
import { portalOrigin } from './portal-origin';

test('production uses the public portal when unset and rejects explicit local addresses', () => {
  assert.equal(portalOrigin(undefined, 'production').origin, 'https://admin.lessoncloud.app');
  assert.throws(() => portalOrigin('http://localhost:3001', 'production'), /ADMIN_APP_ORIGIN/);
  assert.throws(() => portalOrigin('https://127.0.0.1', 'production'), /ADMIN_APP_ORIGIN/);
});

test('local development and configured HTTPS origins retain their own addresses', () => {
  assert.equal(portalOrigin(undefined, undefined).origin, 'http://localhost:3001');
  assert.equal(portalOrigin('https://admin.example.org/', 'production').origin, 'https://admin.example.org');
});
