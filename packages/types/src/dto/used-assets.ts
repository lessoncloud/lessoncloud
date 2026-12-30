/** What a person's lessons are made from, collected for My sources. Pure: no database access. */
import { z } from 'zod';
import type { LessonPlan } from './lesson-plan';
import { lessonReferenceSchema, textbookReferences, type TextbookReference, type WebReference } from './lesson-references';

export interface UsedLesson { id: string; title: string }
export interface UsedAssets {
  books: { book: TextbookReference; lessons: UsedLesson[] }[];
  models: { reference: string; title: string; thumbnailUrl: string | null; credit: string; lessons: UsedLesson[] }[];
  /** Web pages the lessons were written from. */
  pages: { page: WebReference; lessons: UsedLesson[] }[];
  /** `visual` puts the picture, with its labels, into another lesson. */
  pictures: { id: string; title: string; caption: string; visual: LearningPicture; lessons: UsedLesson[] }[];
  files: { id: string; title: string; mime: string; lessons: UsedLesson[] }[];
}

export interface UsedLessonRow {
  id: string;
  title: string;
  references: unknown;
  visuals: unknown;
  scenes: unknown;
  sourceIds: unknown;
}
export interface UsedSourceRow { id: string; title: string; mime: string; thumbnail: boolean; views: string | null; author: string | null; license: string | null }

const json = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};
const list = (value: unknown) => {
  const parsed = json(value);
  return Array.isArray(parsed) ? parsed : [];
};
type Visual = NonNullable<LessonPlan['sections'][number]['visual']>;
export type LearningPicture = Extract<Visual, { kind: 'picture' }>;
type Scene = { kind?: string; privateModelId?: string; assetId?: string; media?: { name?: string } };

export function collectUsed(lessons: readonly UsedLessonRow[], sources: readonly UsedSourceRow[]): UsedAssets {
  const own = new Map(sources.map((s) => [s.id, s]));
  const books = new Map<string, UsedAssets['books'][number]>();
  const models = new Map<string, UsedAssets['models'][number]>();
  const pages = new Map<string, UsedAssets['pages'][number]>();
  const pictures = new Map<string, UsedAssets['pictures'][number]>();
  const files = new Map<string, UsedAssets['files'][number]>();
  const use = <T extends { lessons: UsedLesson[] }>(all: Map<string, T>, key: string, lesson: UsedLesson, make: () => T) => {
    const item = all.get(key) ?? make();
    if (!item.lessons.some((l) => l.id === lesson.id)) item.lessons.push(lesson);
    all.set(key, item);
    return item;
  };
  for (const row of lessons) {
    const lesson = { id: row.id, title: row.title };
    const references = z.array(lessonReferenceSchema).safeParse(list(row.references));
    for (const r of references.success ? references.data : []) {
      if (r.kind === 'web') use(pages, r.url, lesson, () => ({ page: r, lessons: [] }));
      if (r.kind !== 'textbook') continue;
      const key = [r.title, r.board, r.class].join('|').toLowerCase();
      const item = use(books, key, lesson, () => ({ book: r, lessons: [] }));
      item.book = textbookReferences([], [item.book, r])[0] ?? item.book;
    }
    const model = (reference: string, title: string) => {
      const saved = reference.startsWith('private:') ? own.get(reference.slice(8)) : undefined;
      use(models, reference, lesson, () => ({
        reference,
        title: saved?.title ?? title,
        thumbnailUrl: saved?.thumbnail
          ? `/api/v1/learning/library/${saved.id}/thumbnail`
          : saved?.views
            ? `/api/v1/learning/library/${saved.id}/thumbnail?v=${encodeURIComponent(saved.views)}`
            : null,
        credit: [saved?.author && `by ${saved.author}`, saved?.license].filter(Boolean).join(' · '),
        lessons: [],
      }));
    };
    for (const v of list(row.visuals) as Visual[]) {
      if (v?.kind === 'picture')
        use(pictures, v.sourceId, lesson, () => ({ id: v.sourceId, title: v.title, caption: v.caption ?? '', visual: v, lessons: [] }));
      if (v?.kind === 'private') model(`private:${v.sourceId}`, v.title);
      if (v?.kind === 'asset') model(`asset:${v.assetId}`, v.media.name);
    }
    for (const s of list(row.scenes) as Scene[]) {
      if (s?.kind !== 'model') continue;
      if (s.privateModelId) model(`private:${s.privateModelId}`, 'Your 3D model');
      else if (s.assetId) model(`asset:${s.assetId}`, s.media?.name ?? '3D model');
    }
    for (const id of list(row.sourceIds) as string[]) {
      const file = own.get(id);
      if (file && file.mime !== 'model/gltf-binary') use(files, id, lesson, () => ({ id, title: file.title, mime: file.mime, lessons: [] }));
    }
  }
  return { books: [...books.values()], models: [...models.values()], pages: [...pages.values()], pictures: [...pictures.values()], files: [...files.values()] };
}
