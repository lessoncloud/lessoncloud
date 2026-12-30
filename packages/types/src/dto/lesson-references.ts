import { z } from 'zod';

/** Where a lesson's content comes from, shown to everyone who opens it. */
export const lessonReferenceSchema = z.discriminatedUnion('kind', [
  /** Pages of a textbook Leo was given while writing the lesson. */
  z
    .object({
      kind: z.literal('textbook'),
      title: z.string().trim().min(1).max(200),
      board: z.string().trim().min(1).max(60).optional(),
      class: z.string().trim().min(1).max(12).optional(),
      pages: z.array(z.number().int().min(1).max(5000)).max(60),
    })
    .strict(),
  /** A 3D model, with its author's credit. Filled in by the server on each save. */
  z
    .object({
      kind: z.literal('model'),
      title: z.string().trim().min(1).max(200),
      author: z.string().trim().min(1).max(200).optional(),
      license: z.string().trim().min(1).max(200).optional(),
      url: z.string().url().max(1000).regex(/^https:\/\//).optional(),
    })
    .strict(),
  /** A page from the internet Leo was given while writing the lesson. */
  z
    .object({
      kind: z.literal('web'),
      title: z.string().trim().min(1).max(200),
      url: z.string().url().max(1000).regex(/^https:\/\//),
      site: z.string().trim().min(1).max(100),
      license: z.string().trim().min(1).max(200).optional(),
      /** The day it was read: pages change. */
      read: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .strict(),
]);
export type LessonReference = z.infer<typeof lessonReferenceSchema>;
export type TextbookReference = Extract<LessonReference, { kind: 'textbook' }>;

export type WebReference = Extract<LessonReference, { kind: 'web' }>;

/** One entry per page, newest reading first. */
export function webReferences(used: readonly WebReference[], previous: readonly LessonReference[] = []): WebReference[] {
  const all = [...used, ...previous.filter((r) => r.kind === 'web')];
  return all.filter((r, i) => all.findIndex((x) => x.url === r.url) === i).slice(0, 8);
}

const booksSchema = z.array(z.object({ title: z.string(), pages: z.array(z.coerce.number()).catch([]) }));

/**
 * One entry per book from what the AI service reported for each call (`[{ title, pages }]`), added
 * to the books the lesson already had. Anything unreadable is left out: a wrong source is worse
 * than none.
 */
export function textbookReferences(
  used: readonly { books: unknown; board?: string; class?: string }[],
  previous: readonly LessonReference[] = [],
): TextbookReference[] {
  const found = new Map<string, TextbookReference>();
  const add = (book: Omit<TextbookReference, 'kind'>) => {
    const title = book.title.trim().slice(0, 200);
    if (!title) return;
    const key = [title, book.board, book.class].join('|').toLowerCase();
    const pages = book.pages.filter((p) => Number.isInteger(p) && p > 0 && p <= 5000);
    const all = [...new Set([...(found.get(key)?.pages ?? []), ...pages])].sort((a, b) => a - b).slice(0, 60);
    found.set(key, {
      kind: 'textbook', title,
      ...(book.board ? { board: book.board } : {}), ...(book.class ? { class: book.class } : {}),
      pages: all,
    });
  };
  for (const r of previous) if (r.kind === 'textbook') add(r);
  for (const call of used) {
    const books = booksSchema.safeParse(call.books);
    if (books.success)
      for (const book of books.data)
        add({
          ...book,
          ...(call.board ? { board: call.board } : {}),
          ...(call.class ? { class: call.class.slice(0, 12) } : {}),
        });
  }
  return [...found.values()].slice(0, 12);
}

/** 12, 14, 15, 16 → "12, 14–16". */
export function pageList(pages: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const page of [...new Set(pages)].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else runs.push([page, page]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(', ');
}
