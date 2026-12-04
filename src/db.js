// One small database layer that works with a real PostgreSQL server (DATABASE_URL)
// or, for development and tests, with PGlite: PostgreSQL compiled to WebAssembly, no install needed.
import pg from 'pg';
import { config } from './config.js';

const NUMERIC = 1700;
const DATE = 1082; // keep calendar dates as 'YYYY-MM-DD', with no time zone shift
let impl = null;

export async function initDb({ memory = false } = {}) {
  if (impl) return impl;
  if (config.databaseUrl && !memory) {
    pg.types.setTypeParser(NUMERIC, v => (v === null ? null : Number(v)));
    pg.types.setTypeParser(DATE, v => v);
    const pool = new pg.Pool({ connectionString: config.databaseUrl });
    impl = {
      kind: 'postgres',
      query: (text, params) => pool.query(text, params),
      exec: text => pool.query(text),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const out = await fn({ query: (t, p) => client.query(t, p) });
          await client.query('COMMIT');
          return out;
        } catch (e) {
          await client.query('ROLLBACK');
          throw e;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    if (!memory) (await import('node:fs')).mkdirSync(config.pgliteDir, { recursive: true });
    const parsers = { [NUMERIC]: v => (v === null ? null : Number(v)), [DATE]: v => v };
    const db = memory ? new PGlite({ parsers }) : new PGlite(config.pgliteDir, { parsers });
    await db.waitReady;
    impl = {
      kind: 'pglite',
      query: (text, params) => db.query(text, params),
      exec: text => db.exec(text),
      tx: fn => db.transaction(t => fn({ query: (q, p) => t.query(q, p) })),
      close: () => db.close(),
    };
  }
  return impl;
}

export function db() {
  if (!impl) throw new Error('Database not initialised: call initDb() first');
  return impl;
}

export async function closeDb() {
  if (impl) await impl.close();
  impl = null;
}

export const q = (text, params) => db().query(text, params);
export const one = async (text, params) => (await db().query(text, params)).rows[0] || null;
export const many = async (text, params) => (await db().query(text, params)).rows;
