import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  targets: [] as unknown[],
  redirect: vi.fn((url: string) => {
    throw Error('REDIRECT ' + url);
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: state.redirect,
}));
vi.mock('next/dynamic', () => ({
  default:
    () =>
    ({ activity }: { activity: { targets: unknown[] } }) => {
      state.targets = activity.targets;
      return createElement('div', { 'aria-label': 'Read-only 3D viewer' });
    },
}));
vi.mock('../src/components/material-folders', () => ({
  useMaterialFolders: () => ({ selected: [] }),
  fileInFolders: vi.fn(),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: {
      models: [
        {
          id: 'model',
          title: 'Heart model',
          status: 'ready',
          metadata: { parts: [], labels: [{ id: 'old-pin' }] },
        },
      ],
    },
    isPending: false,
  }),
}));
import { LearningLibrary } from '../src/components/learning-library';
import AnnotationBookmark from '../src/app/console/learn/library/[id]/annotate/page';
it('keeps model viewing, download and lesson creation without the removed annotation controls', () => {
  const html = renderToStaticMarkup(createElement(LearningLibrary, { studyModelId: 'model' }));
  expect(html).toContain('Heart model');
  expect(html).toContain('Read-only 3D viewer');
  expect(html).toContain('Download model');
  expect(html).toContain('Create a 3D lesson');
  expect(html).not.toContain('Add pin');
  expect(html).not.toContain('Save annotations');
  expect(html).not.toContain('/annotate');
  expect(state.targets).toEqual([]);
});
it('redirects an old annotation bookmark to the existing model viewer', async () => {
  await expect(AnnotationBookmark({ params: Promise.resolve({ id: 'model' }) })).rejects.toThrow(
    'REDIRECT /console/learn/library/model',
  );
});
