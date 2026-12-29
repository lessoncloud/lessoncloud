import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkspaceNavItemCurrent } from './workspace-nav';

const lessons = '/workspace/lessons';
const links = [lessons, lessons + '?filter=drafts', lessons + '?filter=shared'];

test('only one lesson link is current when filtering or searching', () => {
  for (const [query, index] of [
    ['', 0], ['filter=published', 0], ['create=1', 0], ['q=cell&filter=drafts', 1],
    ['filter=shared&page=2', 2],
  ] as const) {
    assert.deepEqual(links.filter(href => isWorkspaceNavItemCurrent(lessons, query, href)), [links[index]]);
  }
});

test('model details keep Model library selected', () => {
  assert.ok(isWorkspaceNavItemCurrent('/workspace/library/123', '', '/workspace/library'));
  assert.ok(!isWorkspaceNavItemCurrent('/workspace/library/123', '', '/workspace/model-lab'));
});
