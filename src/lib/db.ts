import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getEnv } from "@/lib/env";

/**
 * A single pool per process. Six clients lets a page with several panels read
 * them all at once instead of in two waves; the Supabase pooler is built to
 * share a much larger number between deployments.
 */

type GlobalWithPool = typeof globalThis & { __atlashubPool?: Pool };

function createPool(): Pool {
  const env = getEnv();
  if (!env.databaseUrl) {
    throw new Error(
      "No database is configured. Copy .env.example to .env.local and set SUPABASE_DB_URL to the Supabase pooler connection string.",
    );
  }
  const pool = new Pool({
    connectionString: env.databaseUrl,
    // The account page asks eight questions at once. Fewer clients than that
    // would make it wait for a whole extra round trip.
    max: 8,
    // Each new connection costs two or three round trips to the pooler, so a
    // quiet minute must not force one. Six clients stay well inside the limit.
    idleTimeoutMillis: 120_000,
    connectionTimeoutMillis: 10_000,
    application_name: "atlashub",
    ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on("error", (error) => {
    console.error("[db] idle client error", error);
  });
  return pool;
}

export function getPool(): Pool {
  const holder = globalThis as GlobalWithPool;
  if (!holder.__atlashubPool) {
    holder.__atlashubPool = createPool();
  }
  return holder.__atlashubPool;
}

/**
 * Opens the pool's connections once, at boot, so the first visitor does not
 * pay for the TLS handshake to the database. Failure is not fatal: the next
 * query opens a connection as usual.
 */
export async function warmPool(): Promise<void> {
  const pool = getPool();
  await Promise.allSettled(Array.from({ length: 8 }, () => pool.query("select 1")));
}

export async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, values);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, values);
  return rows[0] ?? null;
}

export async function execute(text: string, values: unknown[] = []): Promise<number> {
  const result = await getPool().query(text, values);
  return result.rowCount ?? 0;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Postgres `uuid` columns reject any other text with
 * `invalid input syntax for type uuid`, which would surface as a 500 for a
 * malformed route param or form id. Callers treat an invalid id as "no such row".
 */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const value = await fn(client);
    await client.query("commit");
    return value;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // The connection is already broken; the original error is what matters.
    }
    throw error;
  } finally {
    client.release();
  }
}
