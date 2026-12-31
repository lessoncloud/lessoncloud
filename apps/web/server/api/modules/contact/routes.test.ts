import assert from 'node:assert/strict';
import test from 'node:test';
import { contactSchema } from './routes';

const message = {
  name: '  A. Teacher ',
  email: 'teacher@example.org',
  topic: 'Academy and workshops',
  message: 'Can I host a workshop?',
};

test('a visitor can contact the team without account details', () => {
  assert.deepEqual(contactSchema.parse(message), { ...message, name: 'A. Teacher' });
});

test('the visitor cannot set inbox state, impersonate an account or inject email headers', () => {
  for (const field of [
    { status: 'seen' }, { userId: 'someone' }, { email: 'a@example.org\r\nBcc: b@example.org' },
    { topic: 'Unknown' }, { name: ' ' }, { message: ' '.repeat(24) }, { message: 'a'.repeat(3001) },
  ]) assert.equal(contactSchema.safeParse({ ...message, ...field }).success, false);
});
