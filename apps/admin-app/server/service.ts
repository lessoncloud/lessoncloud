import 'server-only';
/** Maintenance mode, paused features, the daily job's history and the database backups. */
import { FEATURES, isFeature, MAINTENANCE, switchesReady, type Feature } from '@lessoncloud/db/platform-switches';
import { DAILY_JOB_DONE } from '@lessoncloud/db/team-alerts';
import { BACKUP_LATE_HOURS, HISTORY_DAYS, historyDays } from '@/lib/service';
import { iso, isoOf, json, maybe, num, read, sql, str } from './db';

export interface SwitchRow {
  message: string | null;
  expectedEnd: string | null;
  by: string | null;
  at: string;
}

/** What is switched off now. */
export async function serviceState() {
  const ready = await switchesReady();
  const paused = new Map<Feature, SwitchRow>();
  let maintenance: SwitchRow | null = null;
  if (ready) {
    const [rows] = await read(
      sql(`SELECT s.switch_key, s.message, s.expected_end, s.changed_at, u.full_name FROM platform_switches s LEFT JOIN users u ON u.id = s.changed_by WHERE s.is_active = 1`),
    );
    for (const row of rows) {
      const key = str(row.switch_key);
      const value = { message: maybe(row.message), expectedEnd: iso(row.expected_end), by: maybe(row.full_name), at: isoOf(row.changed_at) };
      if (key === MAINTENANCE) maintenance = value;
      else if (isFeature(key)) paused.set(key, value);
    }
  }
  return { ready, maintenance, paused };
}

export async function dailyJobHistory() {
  const [rows] = await read(
    sql(`SELECT created_at, details FROM platform_events WHERE action = '${DAILY_JOB_DONE}' AND created_at > UTC_TIMESTAMP(3) - INTERVAL ${HISTORY_DAYS} DAY ORDER BY created_at DESC LIMIT 200`),
  );
  return historyDays(
    rows.map((row) => {
      const d = json(row.details);
      return {
        at: isoOf(row.created_at),
        failed: Array.isArray(d.failed) ? d.failed.map(String) : [],
        seconds: typeof d.seconds === 'number' ? d.seconds : null,
        did: {
          reminders: num(d.reminders as never),
          refills: num(d.refills as never),
          plansEnded: num(d.plansEnded as never),
          accountsClosed: num(d.accountsClosed as never),
        },
      };
    }),
    Date.now(),
  );
}

export async function backupHistory() {
  if (!(await switchesReady())) return { ready: false, runs: [], lastGood: null, late: true, shrunk: false };
  const [rows, [good], sizes] = await read(
    sql(`SELECT id, IF(status = 'running' AND started_at < UTC_TIMESTAMP(3) - INTERVAL 6 HOUR, 'failed', status) AS status, started_at, finished_at, bytes, table_count, second_copy, error
           FROM backup_runs ORDER BY started_at DESC LIMIT 14`),
    sql(`SELECT finished_at, bytes, second_copy FROM backup_runs WHERE status = 'done' ORDER BY finished_at DESC LIMIT 1`),
    sql(`SELECT bytes FROM backup_runs WHERE status = 'done' ORDER BY finished_at DESC LIMIT 2`),
  );
  const at = iso(good?.finished_at);
  return {
    ready: true,
    runs: rows.map((r) => ({
      id: str(r.id), status: str(r.status) as 'running' | 'done' | 'failed', startedAt: isoOf(r.started_at), finishedAt: iso(r.finished_at),
      bytes: num(r.bytes), tables: num(r.table_count), secondCopy: num(r.second_copy) === 1, error: maybe(r.error),
    })),
    lastGood: at ? { at, bytes: num(good?.bytes), secondCopy: num(good?.second_copy) === 1 } : null,
    late: !at || Date.now() - Date.parse(at) > BACKUP_LATE_HOURS * 3_600_000,
    /** Half the size of the one before: probably lost data, or an incomplete copy. */
    shrunk: sizes.length === 2 && num(sizes[0]!.bytes) * 2 < num(sizes[1]!.bytes),
  };
}

/** For the overview: things that are switched off, and backups that are missing. */
export async function serviceAttention() {
  const [state, backups] = await Promise.all([serviceState(), backupHistory()]);
  return {
    maintenanceSince: state.maintenance?.at ?? null,
    paused: [...state.paused.keys()].map((key) => FEATURES[key].label),
    backup: !backups.lastGood ? ('none' as const) : backups.late ? ('late' as const) : null,
  };
}

/** For the daily check. Silent until a first backup has run, so it can't nag about one that was never set up. */
export async function backupNeedsAttention(): Promise<boolean> {
  const { runs, late } = await backupHistory();
  return runs.length > 0 && (late || runs[0]!.status === 'failed' || !!runs[0]!.error);
}
