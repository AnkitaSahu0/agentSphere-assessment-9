import fs from 'fs';
import path from 'path';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env } from '../config/env';

export interface DbClient {
  query<T extends QueryResultRow = any>(text: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  mode: 'postgres' | 'pglite';
}

let singletonDb: DbClient | null = null;
let initPromise: Promise<DbClient> | null = null;

function wrapPoolClient(client: PoolClient): DbClient {
  return {
    mode: 'postgres',
    async query<T extends QueryResultRow = any>(text: string, params: any[] = []) {
      const res: QueryResult<T> = await client.query<T>(text, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      return fn(wrapPoolClient(client));
    },
    async close() {
      // Managed by outer pool
    },
  };
}

export async function getDb(): Promise<DbClient> {
  if (singletonDb) return singletonDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const dbUrl = env.DATABASE_URL;
    if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')) {
      const pool = new Pool({
        connectionString: dbUrl,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
      });
      await pool.query('SELECT 1');

      singletonDb = {
        mode: 'postgres',
        async query<T extends QueryResultRow = any>(text: string, params: any[] = []) {
          const res: QueryResult<T> = await pool.query<T>(text, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        },
        async exec(sql: string) {
          await pool.query(sql);
        },
        async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const result = await fn(wrapPoolClient(client));
            await client.query('COMMIT');
            return result;
          } catch (err) {
            await client.query('ROLLBACK');
            throw err;
          } finally {
            client.release();
          }
        },
        async close() {
          await pool.end();
          singletonDb = null;
          initPromise = null;
        },
      };
      return singletonDb;
    }

    // Embedded PostgreSQL (PGlite) for zero-dependency local dev & isolated testing
    const isMemory = dbUrl === 'pglite://memory' || env.NODE_ENV === 'test';
    let pg: PGlite;
    if (isMemory) {
      pg = new PGlite();
    } else {
      const rawPath = dbUrl.replace(/^pglite:\/\//, '') || './data/agentsphere-pg';
      const resolved = process.env.VERCEL
        ? '/tmp/agentsphere-pg'
        : path.isAbsolute(rawPath)
          ? rawPath
          : path.resolve(process.cwd(), rawPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      pg = new PGlite(resolved);
    }
    await pg.waitReady;

    // Simple async mutex to serialize transactions in PGlite safely
    let txLock = Promise.resolve();

    const makePgLiteWrapper = (): DbClient => ({
      mode: 'pglite',
      async query<T extends QueryResultRow = any>(text: string, params: any[] = []) {
        const res = await pg.query<T>(text, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await pg.exec(sql);
      },
      async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
        let release!: () => void;
        const prev = txLock;
        txLock = new Promise<void>((resolve) => {
          release = resolve;
        });
        await prev;
        try {
          return await pg.transaction(async (tx) => {
            const txWrapper: DbClient = {
              mode: 'pglite',
              async query<R extends QueryResultRow = any>(text: string, params: any[] = []) {
                const res = await tx.query<R>(text, params);
                return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
              },
              async exec(sql: string) {
                await tx.exec(sql);
              },
              async transaction<R>(inner: (t: DbClient) => Promise<R>): Promise<R> {
                return inner(txWrapper);
              },
              async close() {},
            };
            return fn(txWrapper);
          });
        } finally {
          release();
        }
      },
      async close() {
        await pg.close();
        singletonDb = null;
        initPromise = null;
      },
    });

    singletonDb = makePgLiteWrapper();
    return singletonDb;
  })();

  return initPromise;
}

export async function resetDbForTests(): Promise<void> {
  if (singletonDb) {
    await singletonDb.close();
  }
  singletonDb = null;
  initPromise = null;
}
