/** Sums for the analytics page that don't need the database, so they can be tested. */
export const WEEKS = 8;
const DAY = 86_400_000;

/** The Monday (UTC) that starts the week of `at`, as YYYY-MM-DD. */
export function weekOf(at: number): string {
  const day = Math.floor(at / DAY) * DAY;
  return new Date(day - ((new Date(day).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

export interface Cohort {
  week: string;
  joined: number;
  /** Per week after joining, the first being the week they joined: how many were back. Null: that week hasn't started. */
  active: (number | null)[];
}

/** Sign-up weeks, newest first, with every week listed even when nobody joined. The newest cell of each is still running. */
export function cohorts(joined: { week: string; n: number }[], active: { week: string; after: number; n: number }[], now: number): Cohort[] {
  const size = new Map(joined.map((j) => [j.week, j.n]));
  const seen = new Map(active.map((a) => [`${a.week} ${a.after}`, a.n]));
  const current = Date.parse(weekOf(now));
  return Array.from({ length: WEEKS }, (_, age) => {
    const week = new Date(current - age * 7 * DAY).toISOString().slice(0, 10);
    return { week, joined: size.get(week) ?? 0, active: Array.from({ length: WEEKS }, (_, after) => (after > age ? null : (seen.get(`${week} ${after}`) ?? 0))) };
  });
}

export type Health = 'new' | 'active' | 'fading' | 'quiet' | 'suspended';
export const HEALTH: Record<Health, { label: string; tone: 'good' | 'warn' | 'bad' | 'plain'; means: string }> = {
  active: { label: 'Active', tone: 'good', means: 'at least a quarter of its people used LessonCloud in the last 30 days' },
  fading: { label: 'Few people active', tone: 'warn', means: 'someone did, but fewer than a quarter' },
  quiet: { label: 'Quiet', tone: 'bad', means: 'nobody did' },
  new: { label: 'Getting started', tone: 'plain', means: 'added in the last 14 days and nobody has used it yet' },
  suspended: { label: 'Suspended', tone: 'bad', means: 'closed by an administrator' },
};
export function institutionHealth(i: { status: string; members: number; active: number; createdAt: string }, now: number): Health {
  if (i.status !== 'active') return 'suspended';
  if (i.active === 0) return now - Date.parse(i.createdAt) < 14 * DAY ? 'new' : 'quiet';
  return i.active * 4 >= i.members ? 'active' : 'fading';
}

/** "3 of 10" is honest where 30% would look precise. */
export const percent = (part: number, whole: number) => {
  if (!whole) return '—';
  const value = (100 * part) / whole;
  return value > 0 && value < 1 ? '<1%' : `${Math.round(value)}%`;
};
