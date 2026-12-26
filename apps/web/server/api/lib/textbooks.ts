/**
 * What to look up in the textbook library of the LessonCloud AI service (RAG, retrieval only).
 *
 * The result goes into the `library` option of `chat`. The AI service finds passages from the books
 * of that board and class and gives them to the model. Nothing is stored there.
 */
import { curriculumFromPrompt, type LessonCurriculum } from '@lessoncloud/types';

export type TextbookSearch = {
  query: string;
  class: string;
  board?: string;
  country?: string;
  subject?: string;
  limit: number;
};

const SCHOOL_CLASS = /\b(?:class|grade|standard|std\.?)\s*(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?/i;
const COUNTRY: Record<string, string> = { id: 'Indonesia', ms: 'Malaysia' };

/** Undefined when the lesson is not for a school class: the library has school books only. */
export function textbookSearch(lesson: {
  topic: string;
  request: string;
  audience: string;
  language: string;
  subject?: string;
  curriculum?: LessonCurriculum;
}): TextbookSearch | undefined {
  const grade = lesson.audience.match(SCHOOL_CLASS);
  if (!grade || [grade[1], grade[2] ?? grade[1]].some((n) => Number(n) < 1 || Number(n) > 12))
    return undefined;
  const curriculum = lesson.curriculum ?? curriculumFromPrompt(lesson.request);
  const subject = curriculum?.subject ?? lesson.subject;
  return {
    query: [...new Set([curriculum?.chapterTitle, lesson.topic])].filter(Boolean).join(': ').slice(0, 500),
    class: grade[2] ? `${grade[1]}-${grade[2]}` : grade[1]!,
    // Without a board, stay with the books of the country, never those of another one.
    ...(curriculum?.board
      ? { board: curriculum.board }
      : { country: COUNTRY[lesson.language] ?? 'India' }),
    ...(subject ? { subject } : {}),
    limit: 5,
  };
}
