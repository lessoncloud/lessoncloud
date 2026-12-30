import assert from 'node:assert/strict';
import test from 'node:test';
import { adminOrigin } from './admin-origin';

test('the Admin Panel link opens the portal that belongs to each environment', () => {
  const live = 'https://admin.lessoncloud.app';
  const local = 'http://localhost:3001';
  assert.equal(adminOrigin('', 'https://lessoncloud.app', 'production'), live);
  assert.equal(adminOrigin('', '', 'production'), live);
  assert.equal(adminOrigin('', 'http://localhost:3000', 'development'), local);
  // `npm run start`: a production build on this computer.
  assert.equal(adminOrigin('', 'http://localhost:3000', 'production'), local);
  assert.equal(
    adminOrigin('https://admin-staging.example.com/', 'https://staging.example.com', 'production'),
    'https://admin-staging.example.com',
  );
});
