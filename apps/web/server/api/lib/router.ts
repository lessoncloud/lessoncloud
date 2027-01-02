import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { Readable } from 'node:stream';

import type { AuthPrincipal, Permission } from '@lessoncloud/types';

import { parseDurationSeconds } from './duration';
import { ValidationError } from './errors';
import type { AccessTokenPayload } from '../plugins/auth';

export interface CookieSerializeOptions {
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: 'lax' | 'strict' | 'none' | boolean;
  readonly path?: string;
  /** A parent domain such as `.lessoncloud.app`; absent means host-only. */
  readonly domain?: string;
  readonly maxAge?: number;
  readonly expires?: Date;
}

export interface MultipartFieldPart {
  readonly type: 'field';
  readonly fieldname: string;
  readonly value: string;
}

export interface MultipartFilePart {
  readonly type: 'file';
  readonly fieldname: string;
  readonly filename: string;
  readonly mimetype: string;
  readonly file: Readable & { truncated?: boolean };
  toBuffer(): Promise<Buffer>;
}

export type MultipartPart = MultipartFieldPart | MultipartFilePart;

export interface JwtSignOptions {
  readonly expiresIn?: string | number;
  readonly algorithm?: 'HS256' | 'HS384' | 'HS512';
}

export interface RateLimitConfig {
  readonly max: number;
  readonly timeWindow: string | number;
}

export type RouteHook = (request: ApiRequest, reply: ApiReply) => unknown | Promise<unknown>;
export type PreValidationHook = (
  request: ApiRequest,
  reply: ApiReply,
) => unknown | Promise<unknown>;
export type OnSendHook = (
  request: ApiRequest,
  reply: ApiReply,
  payload: unknown,
) => unknown | Promise<unknown>;

export interface RouteOptions {
  readonly preHandler?: RouteHook | readonly RouteHook[];
  readonly bodyLimit?: number;
  readonly config?: {
    readonly rateLimit?: RateLimitConfig;
  };
}

export interface ApiLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface ApiRequest {
  readonly id: string;
  readonly method: string;
  readonly url: string;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly query: unknown;
  readonly params: unknown;
  readonly body: unknown;
  readonly cookies: Record<string, string | undefined>;
  readonly ip: string;
  readonly signal: AbortSignal;
  readonly log: ApiLogger;
  principal?: AuthPrincipal;
  /** Signed in, but the account is closed until a parent or guardian agrees; set by `optionalAuth`. */
  consentClosed?: boolean;
  parts(): AsyncIterable<MultipartPart>;
  file(options?: {
    limits?: { fileSize?: number; files?: number };
  }): Promise<MultipartFilePart | undefined>;
}

export interface ApiReply {
  code(statusCode: number): ApiReply;
  status(statusCode: number): ApiReply;
  header(name: string, value: string | number | readonly string[]): ApiReply;
  type(mime: string): ApiReply;
  setCookie(name: string, value: string, options?: CookieSerializeOptions): ApiReply;
  clearCookie(name: string, options?: CookieSerializeOptions): ApiReply;
  redirect(url: string, statusCode?: number): ApiReply;
  send(payload?: unknown): ApiReply;
}

export type ApiHandler = (request: ApiRequest, reply: ApiReply) => unknown | Promise<unknown>;
export type NotFoundHandler = (request: ApiRequest, reply: ApiReply) => unknown | Promise<unknown>;
export type ErrorHandler = (
  error: unknown,
  request: ApiRequest,
  reply: ApiReply,
) => unknown | Promise<unknown>;

export type ContentTypeParser = (
  request: ApiRequest,
  body: Buffer,
  done: (err: Error | null, result?: unknown) => void,
) => void;

export interface InjectOptions {
  readonly method?: string;
  readonly url: string;
  readonly headers?: Record<string, string | string[] | undefined>;
  readonly payload?: unknown;
  readonly remoteAddress?: string;
}

export interface InjectCookie {
  readonly name: string;
  readonly value: string;
  readonly path?: string;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: string;
  readonly maxAge?: number;
}

export interface InjectResponse {
  readonly statusCode: number;
  readonly body: string;
  readonly payload: string;
  readonly rawPayload: Buffer;
  readonly headers: Record<string, string | string[]>;
  readonly cookies: InjectCookie[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json<T = any>(): T;
}

export type PluginFunction<TOpts = Record<string, unknown>> = (
  app: ApiApp,
  options: TOpts,
) => unknown | Promise<unknown>;

export interface ApiApp {
  jwt: {
    sign(payload: Record<string, unknown>, options?: JwtSignOptions): string;
    verify<T = Record<string, unknown>>(token: string): T;
  };
  authenticate: (request: ApiRequest) => Promise<void>;
  optionalAuth: (request: ApiRequest) => Promise<void>;
  /** Like `authenticate`, but lets in a student whose parent or guardian hasn't agreed. */
  authenticateWaiting: (request: ApiRequest) => Promise<void>;
  requirePermission: (permission: Permission) => (request: ApiRequest) => Promise<void>;
  signAccessToken: (payload: AccessTokenPayload) => string;
  signOnboardingToken: (identity: {
    email: string;
    fullName: string;
    googleId: string;
    avatarUrl?: string;
    supabaseId?: string;
  }) => string;
  verifyOnboardingToken: (
    token: string | undefined,
  ) => { email: string; fullName: string; googleId: string; avatarUrl?: string; supabaseId?: string } | null;

