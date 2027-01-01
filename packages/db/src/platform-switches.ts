/**
 * Switches an administrator can flip without a deployment (`platform_switches`, migration 21):
 * features that can be paused, and maintenance mode. A row with `is_active` = 1 means paused.
 *
 * Each server keeps the answer for a few seconds, so a change reaches everyone within about a minute.
 * No table, or no answer from the database, means everything is on: a problem here must not close the site.
 */
import { gatewayQuery } from './db-gateway';

export const MAINTENANCE = 'maintenance';

export const FEATURES = {
  signup: {
    label: 'New sign-ups',
    stops: 'Nobody can create an account by email or Google. People with an account still sign in, and invitations from institutions still work.',
    message: 'New sign-ups are paused right now. Please try again later.',
  },
  ai: {
    label: 'All AI features',
    stops: 'Leo, lesson and simulation building, pictures, covers and the AI voice. Work already running finishes. Existing lessons still open and can be edited.',
    message: 'AI features are paused right now. Your saved work is safe. Please try again later.',
  },
  pictures: {
    label: 'AI pictures and covers',
    stops: 'Lessons are still written, without new pictures or covers.',
    message: 'AI pictures are paused right now. Please try again later.',
  },
  voice: {
    label: 'AI voice',
    stops: 'New recordings. Read aloud uses the device’s own voice instead.',
    message: 'The AI voice is paused right now.',
  },
  uploads: {
    label: 'File and model uploads',
    stops: 'New files and 3D models. Uploads already running finish.',
    message: 'Uploads are paused right now. Please try again later.',
  },
  sharing: {
    label: 'Public publishing and sharing',
    stops: 'Making a lesson public, and new public links or listings for simulations and models. What is already public stays public.',
    message: 'Public publishing is paused right now. Your work is saved. Please try again later.',
  },
  newsletters: {
    label: 'Newsletters',
    stops: 'Writing and sending newsletters. An issue being sent stops after the copies already on their way. Service emails, such as sign-in codes, still go out.',
    message: 'Newsletters are paused right now.',
  },
} as const;
export type Feature = keyof typeof FEATURES;
export const isFeature = (key: string): key is Feature => Object.hasOwn(FEATURES, key);

export const MAINTENANCE_MESSAGE = 'We’re doing some work on LessonCloud. Your saved lessons are safe.';

export interface Maintenance {
  message: string;
  /** When it should be over, as the administrator estimated it. It doesn't end by itself. */
  expectedEnd: string | null;
}
export interface SwitchState {
  maintenance: Maintenance | null;
  /** Paused features, with what people are told. */
  paused: ReadonlyMap<Feature, string>;
}

const FRESH_MS = 15_000;
/** Beyond this, wait for the database instead of answering from memory. */
const STALE_MS = 60_000;
const NONE: SwitchState = { maintenance: null, paused: new Map() };

let cache: { at: number; state: SwitchState } | null = null;
let loading: Promise<SwitchState> | null = null;
let ready = false;

export async function switchesReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    {
      sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('platform_switches', 'backup_runs')`,
      params: [],
    },
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 2);
}

export function readSwitches(rows: readonly (readonly unknown[])[]): SwitchState {
  let maintenance: Maintenance | null = null;
  const paused = new Map<Feature, string>();
  for (const [key, message, end] of rows) {
    const name = String(key);
    if (name === MAINTENANCE)
      maintenance = {
        message: message ? String(message) : MAINTENANCE_MESSAGE,
        expectedEnd: end ? new Date(`${String(end).replace(' ', 'T').replace(/Z$/, '')}Z`).toISOString() : null,
      };
    else if (isFeature(name)) paused.set(name, message ? String(message) : FEATURES[name].message);
  }
  return { maintenance, paused };
}

async function load(): Promise<SwitchState> {
  let state = cache?.state ?? NONE;
  try {
    if (await switchesReady()) {
      const [r] = await gatewayQuery([
        { sql: 'SELECT switch_key, message, expected_end FROM platform_switches WHERE is_active = 1', params: [] },
      ]);
      state = readSwitches(r?.rows ?? []);
    }
  } catch (error) {
    console.warn('[switches] not read, keeping the last known ones', (error as Error).message);
  }
  cache = { at: Date.now(), state };
  return state;
}

/** The switches in use: at once when they were read lately, otherwise after asking the database. */
export function switches(): SwitchState | Promise<SwitchState> {
  const age = cache ? Date.now() - cache.at : Infinity;
  if (cache && age < FRESH_MS) return cache.state;
  loading ??= load().finally(() => {
    loading = null;
  });
  return cache && age < STALE_MS ? cache.state : loading;
}

/** What people are told when a feature is paused, or null when it is on. Reads what `switches()` last found. */
export function pausedMessage(feature: Feature): string | null {
  const paused = cache?.state.paused;
  return paused?.get(feature) ?? (feature === 'pictures' || feature === 'voice' ? (paused?.get('ai') ?? null) : null);
}
