import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailTemplate, renderEmail } from './email-templates';
import { ALERTS, alertId, type AlertKind } from './team-alerts';

test('one alert id per kind and quiet period', () => {
  const start = 3 * 3_600_000 * 1000;
  assert.equal(alertId('ai_worker', start), alertId('ai_worker', start + 3 * 3_600_000 - 1));
  assert.notEqual(alertId('ai_worker', start), alertId('ai_worker', start + 3 * 3_600_000));
  assert.notEqual(alertId('ai_worker', start), alertId('ai_service', start));
  assert.match(alertId('admin_signin', start), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
});

test('every alert fills the whole email', () => {
  const def = emailTemplate('team_alert')!;
  for (const kind of Object.keys(ALERTS) as AlertKind[]) {
    const a = ALERTS[kind];
    const url = `https://admin.lessoncloud.app${a.path}`;
    const mail = renderEmail(def, { firstName: 'Priya', alertTitle: a.title, alertMessage: a.message, alertUrl: url }, { origin: 'https://lessoncloud.app' });
    assert.ok(mail.subject.includes(a.title));
    assert.ok(mail.text.includes(url));
    assert.ok(!/\{\{/.test(mail.subject + mail.text), kind);
  }
});
