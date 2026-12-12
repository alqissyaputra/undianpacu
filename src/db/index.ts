import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_MESSAGES = [
  'Connection terminated unexpectedly',
  'Client has encountered a connection error',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'terminating connection due to administrator command',
  'the database system is starting up',
];

const TRANSIENT_PG_CODES = new Set(['57P01', '57P02', '57P03', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNREFUSED']);

function isTransientConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code && TRANSIENT_PG_CODES.has(code)) return true;
  const message = (err as { message?: string }).message || '';
  return TRANSIENT_PG_MESSAGES.some((pattern) => message.includes(pattern));
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const pool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    pool.on('error', (err) => {
      if (isTransientConnectionError(err)) {
        // pg.Pool automatically evicts closed idle clients (e.g. Cloud SQL scale-to-zero)
        console.warn('SQL idle client disconnected (will reconnect on next query):', err.message);
        return;
      }
      console.error('SQL pool error:', err instanceof Error ? err.message : String(err));
    });

    const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    (pool as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
      const lastArg = args[args.length - 1];
      if (typeof lastArg === 'function') {
        return originalQuery(...args);
      }

      const runWithRetry = async (attempt: number): Promise<unknown> => {
        try {
          return await (originalQuery(...args) as Promise<unknown>);
        } catch (err) {
          if (attempt < 2 && isTransientConnectionError(err)) {
            await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 350 : 800));
            return runWithRetry(attempt + 1);
          }
          throw err;
        }
      };

      return runWithRetry(0);
    };

    global._postgresPool = pool;
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
