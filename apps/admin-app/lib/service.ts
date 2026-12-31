export const HISTORY_DAYS = 30;
/** Backups run daily; this leaves room for a slow or late one. */
export const BACKUP_LATE_HOURS = 30;
/** The daily job starts at 03:00 UTC, and hosts may start it up to an hour late. */
const DUE_HOUR = 5;

export interface DailyRun {
  at: string;
  failed: string[];
  /** Null for runs from before this was recorded. */
  seconds: number | null;
  did: { reminders: number; refills: number; plansEnded: number; accountsClosed: number };
}

/** One line for each day since the first run on record, newest first, so a missed day shows. */
export function historyDays(runs: DailyRun[], now: number): { day: string; runs: DailyRun[] }[] {
  if (!runs.length) return [];
  const byDay = new Map<string, DailyRun[]>();
  for (const run of runs) byDay.set(run.at.slice(0, 10), [...(byDay.get(run.at.slice(0, 10)) ?? []), run]);
  const first = [...byDay.keys()].sort()[0]!;
  const out: { day: string; runs: DailyRun[] }[] = [];
  for (let t = now; ; t -= 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day < first) return out;
    const found = byDay.get(day) ?? [];
    // Today's run may simply not have started yet.
    if (found.length || t !== now || new Date(now).getUTCHours() >= DUE_HOUR) out.push({ day, runs: found });
  }
}
