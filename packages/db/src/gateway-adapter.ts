/**
 * Prisma driver adapter that runs every SQL statement through the cPanel MySQL gateway
 * (cpanel-api/public/index.php) instead of a database socket.
 *
 * The gateway is stateless: each HTTPS request opens its own MySQL connection. A transaction
 * therefore cannot stay open across Prisma's statement-by-statement calls, so `startTransaction`
 * returns a pass-through: each statement commits on its own, `commit` is a no-op and `rollback`
 * cannot undo earlier statements. Row locks (`FOR UPDATE`) only last for their own statement.
 * Code that needs all-or-nothing writes must send them together with `gatewayQuery(..., {
 * transaction: true })`.
 */
import {
  ColumnTypeEnum,
  DriverAdapterError,
  type ArgType,
  type ColumnType,
  type ConnectionInfo,
  type IsolationLevel,
  type SqlDriverAdapter,
  type SqlDriverAdapterFactory,
  type SqlQuery,
  type SqlResultSet,
  type Transaction,
} from '@prisma/driver-adapter-utils';

import {
  GatewayError,
  gatewayQuery,
  type GatewayColumn,
  type GatewayConfig,
  type GatewayParam,
  type GatewayResult,
  type GatewayStatement,
} from './db-gateway';

const ADAPTER_NAME = 'lessoncloud-mysql-gateway';

