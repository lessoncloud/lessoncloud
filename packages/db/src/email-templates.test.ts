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
