import assert from 'node:assert/strict';
import test from 'node:test';
import { deployment, portalOrigin, webOrigin } from './portal-origin';

test('production uses the public portal when unset and rejects explicit local addresses', () => {
  assert.equal(portalOrigin(undefined, 'production').origin, 'https://admin.lessoncloud.app');
  assert.throws(() => portalOrigin('http://localhost:3001', 'production'), /ADMIN_APP_ORIGIN/);
  assert.throws(() => portalOrigin('https://127.0.0.1', 'production'), /ADMIN_APP_ORIGIN/);
});

test('local development and configured HTTPS origins retain their own addresses', () => {
  assert.equal(portalOrigin(undefined, undefined).origin, 'http://localhost:3001');
  assert.equal(portalOrigin('https://admin.example.org/', 'production').origin, 'https://admin.example.org');
});

test('the web origin follows the same rules', () => {
  assert.equal(webOrigin(undefined, 'production').origin, 'https://lessoncloud.app');
  assert.equal(webOrigin(undefined, undefined).origin, 'http://localhost:3000');
  assert.throws(() => webOrigin('http://lessoncloud.app', 'production'), /PUBLIC_WEB_ORIGIN/);
  assert.equal(webOrigin('https://lessoncloud.app/', 'production').origin, 'https://lessoncloud.app');
});

test('Railway production counts as production', () => {
  assert.equal(portalOrigin(undefined, deployment({ RAILWAY_ENVIRONMENT_NAME: 'production' })).origin, 'https://admin.lessoncloud.app');
  assert.equal(deployment({}), undefined);
});
