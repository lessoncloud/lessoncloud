import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageProfile, guardianFor, nameForEmail, workspaceSchema } from './workspace-profile';

const base = { classes: '9', subjects: 'Science', goal: 'Study a topic' };
const parse = (extra: Record<string, string>) => workspaceSchema.parse({ persona: 'learner', ...base, ...extra });
const code = (extra: Record<string, string>) => {
  try {
    return guardianFor(parse(extra), 'riya@example.com');
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

test('students under 18 need a parent or guardian, and under 13 is refused', () => {
  assert.equal(code({}), 'AGE_REQUIRED');
  assert.equal(code({ ageGroup: '' }), 'AGE_REQUIRED');
  assert.equal(code({ ageGroup: 'under_13' }), 'TOO_YOUNG');
  assert.equal(code({ ageGroup: '18_plus', guardianEmail: '' }), null);
  assert.equal(code({ ageGroup: '13_17', guardianEmail: '' }), 'GUARDIAN_EMAIL_REQUIRED');
  assert.equal(code({ ageGroup: '13_17', guardianEmail: 'Riya@Example.com' }), 'GUARDIAN_EMAIL_OWN');
  assert.equal(code({ ageGroup: '13_17', guardianEmail: 'Ma@Example.com' }), 'ma@example.com');
  assert.throws(() => parse({ ageGroup: '13_17', guardianEmail: 'not an email' }));
});

test('teachers are not asked, and only a student under 18 starts closed', () => {
  assert.equal(guardianFor(parse({ persona: 'teacher', ageGroup: '', guardianEmail: '' }), 'a@example.com'), null);
  assert.deepEqual(ageProfile(parse({ persona: 'teacher', ageGroup: '13_17' })), {});
  assert.deepEqual(ageProfile(parse({ ageGroup: '18_plus' })), { ageGroup: '18_plus' });
  assert.deepEqual(ageProfile(parse({ ageGroup: '13_17' })), { ageGroup: '13_17', guardianConsent: 'waiting' });
});

test('a name in an email to a stranger cannot carry a link or a message', () => {
  assert.equal(nameForEmail('Riya Das'), 'Riya Das');
  assert.equal(nameForEmail('रिया दास'), 'रिया दास');
  assert.equal(nameForEmail("Anne-Marie O'Neil Jr."), "Anne-Marie O'Neil Jr.");
  assert.doesNotMatch(nameForEmail('Win at https://evil.example/x?1 **now**'), /[/:*?\d]|\.\S/);
  assert.ok(nameForEmail('a'.repeat(200)).length <= 50);
  assert.equal(nameForEmail('123'), 'A student');
});
