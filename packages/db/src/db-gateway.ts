/**
 * Client for the cPanel MySQL gateway (cpanel-api/public/index.php).
 *
 * GoDaddy blocks MySQL's port from outside, so server code sends SQL over HTTPS to one PHP file
 * that runs it next to the database. Every request is HMAC-signed with the environment's secret,
 * carries a fresh nonce, and is only valid for 60 seconds. Server-side only: the secret can run
 * any SQL on that environment's database.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

export type GatewayEnvName = 'prod' | 'staging';

export interface GatewayConfig {
  url: string;
  env: GatewayEnvName;
  secret: string;
  /** Per-request timeout. Defaults to 15 s. */
  timeoutMs?: number;
  /** Optional private-network address tried first (DB_GATEWAY_DIRECT_URL); development only. */
  directUrl?: string;
}

export type GatewayParam = null | boolean | number | string | Record<string, unknown> | unknown[];

export interface GatewayStatement {
  sql: string;
  params?: GatewayParam[];
}

export interface GatewayColumn {
  name: string;
  type: string;
  flags: string[];
  len: number;
}

export interface GatewayResult {
  columns?: GatewayColumn[];
  rows?: unknown[][];
  affectedRows: number;
  insertId: string | null;
}

export interface GatewayErrorBody {
  ok: false;
  error: string;
  message?: string;
  statementIndex?: number;
  sqlState?: string;
  code?: number;
  serverTime?: number;
}

/** Errors where the same request with a new nonce may succeed. */
const RETRYABLE = new Set(['database_unavailable', 'gateway_not_configured']);

export class GatewayError extends Error {
  readonly code: string;
  readonly status: number;
  readonly body: GatewayErrorBody | null;

  constructor(status: number, body: GatewayErrorBody | null, fallback?: string) {
    const code = body?.error ?? 'gateway_unreachable';
    super(
      `DB gateway: ${code}${body?.message ? ` (${body.message})` : fallback ? ` (${fallback})` : ''}`,
    );
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
    this.body = body;
  }

  /** True when the connection itself failed, so the request never reached the gateway. */
  notConnected = false;

  get retryable(): boolean {
    return this.status === 0 || RETRYABLE.has(this.code);
  }
}

/** Reads DB_GATEWAY_URL, DB_GATEWAY_ENV and DB_GATEWAY_SECRET. Throws when any is missing. */
export function gatewayConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): GatewayConfig {
  const url = env.DB_GATEWAY_URL?.trim();
  const name = env.DB_GATEWAY_ENV?.trim();
  const secret = env.DB_GATEWAY_SECRET?.trim();
  const missing = [
    !url && 'DB_GATEWAY_URL',
    !name && 'DB_GATEWAY_ENV',
    !secret && 'DB_GATEWAY_SECRET',
  ].filter(Boolean);
  if (missing.length) throw new Error(`DB gateway is not configured: set ${missing.join(', ')}`);
  if (name !== 'prod' && name !== 'staging') {
    throw new Error(`DB_GATEWAY_ENV must be "prod" or "staging", got "${name}"`);
  }
  if (!url!.startsWith('https://')) throw new Error('DB_GATEWAY_URL must use https://');
  const directUrl = directGatewayUrl(env);
  return { url: url!, env: name, secret: secret!, ...(directUrl ? { directUrl } : {}) };
}

/**
 * DB_GATEWAY_DIRECT_URL: an optional second address for the same gateway on a private network
 * (ZeroTier), tried first so local development skips the tunnel. Plain http is allowed only for
 * private addresses: ZeroTier encrypts the link and every request is signed. Ignored in production.
 */
function directGatewayUrl(env: Record<string, string | undefined>): string | undefined {
  const raw = env.DB_GATEWAY_DIRECT_URL?.trim();
  if (!raw || env.NODE_ENV === 'production') return undefined;
  let host: string;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
    host = parsed.hostname;
  } catch {
    throw new Error('DB_GATEWAY_DIRECT_URL must be an http(s) URL');
  }
  if (!PRIVATE_HOST.test(host)) {
    throw new Error('DB_GATEWAY_DIRECT_URL must be a private-network address (10.x, 172.16–31.x, 192.168.x, 100.64–127.x)');
  }
  return raw;
}

const PRIVATE_HOST =
  /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/;

/** Whether the direct address answered a connection check, and until when that holds. */
let directState: { usable: boolean; until: number } | undefined;
const DIRECT_UP_MS = 5 * 60_000;
const DIRECT_DOWN_MS = 60_000;
const DIRECT_PROBE_MS = 1_500;

/**
 * A bare TCP connection check, cached: an unreachable address costs at most 1.5 s a minute
 * instead of a 10 s connect timeout on every request. Sends nothing to the gateway.
 */