  get(path: string, handler: ApiHandler): ApiApp;
  get(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;
  post(path: string, handler: ApiHandler): ApiApp;
  post(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;
  put(path: string, handler: ApiHandler): ApiApp;
  put(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;
  patch(path: string, handler: ApiHandler): ApiApp;
  patch(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;
  delete(path: string, handler: ApiHandler): ApiApp;
  delete(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;
  head(path: string, handler: ApiHandler): ApiApp;
  head(path: string, options: RouteOptions, handler: ApiHandler): ApiApp;

  register<TOpts = Record<string, unknown>>(
    plugin: PluginFunction<TOpts>,
    options?: TOpts & { prefix?: string },
  ): Promise<void>;

  addHook(name: 'preValidation', fn: PreValidationHook): void;
  addHook(name: 'preHandler', fn: RouteHook): void;
  addHook(name: 'onSend', fn: OnSendHook): void;
  addHook(name: 'onClose', fn: () => unknown | Promise<unknown>): void;

  removeContentTypeParser(contentType: string): void;
  addContentTypeParser(
    contentType: string,
    opts: { parseAs?: 'buffer' | 'string' },
    parser: ContentTypeParser,
  ): void;

  decorate<K extends keyof ApiApp>(name: K, value: ApiApp[K]): void;
  decorate(name: string, value: unknown): void;
  decorateRequest(name: string, defaultValue: unknown): void;
  hasRequestDecorator(name: string): boolean;

  setNotFoundHandler(handler: NotFoundHandler): void;
  setErrorHandler(handler: ErrorHandler): void;

  configureJwt(config: {
    secret: string;
    defaultExpiresIn: string;
    allowedAlgorithms?: readonly ('HS256' | 'HS384' | 'HS512')[];
  }): void;
  configureCors(config: {
    origins: readonly string[];
    credentials?: boolean;
    methods?: readonly string[];
  }): void;
  configureRateLimit(config: {
    max: number;
    timeWindow: string | number;
    allowList?: (request: ApiRequest) => boolean;
    keyGenerator?: (request: ApiRequest) => string;
  }): void;
  /**
   * Runs around every matched request: `before` ahead of reading its body, `after` once it is
   * authenticated and before its handler. Either may throw to refuse it.
   */
  configureGate<T>(gate: {
    before(request: ApiRequest): T | Promise<T>;
    after(request: ApiRequest, route: string, value: T | Promise<T>): Promise<void>;
  }): void;
  configureMultipart(limits: {
    fileSize: number;
    files?: number;
    fields?: number;
    parts?: number;
  }): void;

  getRoutes(): readonly { method: string; path: string }[];
  listen(options?: { readonly port?: number; readonly host?: string }): Promise<string>;
  ready(): Promise<void>;
  close(): Promise<void>;
  fetch(request: Request, meta?: { remoteAddress?: string }): Promise<Response>;
  inject(options: string | InjectOptions): Promise<InjectResponse>;
}

const DEFAULT_BODY_LIMIT = 1_048_576;

const JWT_ALGS: Record<'HS256' | 'HS384' | 'HS512', string> = {
  HS256: 'sha256',
  HS384: 'sha384',
  HS512: 'sha512',
};

function ttlToSeconds(ttl: string | number): number {
  if (typeof ttl === 'number') return Math.max(0, Math.floor(ttl));
  return parseDurationSeconds(ttl, 900);
}

function signJwtToken(
  payload: Record<string, unknown>,
  secret: string,
  options: JwtSignOptions & { defaultExpiresIn: string },
): string {
  const alg = options.algorithm ?? 'HS256';
  const nodeAlg = JWT_ALGS[alg];
  const now = Math.floor(Date.now() / 1000);
  const expSeconds =
    options.expiresIn !== undefined
      ? ttlToSeconds(options.expiresIn)
      : ttlToSeconds(options.defaultExpiresIn);
  const body = {
    ...payload,
    ...(payload.iat === undefined ? { iat: now } : {}),
    ...(payload.exp === undefined && expSeconds > 0 ? { exp: now + expSeconds } : {}),
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(body)).toString('base64url');
  const input = `${headerB64}.${payloadB64}`;
  const signature = createHmac(nodeAlg, secret).update(input).digest('base64url');
  return `${input}.${signature}`;
}

function verifyJwtToken<T>(
  token: string,
  secret: string,
  allowedAlgorithms: readonly ('HS256' | 'HS384' | 'HS512')[],
): T {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT');
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  let header: { alg?: string };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as { alg?: string };
  } catch {
    throw new Error('Malformed JWT header');
  }
  const alg = header.alg as 'HS256' | 'HS384' | 'HS512' | undefined;
  if (!alg || !allowedAlgorithms.includes(alg)) {
    throw new Error('Disallowed JWT algorithm');
  }
  const expected = createHmac(JWT_ALGS[alg], secret).update(`${headerB64}.${payloadB64}`).digest();
  const actual = Buffer.from(sigB64, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error('Invalid JWT signature');
  }
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;
  if (typeof payload.exp === 'number' && Math.floor(Date.now() / 1000) >= payload.exp) {
    throw new Error('JWT expired');
  }
  return payload as T;
}

export function parseCookieHeader(header: string | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const raw = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

function serializeSetCookie(
  name: string,
  value: string,
  options: CookieSerializeOptions = {},
): string {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path ?? '/'}`);
  if (options.domain) segments.push(`Domain=${options.domain}`);
  if (options.maxAge !== undefined) segments.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) segments.push(`Expires=${options.expires.toUTCString()}`);
  if (options.httpOnly) segments.push('HttpOnly');
  if (options.secure) segments.push('Secure');
  if (options.sameSite) {
    const val =
      options.sameSite === true
        ? 'Strict'
        : options.sameSite.charAt(0).toUpperCase() + options.sameSite.slice(1);
    segments.push(`SameSite=${val}`);
  }
  return segments.join('; ');
}

function parseQueryParams(searchParams: URLSearchParams): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of searchParams.keys()) {
    const values = searchParams.getAll(key);
    out[key] = values.length > 1 ? values : (values[0] ?? '');
  }
  return out;
}

function normalizePath(path: string): string {
  if (!path) return '/';
  const collapsed = path.replace(/\/+/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) return collapsed.slice(0, -1);
  return collapsed;
}

function joinPaths(prefix: string, routePath: string): string {
  const p = prefix === '/' ? '' : prefix.replace(/\/+$/, '');
  const r = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return normalizePath(`${p}${r}`);
}

interface CompiledRoute {
  readonly method: string;
  readonly path: string;
  readonly segments: readonly string[];
  readonly options: RouteOptions;
  readonly handler: ApiHandler;
  readonly scope: ScopeState;
}

interface ScopeState {
  prefix: string;
  preValidationHooks: PreValidationHook[];
  preHandlerHooks: RouteHook[];
  onSendHooks: OnSendHook[];
  rawJsonParser: boolean;
  customJsonParser?: ContentTypeParser;
}

function matchPath(
  routeSegments: readonly string[],
  requestSegments: readonly string[],
): Record<string, string> | null {
  if (routeSegments.length !== requestSegments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < routeSegments.length; i++) {
    const expected = routeSegments[i]!;
    const actual = requestSegments[i]!;
    if (expected.startsWith(':')) {
      const name = expected.slice(1);
      try {
        params[name] = decodeURIComponent(actual);
      } catch {
        params[name] = actual;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

class MutableReply implements ApiReply {
  statusCode = 200;
  readonly headers = new Headers();
  readonly setCookies: string[] = [];
  sent = false;
  payload: unknown = undefined;
  explicitType?: string;

  code(statusCode: number): ApiReply {
    this.statusCode = statusCode;
    return this;
  }
  status(statusCode: number): ApiReply {
    this.statusCode = statusCode;
    return this;
  }
  header(name: string, value: string | number | readonly string[]): ApiReply {
    const lower = name.toLowerCase();
    if (lower === 'set-cookie') {
      const items = Array.isArray(value) ? value : [String(value)];
      this.setCookies.push(...items.map(String));
    } else if (Array.isArray(value)) {
      this.headers.delete(lower);
      for (const item of value) this.headers.append(lower, String(item));
    } else {
      this.headers.set(lower, String(value));
    }
    return this;
  }
  type(mime: string): ApiReply {
    this.explicitType = mime;
    this.headers.set('content-type', mime);
    return this;
  }
  setCookie(name: string, value: string, options?: CookieSerializeOptions): ApiReply {
    this.setCookies.push(serializeSetCookie(name, value, options));
    return this;
  }
  clearCookie(name: string, options?: CookieSerializeOptions): ApiReply {
    this.setCookies.push(
      serializeSetCookie(name, '', {
        ...options,
        maxAge: 0,
        expires: new Date(0),
      }),
    );
    return this;
  }
  redirect(url: string, statusCode = 302): ApiReply {
    this.statusCode = statusCode;
    this.headers.set('location', url);
    this.sent = true;
    this.payload = '';
    return this;
  }
  send(payload?: unknown): ApiReply {
    this.sent = true;
    this.payload = payload;
    return this;
  }
}

export function createApiApp(options?: { logger?: boolean }): ApiApp {
  const logEnabled = options?.logger ?? false;
  const logger: ApiLogger = logEnabled
    ? {
        info: (...args) => console.info(...args),
        warn: (...args) => console.warn(...args),
        error: (...args) => console.error(...args),
      }
    : {
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      };

  const routes: CompiledRoute[] = [];
  const staticRoutes = new Map<string, CompiledRoute>();
  const dynamicRoutes = new Map<string, Map<number, CompiledRoute[]>>();
  const onCloseHooks: (() => unknown | Promise<unknown>)[] = [];
  const servers: Server[] = [];
  const requestDecorators = new Map<string, unknown>();
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  let jwtConfig = {
    secret: '',
    defaultExpiresIn: '15m',
    allowedAlgorithms: ['HS256'] as readonly ('HS256' | 'HS384' | 'HS512')[],
  };
  let corsConfig: {
    origins: readonly string[];
    credentials: boolean;
    methods: readonly string[];
  } | null = null;
  let globalRateLimit: {
    max: number;
    timeWindowMs: number;
    allowList?: (request: ApiRequest) => boolean;
    keyGenerator: (request: ApiRequest) => string;
  } | null = null;
  let gate: {
    before(request: ApiRequest): unknown;
    after(request: ApiRequest, route: string, value: unknown): Promise<void>;
  } | null = null;
  let multipartLimits = {
    fileSize: 200 * 1024 * 1024,
    files: 1,
    fields: 25,
    parts: 30,
  };

  let notFoundHandler: NotFoundHandler = (_request, reply) =>
    reply.status(404).send({ statusCode: 404, code: 'NOT_FOUND', message: 'Route not found' });
  let errorHandler: ErrorHandler = (error, _request, reply) => {
    const status =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode: number }).statusCode)
        : 500;
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : undefined;
    const message = error instanceof Error ? error.message : 'Internal server error';
    return reply.status(status).send({ statusCode: status, ...(code ? { code } : {}), message });
  };

  const rootScope: ScopeState = {
    prefix: '',
    preValidationHooks: [],
    preHandlerHooks: [],
    onSendHooks: [],
    rawJsonParser: false,
  };

  function checkRateLimit(
    bucketKey: string,
    max: number,
    windowMs: number,
  ): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    if (rateBuckets.size > 4096) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    const existing = rateBuckets.get(bucketKey);
    if (!existing || now >= existing.resetAt) {
      rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, max - 1), retryAfterSeconds: 0 };
    }
    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, max - existing.count),
      retryAfterSeconds: 0,
    };
  }

  function buildScopedApp(scope: ScopeState): ApiApp {
    function addRoute(
      method: string,
      path: string,
      optOrHandler: RouteOptions | ApiHandler,
      maybeHandler?: ApiHandler,
    ): ApiApp {
      const routeOptions = typeof optOrHandler === 'function' ? {} : optOrHandler;
      const handler = typeof optOrHandler === 'function' ? optOrHandler : maybeHandler!;
      const fullPath = joinPaths(scope.prefix, path);
      const segments = fullPath === '/' ? [] : fullPath.slice(1).split('/');
      const normalizedMethod = method.toUpperCase();
      const compiled: CompiledRoute = {
        method: normalizedMethod,
        path: fullPath,
        segments,
        options: routeOptions,
        handler,
        scope,
      };
      routes.push(compiled);
      if (!segments.some((seg) => seg.startsWith(':'))) {
        staticRoutes.set(`${normalizedMethod}:${fullPath}`, compiled);
      } else {
        let byLength = dynamicRoutes.get(normalizedMethod);
        if (!byLength) {
          byLength = new Map();
          dynamicRoutes.set(normalizedMethod, byLength);
        }
        let bucket = byLength.get(segments.length);
        if (!bucket) {
          bucket = [];
          byLength.set(segments.length, bucket);
        }
        bucket.push(compiled);
      }
      return scopedApp;
    }

    const scopedApp: ApiApp = {
      jwt: {
        sign(payload, opts) {
          return signJwtToken(payload, jwtConfig.secret, {
            ...opts,
            defaultExpiresIn: jwtConfig.defaultExpiresIn,
          });
        },
        verify<T>(token: string): T {
          return verifyJwtToken<T>(token, jwtConfig.secret, jwtConfig.allowedAlgorithms);
        },
      },
      authenticate: async () => {
        throw new Error('authPlugin not registered');
      },
      optionalAuth: async () => {
        throw new Error('authPlugin not registered');
      },
      authenticateWaiting: async () => {
        throw new Error('authPlugin not registered');
      },
      requirePermission: () => async () => {
        throw new Error('authPlugin not registered');
      },
      signAccessToken: () => {
        throw new Error('authPlugin not registered');
      },
      signOnboardingToken: () => {
        throw new Error('authPlugin not registered');
      },
      verifyOnboardingToken: () => null,

      get: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) => addRoute('GET', p, a, b),
      post: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) => addRoute('POST', p, a, b),
      put: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) => addRoute('PUT', p, a, b),
      patch: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) =>
        addRoute('PATCH', p, a, b),
      delete: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) =>
        addRoute('DELETE', p, a, b),
      head: (p: string, a: RouteOptions | ApiHandler, b?: ApiHandler) => addRoute('HEAD', p, a, b),

      async register<TOpts = Record<string, unknown>>(
        plugin: PluginFunction<TOpts>,
        pluginOptions?: TOpts & { prefix?: string },
      ) {
        const childPrefix = pluginOptions?.prefix
          ? joinPaths(scope.prefix, pluginOptions.prefix)
          : scope.prefix;
        const childScope: ScopeState = {
          prefix: childPrefix,
          preValidationHooks: [...scope.preValidationHooks],
          preHandlerHooks: [...scope.preHandlerHooks],
          onSendHooks: [...scope.onSendHooks],
          rawJsonParser: scope.rawJsonParser,
          customJsonParser: scope.customJsonParser,
        };
        const childApp = buildScopedApp(childScope);
        // Share decorated auth methods from the parent app down into plugin child scopes.
        childApp.authenticate = scopedApp.authenticate;
        childApp.optionalAuth = scopedApp.optionalAuth;
        childApp.authenticateWaiting = scopedApp.authenticateWaiting;
        childApp.requirePermission = scopedApp.requirePermission;
        childApp.signAccessToken = scopedApp.signAccessToken;
        childApp.signOnboardingToken = scopedApp.signOnboardingToken;
        childApp.verifyOnboardingToken = scopedApp.verifyOnboardingToken;
        await plugin(childApp, (pluginOptions ?? {}) as TOpts);
        // Re-sync auth methods onto current app if plugin acted as a decorator provider (authPlugin).
        scopedApp.authenticate = childApp.authenticate;
        scopedApp.optionalAuth = childApp.optionalAuth;
        scopedApp.authenticateWaiting = childApp.authenticateWaiting;
        scopedApp.requirePermission = childApp.requirePermission;
        scopedApp.signAccessToken = childApp.signAccessToken;
        scopedApp.signOnboardingToken = childApp.signOnboardingToken;
        scopedApp.verifyOnboardingToken = childApp.verifyOnboardingToken;
      },

      addHook(name, fn) {
        if (name === 'preValidation') scope.preValidationHooks.push(fn as PreValidationHook);
        else if (name === 'preHandler') scope.preHandlerHooks.push(fn as RouteHook);
        else if (name === 'onSend') scope.onSendHooks.push(fn as OnSendHook);
        else if (name === 'onClose') onCloseHooks.push(fn as () => unknown | Promise<unknown>);
      },

      removeContentTypeParser(contentType) {
        if (contentType === 'application/json') {
          scope.rawJsonParser = true;
          scope.customJsonParser = undefined;
        }
      },
      addContentTypeParser(contentType, _opts, parser) {
        if (contentType === 'application/json') {
          scope.rawJsonParser = true;
          scope.customJsonParser = parser;
        }
      },

      decorate(name: string, value: unknown) {
        (scopedApp as unknown as Record<string, unknown>)[name] = value;
        (rootApp as unknown as Record<string, unknown>)[name] = value;
      },
      decorateRequest(name: string, defaultValue: unknown) {
        requestDecorators.set(name, defaultValue);
      },
      hasRequestDecorator(name: string) {
        return name === 'cookies' || requestDecorators.has(name);
      },

      setNotFoundHandler(handler) {
        notFoundHandler = handler;
      },
      setErrorHandler(handler) {
        errorHandler = handler;
      },

      configureJwt(config) {
        jwtConfig = {
          secret: config.secret,
          defaultExpiresIn: config.defaultExpiresIn,
          allowedAlgorithms: config.allowedAlgorithms ?? ['HS256'],
        };
      },
      configureCors(config) {
        corsConfig = {
          origins: config.origins,
          credentials: config.credentials ?? true,
          methods: config.methods ?? ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
        };
      },
      configureRateLimit(config) {
        globalRateLimit = {
          max: config.max,
          timeWindowMs: ttlToSeconds(config.timeWindow) * 1000,
          allowList: config.allowList,
          keyGenerator: config.keyGenerator ?? ((r) => r.ip),
        };
      },
      configureGate(config) {
        gate = config as typeof gate;
      },
      configureMultipart(limits) {
        multipartLimits = {
          fileSize: limits.fileSize,
          files: limits.files ?? 1,
          fields: limits.fields ?? 25,
          parts: limits.parts ?? 30,
        };
      },

      getRoutes() {
        return routes.map((r) => ({ method: r.method, path: r.path }));
      },

      async ready() {
        // Routes are compiled synchronously during registration.
      },

      async listen(listenOptions?: { readonly port?: number; readonly host?: string }) {
        const port = listenOptions?.port ?? 0;
        const host = listenOptions?.host ?? '127.0.0.1';
        const server = createServer(async (req, res) => {
          const abort = new AbortController();
          res.on('close', () => abort.abort());
          const url = `http://${host}:${(server.address() as { port: number }).port}${req.url ?? '/'}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (v === undefined) continue;
            if (Array.isArray(v)) {
              for (const item of v) headers.append(k, item);
            } else {
              headers.set(k, v);
            }
          }
          const hasBody = !['GET', 'HEAD'].includes((req.method ?? 'GET').toUpperCase());
          let body: ArrayBuffer | undefined;
          if (hasBody) {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(Buffer.from(chunk));
            const concat = Buffer.concat(chunks);
            body = concat.buffer.slice(concat.byteOffset, concat.byteOffset + concat.byteLength);
          }
          const webRes = await handleWebRequest(
            new Request(url, {
              method: req.method ?? 'GET',
              headers,
              body,
              signal: abort.signal,
            }),
            { remoteAddress: req.socket.remoteAddress },
          );
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            if (key !== 'set-cookie') res.setHeader(key, value);
          });
          const cookies = webRes.headers.getSetCookie();
          if (cookies.length > 0) res.setHeader('set-cookie', cookies);
          if (!webRes.body) {
            res.end();
            return;
          }
          const reader = webRes.body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done || abort.signal.aborted) break;
              res.write(Buffer.from(value));
            }
          } catch {
            // Connection closed by client.
          } finally {
            await reader.cancel().catch(() => undefined);
            if (!res.writableEnded) res.end();
          }
        });
        servers.push(server);
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(port, host, () => resolve());
        });
        const addr = server.address() as { port: number; address: string };
        const boundHost = addr.address.includes(':') ? `[${addr.address}]` : addr.address;
        return `http://${boundHost}:${addr.port}`;
      },

      async close() {
        for (const server of servers) {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
        for (const hook of onCloseHooks) await hook();
      },

      async fetch(webRequest, meta) {
        return handleWebRequest(webRequest, meta);
      },

      async inject(input) {
        const opts: InjectOptions = typeof input === 'string' ? { url: input } : input;
        const method = (opts.method ?? 'GET').toUpperCase();
        const url = opts.url.startsWith('http')
          ? opts.url
          : `http://localhost${opts.url.startsWith('/') ? opts.url : `/${opts.url}`}`;
        const headers = new Headers();
        let hasContentType = false;
        if (opts.headers) {
          for (const [k, v] of Object.entries(opts.headers)) {
            if (v === undefined) continue;
            if (k.toLowerCase() === 'content-type') hasContentType = true;
            if (Array.isArray(v)) {
              for (const item of v) headers.append(k, item);
            } else {
              headers.set(k, v);
            }
          }
        }
        let body: BodyInit | undefined;
        if (!['GET', 'HEAD'].includes(method) && opts.payload !== undefined) {
          if (Buffer.isBuffer(opts.payload) || opts.payload instanceof Uint8Array) {
            body = new Uint8Array(opts.payload);
          } else if (typeof opts.payload === 'string') {
            body = opts.payload;
          } else {
            if (!hasContentType) headers.set('content-type', 'application/json');
            body = JSON.stringify(opts.payload);
          }
        }
        const webReq = new Request(url, { method, headers, body });
        const webRes = await handleWebRequest(webReq, { remoteAddress: opts.remoteAddress });
        const rawPayload = Buffer.from(await webRes.arrayBuffer());
        const textBody = rawPayload.toString('utf8');
        const outHeaders: Record<string, string | string[]> = {};
        webRes.headers.forEach((value, key) => {
          if (key === 'set-cookie') return;
          outHeaders[key] = value;
        });
        const setCookieValues = webRes.headers.getSetCookie();
        if (setCookieValues.length > 0) {
          outHeaders['set-cookie'] = setCookieValues;
        }
        const parsedCookies: InjectCookie[] = setCookieValues.map((header) => {
          const segments = header.split(';').map((s) => s.trim());
          const first = segments[0] ?? '';
          const eq = first.indexOf('=');
          const cookie: {
            name: string;
            value: string;
            path?: string;
            httpOnly?: boolean;
            secure?: boolean;
            sameSite?: string;
            maxAge?: number;
          } = {
            name: eq >= 0 ? first.slice(0, eq) : first,
            value: eq >= 0 ? decodeURIComponent(first.slice(eq + 1)) : '',
          };
          for (const attr of segments.slice(1)) {
            const lower = attr.toLowerCase();
            if (lower === 'httponly') cookie.httpOnly = true;
            else if (lower === 'secure') cookie.secure = true;
            else if (lower.startsWith('path=')) cookie.path = attr.slice(5);
            else if (lower.startsWith('samesite=')) cookie.sameSite = attr.slice(9).toLowerCase();
            else if (lower.startsWith('max-age=')) cookie.maxAge = Number(attr.slice(8));
          }
          return cookie;
        });
        return {
          statusCode: webRes.status,
          body: textBody,
          payload: textBody,
          rawPayload,
          headers: outHeaders,
          cookies: parsedCookies,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          json<T = any>(): T {
            return JSON.parse(textBody) as T;
          },
        };
      },
    };

    return scopedApp;
  }

  const rootApp = buildScopedApp(rootScope);

  async function parseBodyForRequest(
    webRequest: Request,
    rawBytes: Buffer | null,
    reqObj: ApiRequest,
    scope: ScopeState,
    bodyLimit: number,
  ): Promise<unknown> {
    if (['GET', 'HEAD'].includes(webRequest.method)) return undefined;
    if (!rawBytes || rawBytes.length === 0) return undefined;
    if (rawBytes.length > bodyLimit) {
      const err = new Error('Request body is too large') as Error & {
        statusCode: number;
        code: string;
      };
      err.statusCode = 413;
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    const contentType =
      webRequest.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    if (contentType === 'application/json') {
      if (scope.rawJsonParser) {
        if (scope.customJsonParser) {
          return new Promise((resolve, reject) => {
            scope.customJsonParser!(reqObj, rawBytes, (err, res) =>
              err ? reject(err) : resolve(res),
            );
          });
        }
        return rawBytes;
      }
      try {
        return JSON.parse(rawBytes.toString('utf8'));
      } catch {
        const err = new Error('Invalid JSON request body') as Error & {
          statusCode: number;
          code: string;
        };
        err.statusCode = 400;
        err.code = 'BAD_REQUEST';
        throw err;
      }
    }
    if (contentType.startsWith('text/')) return rawBytes.toString('utf8');
    return undefined;
  }

  function applyCorsHeaders(origin: string | null, headers: Headers): void {
    if (!corsConfig || !origin) return;
    if (corsConfig.origins.includes('*') || corsConfig.origins.includes(origin)) {
      headers.set('access-control-allow-origin', origin);
      if (corsConfig.credentials) headers.set('access-control-allow-credentials', 'true');
      headers.append('vary', 'Origin');
    }
  }

  async function finalizeResponse(
    method: string,
    reply: MutableReply,
    origin: string | null,
  ): Promise<Response> {
    if (reply.payload instanceof Response) {
      applyCorsHeaders(origin, reply.payload.headers);
      for (const sc of reply.setCookies) reply.payload.headers.append('set-cookie', sc);
      return reply.payload;
    }
    applyCorsHeaders(origin, reply.headers);
    for (const sc of reply.setCookies) reply.headers.append('set-cookie', sc);

    if (method === 'HEAD' || reply.statusCode === 204 || reply.statusCode === 304) {
      if (reply.payload instanceof Readable) reply.payload.destroy();
      return new Response(null, { status: reply.statusCode, headers: reply.headers });
    }

    const payload = reply.payload;
    if (payload === undefined || payload === null) {
      if (reply.sent && payload === undefined) {
        return new Response(null, { status: reply.statusCode, headers: reply.headers });
      }
      if (!reply.headers.has('content-type')) {
        reply.headers.set('content-type', 'application/json; charset=utf-8');
      }
      return new Response(JSON.stringify(payload), {
        status: reply.statusCode,
        headers: reply.headers,
      });
    }

    if (payload instanceof Readable) {
      if (!reply.headers.has('content-type')) {
        reply.headers.set('content-type', 'application/octet-stream');
      }
      return new Response(Readable.toWeb(payload) as ReadableStream, {
        status: reply.statusCode,
        headers: reply.headers,
      });
    }
    if (payload instanceof ReadableStream) {
      return new Response(payload, { status: reply.statusCode, headers: reply.headers });
    }
    if (Buffer.isBuffer(payload) || payload instanceof Uint8Array) {
      if (!reply.headers.has('content-type')) {
        reply.headers.set('content-type', 'application/octet-stream');
      }
      return new Response(new Uint8Array(payload), {
        status: reply.statusCode,
        headers: reply.headers,
      });
    }
    if (typeof payload === 'string') {
      if (!reply.headers.has('content-type')) {
        reply.headers.set('content-type', 'text/plain; charset=utf-8');
      }
      return new Response(payload, { status: reply.statusCode, headers: reply.headers });
    }

    if (!reply.headers.has('content-type')) {
      reply.headers.set('content-type', 'application/json; charset=utf-8');
    }
    return new Response(JSON.stringify(payload), {
      status: reply.statusCode,
      headers: reply.headers,
    });
  }

  async function handleWebRequest(
    webRequest: Request,
    meta?: { remoteAddress?: string },
  ): Promise<Response> {
    const parsedUrl = new URL(webRequest.url, 'http://localhost');
    const method = webRequest.method.toUpperCase();
    const requestPath = normalizePath(parsedUrl.pathname);
    const requestSegments = requestPath === '/' ? [] : requestPath.slice(1).split('/');

    const origin = webRequest.headers.get('origin');
    if (method === 'OPTIONS' && corsConfig) {
      const headers = new Headers();
      applyCorsHeaders(origin, headers);
      headers.set('access-control-allow-methods', corsConfig.methods.join(', '));
      headers.set(
        'access-control-allow-headers',
        webRequest.headers.get('access-control-request-headers') ??
          'content-type, authorization, x-request-id, last-event-id',
      );
      return new Response(null, { status: 204, headers });
    }

    const headerRecord: Record<string, string | string[] | undefined> = {};
    webRequest.headers.forEach((value, key) => {
      headerRecord[key.toLowerCase()] = value;
    });
    const requestIdHeader = webRequest.headers.get('x-request-id');
    const reqId = requestIdHeader && requestIdHeader.length > 0 ? requestIdHeader : randomUUID();

    const forwardedFor = webRequest.headers.get('x-forwarded-for');
    const ip =
      meta?.remoteAddress ??
      // Set by the host (Railway); X-Forwarded-For can come from the visitor.
      webRequest.headers.get('x-real-ip') ??
      forwardedFor?.split(',')[0]?.trim() ??
      '127.0.0.1';

    let matchedRoute: CompiledRoute | null = null;
    let matchedParams: Record<string, string> = {};
    const searchMethods = method === 'HEAD' ? ['HEAD', 'GET'] : [method];
    for (const candidateMethod of searchMethods) {
      const exact = staticRoutes.get(`${candidateMethod}:${requestPath}`);
      if (exact) {
        matchedRoute = exact;
        break;
      }
      const candidates = dynamicRoutes.get(candidateMethod)?.get(requestSegments.length);
      if (!candidates) continue;
      for (const route of candidates) {
        const params = matchPath(route.segments, requestSegments);
        if (params !== null) {
          matchedRoute = route;
          matchedParams = params;
          break;
        }
      }
      if (matchedRoute) break;
    }

    const contentType =
      webRequest.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    const isMultipart = contentType === 'multipart/form-data';

    let formDataPromise: Promise<FormData> | null = null;
    function loadFormData(): Promise<FormData> {
      if (!formDataPromise) {
        if (!isMultipart) {
          return Promise.reject(new ValidationError('Request is not multipart/form-data'));
        }
        formDataPromise = webRequest.formData().catch((cause) => {
          throw new ValidationError('Malformed multipart upload', {
            cause: cause instanceof Error ? cause.message : String(cause),
          });
        });
      }
      return formDataPromise;
    }

    function toMultipartPart(
      fieldname: string,
      entry: FormDataEntryValue,
      fileLimit: number,
    ): MultipartPart {
      if (typeof entry === 'string') {
        return { type: 'field', fieldname, value: entry };
      }
      const truncated = entry.size > fileLimit;
      const sliced = truncated ? entry.slice(0, fileLimit) : entry;
      const stream = Readable.fromWeb(
        sliced.stream() as unknown as import('node:stream/web').ReadableStream,
      ) as Readable & { truncated?: boolean };
      stream.truncated = truncated;
      return {
        type: 'file',
        fieldname,
        filename: entry.name || 'upload',
        mimetype: entry.type || 'application/octet-stream',
        file: stream,
        async toBuffer() {
          const ab = await sliced.arrayBuffer();
          return Buffer.from(ab);
        },
      };
    }

    const reply = new MutableReply();
    const request: ApiRequest = {
      id: reqId,
      method,
      url: `${parsedUrl.pathname}${parsedUrl.search}`,
      headers: headerRecord,
      query: parseQueryParams(parsedUrl.searchParams),
      params: matchedParams,
      body: undefined,
      cookies: parseCookieHeader(webRequest.headers.get('cookie') ?? undefined),
      ip,
      signal: webRequest.signal,
      log: logger,
      principal: undefined,
      async *parts() {
        const fd = await loadFormData();
        let fileCount = 0;
        let partCount = 0;
        for (const [fieldname, value] of fd.entries()) {
          partCount++;
          if (partCount > multipartLimits.parts) {
            throw new ValidationError('Too many multipart fields');
          }
          if (typeof value !== 'string') {
            fileCount++;
            if (fileCount > multipartLimits.files) {
              continue;
            }
          }
          yield toMultipartPart(fieldname, value, multipartLimits.fileSize);
        }
      },
      async file(opts) {
        const fd = await loadFormData();
        const fileLimit = opts?.limits?.fileSize ?? multipartLimits.fileSize;
        for (const [fieldname, value] of fd.entries()) {
          if (typeof value !== 'string') {
            return toMultipartPart(fieldname, value, fileLimit) as MultipartFilePart;
          }
        }
        return undefined;
      },
    };

    try {
      if (!matchedRoute) {
        const result = await notFoundHandler(request, reply);
        if (!reply.sent && result !== undefined) reply.send(result);
        return await finalizeResponse(method, reply, origin);
      }

      if (globalRateLimit && !globalRateLimit.allowList?.(request)) {
        const routeLimit = matchedRoute.options.config?.rateLimit;
        const max = routeLimit?.max ?? globalRateLimit.max;
        const windowMs = routeLimit
          ? ttlToSeconds(routeLimit.timeWindow) * 1000
          : globalRateLimit.timeWindowMs;
        const keyBase = globalRateLimit.keyGenerator(request);
        const key = routeLimit ? `${matchedRoute.method}:${matchedRoute.path}:${keyBase}` : keyBase;
        const rate = checkRateLimit(key, max, windowMs);
        reply.header('x-ratelimit-limit', String(max));
        reply.header('x-ratelimit-remaining', String(rate.remaining));
        if (!rate.allowed) {
          reply.header('retry-after', String(rate.retryAfterSeconds));
          const err = new Error(
            `Rate limit exceeded, retry in ${rate.retryAfterSeconds} seconds`,
          ) as Error & { statusCode: number; code: string };
          err.statusCode = 429;
          err.code = 'RATE_LIMITED';
          throw err;
        }
      }

      const gated = gate?.before(request);
      // It is awaited later; a refusal before then must not count as unhandled.
      if (gated instanceof Promise) gated.catch(() => undefined);

      if (!isMultipart && !['GET', 'HEAD'].includes(method)) {
        const rawBytes = Buffer.from(await webRequest.arrayBuffer());
        const bodyLimit = matchedRoute.options.bodyLimit ?? DEFAULT_BODY_LIMIT;
        (request as { body: unknown }).body = await parseBodyForRequest(
          webRequest,
          rawBytes,
          request,
          matchedRoute.scope,
          bodyLimit,
        );
      }

      for (const hook of matchedRoute.scope.preValidationHooks) {
        await hook(request, reply);
        if (reply.sent) return await finalizeResponse(method, reply, origin);
      }

      for (const hook of matchedRoute.scope.preHandlerHooks) {
        await hook(request, reply);
        if (reply.sent) return await finalizeResponse(method, reply, origin);
      }

      if (matchedRoute.options.preHandler) {
        const handlers = Array.isArray(matchedRoute.options.preHandler)
          ? matchedRoute.options.preHandler
          : [matchedRoute.options.preHandler];
        for (const fn of handlers) {
          await fn(request, reply);
          if (reply.sent) return await finalizeResponse(method, reply, origin);
        }
      }

      await gate?.after(request, `${matchedRoute.method} ${matchedRoute.path}`, gated);

      const returned = await matchedRoute.handler(request, reply);
      if (!reply.sent && returned !== undefined) {
        reply.send(returned);
      }
      for (const hook of matchedRoute.scope.onSendHooks) {
        const updated = await hook(request, reply, reply.payload);
        if (updated !== undefined) reply.payload = updated;
      }
      return await finalizeResponse(method, reply, origin);
    } catch (error) {
      const errorReply = new MutableReply();
      // Preserve any already-applied cookies / headers when appropriate? No, errors carry clean status envelope.
      await errorHandler(error, request, errorReply);
      return await finalizeResponse(method, errorReply, origin);
    }
  }

  return rootApp;
}
