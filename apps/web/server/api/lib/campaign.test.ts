import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { campaignLink, campaignKey, fields } from '@lessoncloud/db/campaign';
import { verifiedCampaign, lessonCampaign } from './campaign';

const tags = { path: '/', campaign: 'teacher_training', source: 'workshop', medium: 'qr', term: '', content: '' };
const link = campaignLink('https://lessoncloud.app', tags);

test('generated links use all supplied tags and ignore unrelated URL parameters', async () => {
  assert.equal(link, 'https://lessoncloud.app/?utm_campaign=teacher_training&utm_source=workshop&utm_medium=qr');
  const key = await campaignKey(new URL(link));
  assert.match(key!, /^[0-9a-f]{24}$/);
  assert.equal(await campaignKey(new URL(link + '&debug=yes')), key);
  for (const field of fields) {
    const url = new URL(link);
    url.searchParams.set('utm_' + field, 'poster-b');
    assert.notEqual(await campaignKey(url), key);
  }
  assert.equal(await campaignKey(new URL(link + '&utm_medium=email')), undefined);
  assert.equal(await campaignKey(new URL(link + '&utm_term=someone@example.com')), undefined);
  assert.equal(await campaignKey(new URL(link.replace('/?', '/workspace?'))), undefined);
});

test('only the signup account can attribute a lesson before expiry and privacy controls win', async () => {
  const key = await campaignKey(new URL(link));
  const secret = 'fixture';
  function receipt(until: number) {
    const mac = createHmac('sha256', secret).update(['campaign-v1','owner',key,until].join('|')).digest('base64url');
    return [key, until, mac].join('.');
  }
  const value = receipt(Date.now()+10000);
  assert.equal(verifiedCampaign(secret, 'owner', value), key);
  assert.equal(verifiedCampaign(secret, 'other', value), undefined);
  assert.equal(verifiedCampaign(secret, 'owner', receipt(Date.now()-1)), undefined);
  assert.equal(verifiedCampaign(secret, 'owner', value.slice(1)), undefined);
  assert.equal(lessonCampaign(secret, 'owner', { 'x-lc-first': value, 'sec-gpc': '1' }), undefined);
  assert.equal(lessonCampaign(secret, 'owner', { 'x-lc-first': value, dnt: '1' }), undefined);
});
