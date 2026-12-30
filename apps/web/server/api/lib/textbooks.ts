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

/** Where a teacher teaches, from their teaching profile. */
export type TeacherBoard = { board: string | null; country: string | null };

/** The library's name for a profile board. Undefined for "another" or "other": then the country decides. */
function profileBoard(board: string | null | undefined, grade: number) {
  switch (board) {
    case 'cbse': return 'CBSE';
    case 'icse': return grade > 10 ? 'ISC' : 'ICSE';
    case 'state': return 'State Board';
    case 'ib': return 'IB';
    case 'cambridge': return 'IGCSE';
    case 'nios': return 'NIOS';
    case 'kssm': return grade > 6 ? 'KSSM' : 'KSSR';
    case 'merdeka': return 'Kurikulum Merdeka';
    default: return undefined;
  }
}
const countryName = (code: string | null | undefined) =>
  code && /^[A-Z]{2}$/.test(code) ? new Intl.DisplayNames(['en'], { type: 'region' }).of(code) : undefined;

/** Undefined when the lesson is not for a school class: the library has school books only. */
export function textbookSearch(lesson: {
  topic: string;
  /** The topic as the teacher asked for it, when `topic` may be a narrower focus Leo suggested. */
  asked?: string;
  request: string;
  audience: string;
  language: string;
  subject?: string;
  curriculum?: LessonCurriculum;
  teacher?: TeacherBoard;
}): TextbookSearch | undefined {
  const grade = lesson.audience.match(SCHOOL_CLASS);
  if (!grade || [grade[1], grade[2] ?? grade[1]].some((n) => Number(n) < 1 || Number(n) > 12))
    return undefined;
  const curriculum = lesson.curriculum ?? curriculumFromPrompt(lesson.request);
  const subject = curriculum?.subject ?? lesson.subject;
  // What the teacher wrote for this lesson wins over their profile. NCERT books are CBSE's.
  const board =
    curriculum?.board ??
    (/ncert/i.test(curriculum?.textbook ?? '') ? 'CBSE' : profileBoard(lesson.teacher?.board, Number(grade[1])));
  return {
    // A focus alone ("Drip Irrigation") misses the pages on the rest of what was asked for.
    query: [...new Set([curriculum?.chapterTitle, lesson.asked, lesson.topic])].filter(Boolean).join(': ').slice(0, 500),
    class: grade[2] ? `${grade[1]}-${grade[2]}` : grade[1]!,
    // Without a board, stay with the books of the country, never those of another one.
    ...(board
      ? { board }
      : { country: countryName(lesson.teacher?.country) ?? COUNTRY[lesson.language] ?? 'India' }),
    ...(subject ? { subject } : {}),
    limit: 5,
  };
}