async function directUsable(url: string): Promise<boolean> {
  const now = Date.now();
  if (directState && now < directState.until) return directState.usable;
  const parsed = new URL(url);
  const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
  const { connect } = await import('node:net');
  const usable = await new Promise<boolean>((done) => {
    const socket = connect({ host: parsed.hostname, port });
    const finish = (ok: boolean) => {
      socket.destroy();
      done(ok);
    };
    socket.setTimeout(DIRECT_PROBE_MS, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
  directState = { usable, until: now + (usable ? DIRECT_UP_MS : DIRECT_DOWN_MS) };
  return usable;
}
/** Errors that mean the request never reached the server, so sending it elsewhere is safe. */
const NOT_CONNECTED = new Set([
  'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'EHOSTDOWN', 'ENOTFOUND', 'UND_ERR_CONNECT_TIMEOUT',
]);

/** The signed headers for one request body. Exposed for tests and the check script. */
export function signGatewayRequest(
  config: Pick<GatewayConfig, 'env' | 'secret'>,
  body: string,
  now: Date = new Date(),
  nonce: string = randomBytes(18).toString('base64url'),
): Record<string, string> {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const bodyHash = createHash('sha256').update(body).digest('hex');
  const signature = createHmac('sha256', config.secret)
    .update(`${config.env}\n${timestamp}\n${nonce}\n${bodyHash}`)
    .digest('hex');
  return {
    'Content-Type': 'application/json',
    'X-Gateway-Env': config.env,
    'X-Gateway-Timestamp': timestamp,
    'X-Gateway-Nonce': nonce,
    'X-Gateway-Signature': signature,
  };
}

/**
 * Runs 1 to 100 prepared statements in one HTTPS round trip. With `transaction`, they all commit
 * or none do. Retries once, with a new nonce, when the database was briefly unavailable.
 */
export async function gatewayQuery(
  statements: GatewayStatement[],
  options: {
    transaction?: boolean;
    config?: GatewayConfig;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<GatewayResult[]> {
  if (statements.length < 1 || statements.length > 100) {
    throw new Error('DB gateway: send between 1 and 100 statements');
  }
  const config = options.config ?? gatewayConfigFromEnv();
  const doFetch = options.fetchImpl ?? fetch;
  const body = JSON.stringify({
    statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })),
    transaction: options.transaction ?? false,
  });

  if (config.directUrl && (await directUsable(config.directUrl))) {
    try {
      return await send({ ...config, url: config.directUrl }, body, doFetch);
    } catch (error) {
      // Fall back only when the request never reached the gateway, so nothing can run twice.
      if (!(error instanceof GatewayError) || !error.notConnected) throw error;
      directState = { usable: false, until: Date.now() + DIRECT_DOWN_MS };
    }
  }

  let lastError: GatewayError | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await send(config, body, doFetch);
    } catch (error) {
      if (!(error instanceof GatewayError) || !error.retryable) throw error;
      lastError = error;
    }
  }
  throw lastError!;
}

async function send(
  config: GatewayConfig,
  body: string,
  doFetch: typeof fetch,
): Promise<GatewayResult[]> {
  let res: Response;
  try {
    res = await doFetch(config.url, {
      method: 'POST',
      headers: signGatewayRequest(config, body),
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(config.timeoutMs ?? 15_000),
    });
  } catch (error) {
    const failure = new GatewayError(0, null, error instanceof Error ? error.message : String(error));
    const code = (error as { cause?: { code?: string } })?.cause?.code;
    failure.notConnected = typeof code === 'string' && NOT_CONNECTED.has(code);
    throw failure;
  }

  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // The host's bot protection answers with a "One moment, please…" page instead of running PHP.
    const challenge = /request is being verified|One moment, please/i.test(text);
    throw new GatewayError(
      res.status,
      null,
      challenge
        ? `HTTP ${res.status}: the host's bot protection blocked the request with a challenge page. Exempt the gateway URL from it in cPanel.`
        : `HTTP ${res.status}, not JSON: ${text.slice(0, 120)}`,
    );
  }
  const parsed = json as {
    ok?: boolean;
    results?: GatewayResult[];
    error?: string;
  };
  if (parsed.ok === true && Array.isArray(parsed.results)) return parsed.results;
  const { results: _ignored, ...rest } = parsed;
  throw new GatewayError(res.status, {
    ...(rest as Partial<GatewayErrorBody>),
    ok: false,
    error: parsed.error ?? 'unknown_error',
  });
}

/** Turns a result's positional rows into objects keyed by column name. */
export function rowsToObjects<T = Record<string, unknown>>(result: GatewayResult): T[] {
  const names = (result.columns ?? []).map((c) => c.name);
  return (result.rows ?? []).map(
    (row) => Object.fromEntries(names.map((n, i) => [n, row[i]])) as T,
  );
}
