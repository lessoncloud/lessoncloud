/**
 * Smart routing across the configured text models.
 *
 * Every self-hosted endpoint gets a live health record in this process: a circuit breaker that
 * opens after repeated transport failures, a latency average and an in-flight count. Each request
 * names its purpose, and the router orders the endpoints for that purpose:
 *
 * - chat / classify: the fastest healthy endpoint, so replies start streaming quickly;
 * - plan / draft: the configured primary first for consistent quality, spilling to the next
 *   endpoint when the primary is busier or unhealthy;
 * - review: a different model from the one that produced the work, so critique is independent;
 * - vision: the configured order (only endpoints configured for vision reach this point).
 *
 * Self-hosted endpoints always come before cloud fallbacks. An endpoint whose circuit is open is
 * tried only after every healthy one, never dropped: a single remaining endpoint is still used.
 */
export type TextPurpose = 'chat' | 'classify' | 'plan' | 'draft' | 'review' | 'vision';
export type RoutingStrategy = 'smart' | 'ordered';

export interface RoutableProvider {
  url: string;
  model: string;
  name: string;
  tier: 'local' | 'cloud';
}

interface Health {
  failures: number;
  openUntil: number;
  latencyMs: number;
  samples: number;
  inflight: number;
  lastError?: string;
  lastSuccessAt?: number;
}

const health = new Map<string, Health>();
const OPEN_AFTER = 2;
const BASE_COOLDOWN_MS = 10_000;
const MAX_COOLDOWN_MS = 120_000;

export const providerKey = (p: Pick<RoutableProvider, 'url' | 'model'>) => `${p.url}#${p.model}`;

function record(key: string): Health {
  let entry = health.get(key);
  if (!entry) {
    entry = { failures: 0, openUntil: 0, latencyMs: 0, samples: 0, inflight: 0 };
    health.set(key, entry);
  }
  return entry;
}

/** Failures that say nothing about the endpoint's health (bad output, a cancelled request). */
const qualityFailures = new Set([
  'Output validation failed',
  'Truncated generation',
  'Empty generation',
  'Unexpected tool calls',
]);

export function routeProviders<T extends RoutableProvider>(
  providers: readonly T[],
  options: { purpose?: TextPurpose; avoid?: readonly string[]; strategy?: RoutingStrategy } = {},
  now = Date.now(),
): T[] {
  if (options.strategy === 'ordered' || providers.length < 2) return [...providers];
  const purpose = options.purpose ?? 'draft';
  const avoid = new Set(options.avoid ?? []);
  const local = providers.filter((p) => p.tier === 'local');
  const cloud = providers.filter((p) => p.tier === 'cloud');
  const scored = local.map((provider, index) => {
    const h = health.get(providerKey(provider));
    const open = !!h && h.openUntil > now;
    let score = index * (purpose === 'plan' || purpose === 'draft' ? 2 : 0.5);
    if (h) {
      score += h.inflight * 1.5 + h.failures * 3;
      if ((purpose === 'chat' || purpose === 'classify') && h.samples) score += h.latencyMs / 2000;
    }
    if (purpose === 'review' && avoid.has(providerKey(provider))) score += 50;
    return { provider, score, open, index };
  });
  scored.sort((a, b) => Number(a.open) - Number(b.open) || a.score - b.score || a.index - b.index);
  const orderedCloud =
    purpose === 'review'
      ? [...cloud].sort(
          (a, b) => Number(avoid.has(providerKey(a))) - Number(avoid.has(providerKey(b))),
        )
      : cloud;
  return [...scored.map((s) => s.provider), ...orderedCloud];
}

export function beginAttempt(provider: RoutableProvider) {
  const entry = record(providerKey(provider));
  entry.inflight += 1;
  const started = Date.now();
  let settled = false;
  return {
    succeeded() {
      if (settled) return;
      settled = true;
      entry.inflight = Math.max(0, entry.inflight - 1);
      const elapsed = Date.now() - started;
      entry.latencyMs = entry.samples ? entry.latencyMs * 0.7 + elapsed * 0.3 : elapsed;
      entry.samples += 1;
      entry.failures = 0;
      entry.openUntil = 0;
      entry.lastError = undefined;
      entry.lastSuccessAt = Date.now();
    },
    failed(reason: string, aborted = false) {
      if (settled) return;
      settled = true;
      entry.inflight = Math.max(0, entry.inflight - 1);
      // A cancelled request or a malformed answer is not evidence that the endpoint is down.
      if (aborted || qualityFailures.has(reason)) return;
      entry.failures += 1;
      entry.lastError = reason;
      if (entry.failures >= OPEN_AFTER)
        entry.openUntil =
          Date.now() +
          Math.min(MAX_COOLDOWN_MS, BASE_COOLDOWN_MS * 2 ** (entry.failures - OPEN_AFTER));
    },
  };
}

export interface ProviderHealthView {
  name: string;
  model: string;
  origin: string;
  tier: 'local' | 'cloud';
  state: 'healthy' | 'degraded' | 'unavailable' | 'unknown';
  latencyMs: number | null;
  inflight: number;
  lastError: string | null;
}

/** A credential-free view for health checks and operators. */
export function providerHealth(
  providers: readonly RoutableProvider[],
  now = Date.now(),
): ProviderHealthView[] {
  return providers.map((p) => {
    const h = health.get(providerKey(p));
    return {
      name: p.name,
      model: p.model,
      origin: new URL(p.url).origin,
      tier: p.tier,
      state: !h
        ? 'unknown'
        : h.openUntil > now
          ? 'unavailable'
          : h.failures > 0
            ? 'degraded'
            : h.samples
              ? 'healthy'
              : 'unknown',
      latencyMs: h?.samples ? Math.round(h.latencyMs) : null,
      inflight: h?.inflight ?? 0,
      lastError: h?.lastError ?? null,
    };
  });
}

/** Tests only. */
export function resetRouterHealth() {
  health.clear();
}
