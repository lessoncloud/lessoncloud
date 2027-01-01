import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readXRLink, startableXR, withoutXR, xrLink } from './xr-link';

test('a link keeps the page’s own address and can be undone', () => {
  const page = 'https://lessoncloud.app/learn/lessons/a?section=s2';
  const link = xrLink(page, 'ar');
  assert.equal(link, page + '&xr=ar');
  assert.deepEqual(readXRLink(new URL(link).search), { want: 'ar', view: 0 });
  assert.equal(withoutXR(xrLink(page, 'vr', 2)), page);
  assert.deepEqual(readXRLink(new URL(xrLink(link, 'vr', 1)).search), { want: 'vr', view: 1 });
});

test('anything else in the address starts nothing', () => {
  for (const search of ['', '?xr=', '?xr=1', '?ar=1', '?xr=javascript']) assert.equal(readXRLink(search), null);
  assert.equal(readXRLink('?xr=ar&xrview=-3')?.view, 0);
});

test('a device that can’t do what was asked is offered what it can do', () => {
  const none = { vr: false, ar: false, quickLook: false, cardboard: false };
  assert.equal(startableXR('ar', { ...none, quickLook: true }), 'ar');
  assert.equal(startableXR('ar', { ...none, cardboard: true }), 'vr');
  assert.equal(startableXR('vr', { ...none, ar: true }), 'ar');
  assert.equal(startableXR('vr', none), null);
});
