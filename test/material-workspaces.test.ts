import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ query: 'kind=lesson', keys: [] as unknown[][] }));
vi.mock('../src/lib/use-list-query', () => ({
  useListQuery: () => ({ params: new URLSearchParams(state.query), update: vi.fn() }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    state.keys.push(queryKey);
    return {
      data: queryKey[0] === 'material-folders' ? { folders: [] } : { items: [], total: 0, page: 1 },
      isPending: false,
    };
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('../src/components/library-model-preview', () => ({ LibraryModelPreview: () => null }));
import { MaterialFileBrowser } from '../src/components/material-file-browser';
it.each(['model', 'source', 'lesson'] as const)(
  'locks the %s workspace even with a stale cross-type URL filter',
  (kind) => {
    state.query = kind === 'lesson' ? 'kind=source' : 'kind=lesson';
    state.keys = [];
    const html = renderToStaticMarkup(createElement(MaterialFileBrowser, { initialKind: kind }));
    expect(state.keys.find((k) => k[0] === 'material-files')?.[1]).toBe(kind);
    expect(state.keys.find((k) => k[0] === 'material-folders')?.[1]).toBe(kind);
    expect(html).not.toContain('File type');
    expect(html).toContain(
      kind === 'model' ? 'All assets' : kind === 'source' ? 'All sources' : 'All lessons',
    );
  },
);
