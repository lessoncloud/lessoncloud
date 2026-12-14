import { expect, it } from 'vitest';
import { isWorkspaceNavItemCurrent } from '../src/lib/workspace-nav';

it('marks only the lesson builder active when intent=lesson is selected', () => {
  const pathname = '/console/learn/agent';
  expect(
    isWorkspaceNavItemCurrent(pathname, '?intent=lesson', `${pathname}?intent=lesson`),
  ).toBe(true);
  expect(isWorkspaceNavItemCurrent(pathname, '?intent=lesson', pathname)).toBe(false);
});

it('marks only the learning assistant active for the plain agent route', () => {
  const pathname = '/console/learn/agent';
  expect(isWorkspaceNavItemCurrent(pathname, '', pathname)).toBe(true);
  expect(isWorkspaceNavItemCurrent(pathname, '', `${pathname}?intent=lesson`)).toBe(false);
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
