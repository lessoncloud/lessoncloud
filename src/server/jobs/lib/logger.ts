/** Zero-dependency structured JSON logger compatible with serverless and worker runners. */
export interface JobLogger {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug(...args: unknown[]): void;
  child(bindings: Record<string, unknown>): JobLogger;
}

const LEVELS = { silent: 100, error: 50, warn: 40, info: 30, debug: 20 } as const;
type LogLevel = keyof typeof LEVELS;

function emit(level: Exclude<LogLevel, 'silent'>, bindings: Record<string, unknown>, args: unknown[]) {
  const first = args[0];
  const second = args[1];
  const entry =
    typeof first === 'object' && first !== null && !Array.isArray(first)
      ? { level, ...bindings, ...(first as Record<string, unknown>), ...(typeof second === 'string' ? { msg: second } : {}) }
      : { level, ...bindings, msg: args.map((a) => String(a)).join(' ') };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function createJobLogger(
  options: { level?: string } = {},
  bindings: Record<string, unknown> = {},
): JobLogger {
  const raw = (options.level ?? process.env.LOG_LEVEL ?? 'info').toLowerCase();
  const minLevel = LEVELS[raw as LogLevel] ?? LEVELS.info;
  const noop = () => undefined;

  return {
    info: (...args) => (minLevel <= LEVELS.info ? emit('info', bindings, args) : noop()),
    warn: (...args) => (minLevel <= LEVELS.warn ? emit('warn', bindings, args) : noop()),
    error: (...args) => (minLevel <= LEVELS.error ? emit('error', bindings, args) : noop()),
    debug: (...args) => (minLevel <= LEVELS.debug ? emit('debug', bindings, args) : noop()),
    child: (extra) => createJobLogger(options, { ...bindings, ...extra }),
  };
}
