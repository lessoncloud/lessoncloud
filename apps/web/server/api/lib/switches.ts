/** Applies the administrators' switches (`@lessoncloud/db/platform-switches`) to API requests. */
import { pausedMessage, switches, type Feature, type SwitchState } from '@lessoncloud/db/platform-switches';
import { AppError } from './errors';
import type { ApiRequest } from './router';

/** Still answered during maintenance: health checks, the status itself and signing out. */
const ALWAYS = /^\/api\/v1\/(health|status|auth\/logout(-all)?)$/;

/** Routes that belong to one feature. The other features are checked where their work starts. */
const ROUTES: Record<string, Feature> = {
  'POST /api/v1/auth/register': 'signup',
  'POST /api/v1/auth/individuals': 'signup',
  'POST /api/v1/auth/learners': 'signup',
  'POST /api/v1/auth/google/complete': 'signup',
  'POST /api/v1/learning/library/upload-intent': 'uploads',
  'POST /api/v1/learning/library/upload': 'uploads',
  'POST /api/v1/learning/library/:id/replace': 'uploads',
  'POST /api/v1/learning/sources/upload-intent': 'uploads',
  'POST /api/v1/learning/sources/upload': 'uploads',
  'POST /api/v1/assets/upload-intent': 'uploads',
  'POST /api/v1/learning/pictures': 'pictures',
};

const paused = (message: string) => new AppError(message, { statusCode: 503, code: 'FEATURE_PAUSED', expose: true });

/** Throws, with a message for the person, when the feature is paused. Call it before anything is written. */
export function assertFeatureOn(feature: Feature): void {
  const message = pausedMessage(feature);
  if (message) throw paused(message);
}

function refuse(state: SwitchState, path: string) {
  if (!state.maintenance || ALWAYS.test(path)) return;
  throw new AppError(state.maintenance.message, {
    statusCode: 503,
    code: 'MAINTENANCE',
    expose: true,
    details: { expectedEnd: state.maintenance.expectedEnd },
  });
}

/**
 * Runs in two steps so it costs no waiting: `before` starts reading the switches (and refuses at once
 * when they are already known), and `after` waits for them once the sign-in check is done.
 */
export const switchGate = {
  before(request: ApiRequest): Promise<SwitchState> | SwitchState {
    const state = switches();
    if (!(state instanceof Promise)) refuse(state, request.url.split('?')[0]!);
    return state;
  },
  async after(request: ApiRequest, route: string, reading: Promise<SwitchState> | SwitchState): Promise<void> {
    refuse(await reading, request.url.split('?')[0]!);
    const body = request.body as { purpose?: unknown } | undefined;
    const feature = route === 'POST /api/v1/auth/email-code' && body?.purpose === 'signup' ? 'signup' : ROUTES[route];
    if (feature) assertFeatureOn(feature);
  },
};