/** Maps a PDO `native_type` (mysqlnd spelling) to Prisma's column type. */
export function columnTypeOf(column: GatewayColumn): ColumnType {
  switch (column.type.toUpperCase()) {
    case 'TINY':
    case 'SHORT':
    case 'INT24':
    case 'YEAR':
      return ColumnTypeEnum.Int32;
    case 'LONG':
      return column.flags.includes('unsigned') ? ColumnTypeEnum.Int64 : ColumnTypeEnum.Int32;
    case 'LONGLONG':
      return ColumnTypeEnum.Int64;
    case 'FLOAT':
      return ColumnTypeEnum.Float;
    case 'DOUBLE':
      return ColumnTypeEnum.Double;
    case 'TIMESTAMP':
    case 'DATETIME':
      return ColumnTypeEnum.DateTime;
    case 'DATE':
    case 'NEWDATE':
      return ColumnTypeEnum.Date;
    case 'TIME':
      return ColumnTypeEnum.Time;
    case 'DECIMAL':
    case 'NEWDECIMAL':
      return ColumnTypeEnum.Numeric;
    case 'JSON':
      return ColumnTypeEnum.Json;
    case 'ENUM':
      return ColumnTypeEnum.Enum;
    case 'NULL':
      return ColumnTypeEnum.Int32;
    default:
      // VAR_STRING, STRING, BLOB variants (MariaDB stores JSON as LONGTEXT) and anything unknown.
      return ColumnTypeEnum.Text;
  }
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** UTC `YYYY-MM-DD HH:MM:SS[.mmm]`, the literal MySQL DATETIME accepts. */
export function formatDateTime(date: Date): string {
  const ms = date.getUTCMilliseconds();
  return (
    `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}` +
    (ms ? `.${pad(ms, 3)}` : '')
  );
}

/** Converts one Prisma argument into something the gateway can carry as JSON. */
export function toGatewayArg(arg: unknown, argType: ArgType | undefined): GatewayParam {
  if (arg === null || arg === undefined) return null;
  if (typeof arg === 'bigint') return arg.toString();
  let value = arg;
  if (typeof value === 'string' && argType?.scalarType === 'datetime') value = new Date(value);
  if (value instanceof Date) {
    const dbType = argType?.dbType?.toUpperCase();
    if (dbType === 'DATE' || dbType === 'NEWDATE') return formatDateTime(value).slice(0, 10);
    if (dbType === 'TIME' || dbType === 'TIME2') return formatDateTime(value).slice(11);
    return formatDateTime(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string')
    return value;
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  }
  // Anything else (objects for JSON columns) goes as its JSON text.
  return JSON.stringify(value);
}

/** Converts gateway rows to the shapes Prisma's engine expects. */
export function toResultSet(result: GatewayResult): SqlResultSet {
  const columns = result.columns ?? [];
  const columnTypes = columns.map(columnTypeOf);
  const rows = (result.rows ?? []).map((row) =>
    row.map((value, i) => {
      if (value === null || value === undefined) return null;
      const type = columnTypes[i];
      if (type === ColumnTypeEnum.DateTime && typeof value === 'string') {
        return new Date(`${value.replace(' ', 'T')}Z`)
          .toISOString()
          .replace(/(\.000)?Z$/, '+00:00');
      }
      if (type === ColumnTypeEnum.Int64 && typeof value === 'number') return String(value);
      if (type === ColumnTypeEnum.Numeric && typeof value === 'number') return String(value);
      return value;
    }),
  );
  return {
    columnNames: columns.map((c) => c.name),
    columnTypes,
    rows,
    lastInsertId: result.insertId ?? undefined,
  };
}

/** Maps MySQL error numbers onto Prisma's error kinds (P2002 and friends). */
function toDriverError(error: unknown): never {
  if (error instanceof GatewayError && error.code === 'query_failed' && error.body) {
    const code = error.body.code ?? 0;
    const message = error.body.message ?? 'N/A';
    const base = { originalCode: String(code), originalMessage: message };
    switch (code) {
      case 1062: {
        const index = message.split(' ').pop()?.split("'").at(1)?.split('.').pop();
        throw new DriverAdapterError({
          ...base,
          kind: 'UniqueConstraintViolation',
          constraint: index !== undefined ? { index } : undefined,
        });
      }
      case 1451:
      case 1452: {
        const field = message.split(' ').at(17)?.split('`').at(1);
        throw new DriverAdapterError({
          ...base,
          kind: 'ForeignKeyConstraintViolation',
          constraint: field !== undefined ? { fields: [field] } : undefined,
        });
      }
      case 1048:
      case 1364: {
        const field = message.split(' ').at(1)?.split("'").at(1);
        throw new DriverAdapterError({
          ...base,
          kind: 'NullConstraintViolation',
          constraint: field !== undefined ? { fields: [field] } : undefined,
        });
      }
      case 1146: {
        const table = message.split(' ').at(1)?.split("'").at(1)?.split('.').pop();
        throw new DriverAdapterError({ ...base, kind: 'TableDoesNotExist', table });
      }
      case 1054: {
        const column = message.split(' ').at(2)?.split("'").at(1);
        throw new DriverAdapterError({ ...base, kind: 'ColumnNotFound', column });
      }
      case 1213:
        throw new DriverAdapterError({ ...base, kind: 'TransactionWriteConflict' });
      default:
        throw new DriverAdapterError({
          ...base,
          kind: 'mysql',
          code,
          message,
          state: error.body.sqlState ?? 'N/A',
        });
    }
  }
  throw error;
}

/** How long a read waits for others to share its round trip. A round trip costs 100 times more. */
const BATCH_WINDOW_MS = 2;
const BATCH_LIMIT = 50;
/** Reads only: a write must never be repeated, and locks only mean something on their own. */
export const BATCHABLE = /^\s*(?:SELECT|WITH)\b(?![\s\S]*\b(?:FOR\s+(?:UPDATE|SHARE)|GET_LOCK|RELEASE_LOCK|SLEEP)\b)/i;

interface PendingRead {
  readonly statement: GatewayStatement;
  readonly resolve: (result: GatewayResult) => void;
  readonly reject: (error: unknown) => void;
}

/**
 * Sends reads that start at about the same moment as one gateway request. Every gateway request
 * is an HTTPS round trip, and twenty statements in one take about as long as a single statement.
 */
export class ReadBatcher {
  private pending: PendingRead[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly send: (statements: GatewayStatement[]) => Promise<GatewayResult[]>,
  ) {}

  run(statement: GatewayStatement): Promise<GatewayResult> {
    return new Promise((resolve, reject) => {
      this.pending.push({ statement, resolve, reject });
      if (this.pending.length >= BATCH_LIMIT) void this.flush();
      else this.timer ??= setTimeout(() => void this.flush(), BATCH_WINDOW_MS);
    });
  }

  private async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const batch = this.pending;
    this.pending = [];
    try {
      const results = await this.send(batch.map((read) => read.statement));
      batch.forEach((read, i) => read.resolve(results[i]!));
    } catch (error) {
      // One bad statement fails the whole request, so each read finds out its own result.
      if (batch.length > 1 && error instanceof GatewayError && error.code === 'query_failed')
        for (const read of batch)
          this.send([read.statement]).then(([result]) => read.resolve(result!), read.reject);
      else for (const read of batch) read.reject(error);
    }
  }
}

class GatewayQueryable {
  readonly provider = 'mysql' as const;
  readonly adapterName = ADAPTER_NAME;

  constructor(
    protected readonly config: GatewayConfig | undefined,
    protected readonly reads = new ReadBatcher((statements) => gatewayQuery(statements, { config })),
  ) {}

  protected async run(query: SqlQuery): Promise<GatewayResult> {
    const params = query.args.map((arg, i) => toGatewayArg(arg, query.argTypes[i]));
    try {
      const statement = { sql: query.sql, params };
      if (BATCHABLE.test(query.sql)) return await this.reads.run(statement);
      const [result] = await gatewayQuery([statement], { config: this.config });
      return result!;
    } catch (error) {
      return toDriverError(error);
    }
  }

  async queryRaw(query: SqlQuery): Promise<SqlResultSet> {
    return toResultSet(await this.run(query));
  }

  async executeRaw(query: SqlQuery): Promise<number> {
    return (await this.run(query)).affectedRows ?? 0;
  }
}

/** Statements in a "transaction" run one by one and commit individually (see file header). */
class GatewayPassThroughTransaction extends GatewayQueryable implements Transaction {
  readonly options = { usePhantomQuery: true };
  async commit(): Promise<void> {}
  async rollback(): Promise<void> {}
}

class GatewayAdapter extends GatewayQueryable implements SqlDriverAdapter {
  async executeScript(script: string): Promise<void> {
    const statements = script
      .split(/;\s*(?:\r?\n|$)/)
      .map((sql) => sql.trim())
      .filter(Boolean)
      .map((sql) => ({ sql }));
    for (let i = 0; i < statements.length; i += 100) {
      try {
        await gatewayQuery(statements.slice(i, i + 100), {
          config: this.config,
          transaction: true,
        });
      } catch (error) {
        toDriverError(error);
      }
    }
  }

  async startTransaction(_isolationLevel?: IsolationLevel): Promise<Transaction> {
    return new GatewayPassThroughTransaction(this.config, this.reads);
  }

  getConnectionInfo(): ConnectionInfo {
    // MariaDB does not support Prisma's single-query relation joins.
    return { supportsRelationJoins: false };
  }

  async dispose(): Promise<void> {}
}

export class PrismaMysqlGateway implements SqlDriverAdapterFactory {
  readonly provider = 'mysql' as const;
  readonly adapterName = ADAPTER_NAME;

  /** Omit `config` to read DB_GATEWAY_URL / DB_GATEWAY_ENV / DB_GATEWAY_SECRET on each request. */
  constructor(private readonly config?: GatewayConfig) {}

  async connect(): Promise<SqlDriverAdapter> {
    return new GatewayAdapter(this.config);
  }
}
