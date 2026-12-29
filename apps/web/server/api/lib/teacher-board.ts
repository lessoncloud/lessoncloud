import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { TeacherBoard } from './textbooks';

/** The board and country in a person's teaching profile. A lesson is never held up by a failure here. */
export async function teacherBoard(p: { userId: string }): Promise<TeacherBoard | undefined> {
  try {
    const [found] = await gatewayQuery([
      { sql: 'SELECT board, country FROM teacher_profiles WHERE user_id = ?', params: [p.userId] },
    ]);
    const row = found?.rows?.[0] as (string | null)[] | undefined;
    return row && { board: row[0] ?? null, country: row[1] ?? null };
  } catch {
    return undefined;
  }
}
