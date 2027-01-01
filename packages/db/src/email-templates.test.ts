import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { EMAIL_TEMPLATES, emailTemplate, renderEmail, sampleValues } from './email-templates';

test('every email renders with its sample values and leaves nothing unfilled', () => {
  for (const def of EMAIL_TEMPLATES) {
    const { subject, html, text } = renderEmail(def, sampleValues(def));
    assert.ok(subject, def.key);
    assert.doesNotMatch(html + text + subject, /\{\{|undefined/, def.key);
  }
});

test('a banner shows only where a template has one, and its picture exists', () => {
  const wish = emailTemplate('new_year_2027')!;
  assert.match(renderEmail(wish, sampleValues(wish)).html, /email-banner-v2\.jpg" width="560"[^>]*alt="Happy New Year 2027\. Thank you/);
  assert.doesNotMatch(renderEmail(emailTemplate('welcome')!, {}).html, /width="560"/);
  for (const def of EMAIL_TEMPLATES) if (def.banner) assert.ok(existsSync(new URL(`../../../apps/web/public${def.banner.path}`, import.meta.url)), def.key);
});

test('every illustrated template has a published asset path and a live text heading', () => {
  for (const def of EMAIL_TEMPLATES) {
    const { html } = renderEmail(def, sampleValues(def));
    assert.equal(html.match(/<h1\b/g)?.length, 1, def.key);
    assert.ok(html.includes('role="presentation"'));
    assert.doesNotMatch(html, /<script|<svg|data:image/i);
    const art = html.match(/src="https:\/\/lessoncloud\.app(\/email\/v1\/\w+\.png)"/);
    if (!def.banner) assert.ok(art, def.key);
    if (art) assert.ok(existsSync(new URL('../../../apps/web/public' + art[1], import.meta.url)), def.key);
    if (def.button) assert.ok(html.includes(def.button.label), def.key);
  }
});

test('custom copy stays escaped and the workshop code appears once between instructions', () => {
  const def = emailTemplate('workshop_created')!;
  const values = sampleValues(def);
  const mail = renderEmail(def, values, { override: {
    heading: 'Welcome <team>', body: 'First line\n\n[code]\n\nLast line', buttonLabel: 'View & manage',
  } });
  assert.match(mail.html, /Welcome &lt;team&gt;/);
  assert.match(mail.html, /View &amp; manage/);
  assert.match(mail.html, /First line[\s\S]*C7XT89[\s\S]*Last line/);
  assert.equal(mail.html.match(/>C7XT89</g)?.length, 1);
  assert.match(mail.text, /First line\s+C7XT89\s+Last line/);
  assert.doesNotMatch(mail.text + mail.html, /\[code\]/);
});

test('security codes are selectable text even if an override omits the placeholder', () => {
  for (const def of EMAIL_TEMPLATES.filter(d => d.highlight === '{{code}}')) {
    const { html, text } = renderEmail(def, { code: '001203' }, { override: { body: 'Enter this code.' } });
    assert.match(html, />001203</);
    assert.match(text, /001203/);
    assert.ok(html.includes('10 minutes'));
  }
});
