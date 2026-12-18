import { expect, it } from 'vitest';
import { isWorkspaceNavItemCurrent } from '../src/lib/workspace-nav';

it('marks Create lesson active on its single route, with or without a conversation', () => {
  const pathname = '/console/learn/create';
  expect(isWorkspaceNavItemCurrent(pathname, '', pathname)).toBe(true);
  expect(isWorkspaceNavItemCurrent(pathname, '?thread=abc', pathname)).toBe(true);
  expect(isWorkspaceNavItemCurrent(pathname, '', '/console/learn')).toBe(false);
});

it('keeps model details under Library and model annotation routes under Annotation Studio', () => {
  expect(
    isWorkspaceNavItemCurrent(
      '/console/learn/library/model-123',
      '',
      '/console/learn/library',
    ),
  ).toBe(true);
  expect(
    isWorkspaceNavItemCurrent(
      '/console/learn/library/model-123/annotate',
      '',
      '/console/learn/library',
    ),
  ).toBe(false);
  expect(
    isWorkspaceNavItemCurrent(
      '/console/learn/library/model-123/annotate',
      '',
      '/console/learn/studio',
    ),
  ).toBe(true);
});
