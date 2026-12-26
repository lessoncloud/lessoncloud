import { accompanyingWrites } from './extension-write';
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

class GatewayQueryable {
  readonly provider = 'mysql' as const;
  readonly adapterName = ADAPTER_NAME;

  constructor(protected readonly config: GatewayConfig | undefined) {}

  protected async run(query: SqlQuery): Promise<GatewayResult> {
    const params = query.args.map((arg, i) => toGatewayArg(arg, query.argTypes[i]));
    try {
      const extra = accompanyingWrites(query.sql, params);
      const [result] = await gatewayQuery([{ sql: query.sql, params }, ...extra], {
        config: this.config, transaction: extra.length > 0,
      });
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
    return new GatewayPassThroughTransaction(this.config);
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
