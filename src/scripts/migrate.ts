/**
 * Applies every db/migrations/*.sql file exactly once, in name order, inside a
 * transaction and behind an advisory lock so two deployments cannot race.
 *
 * Usage: bun run db:migrate
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

const MIGRATION_DIR = join(process.cwd(), "db", "migrations");

// Keep the migration runner self-contained: no dotenv dependency.
for (const file of [".env.local", ".env"]) {
  const path = join(process.cwd(), file);
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1]!;
    const value = match[2]!.replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}
const LOCK_KEY = 812_734_001;

function pickDatabaseUrl(): string {
  return (
    process.env.SUPABASE_DB_DIRECT_URL ||
    process.env.SUPABASE_DB_URL ||
    process.env.DATABASE_URL ||
    ""
  ).trim();
}

/** Supabase needs TLS; a local server usually does not. */
function needsSsl(url: string): boolean {
  const explicit = (process.env.DATABASE_SSL ?? "").toLowerCase();
  if (["require", "true", "1", "verify-full"].includes(explicit)) return true;
  if (["disable", "false", "0", "allow", "prefer"].includes(explicit)) return false;
  return /[?&]sslmode=require/.test(url) || /supabase\.(co|com)/.test(url);
}

function describe(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || "5432"}${parsed.pathname}`;
  } catch {
    return "(unparseable connection string)";
  }
}

async function main() {
  const databaseUrl = pickDatabaseUrl();
  if (!databaseUrl) {
    throw new Error(
      "No database is configured. Set SUPABASE_DB_URL (pooler) and SUPABASE_DB_DIRECT_URL (direct, used for migrations) in .env.local.",
    );
  }
  if (/pooler\.supabase\.com/.test(databaseUrl)) {
    console.warn(
      "! Migrating through the Supabase pooler. If this run hangs or the advisory lock fails, set SUPABASE_DB_DIRECT_URL to the direct connection (port 5432).",
    );
  }
  console.log(`target ${describe(databaseUrl)}`);
  const client = new Client({
    connectionString: databaseUrl,
    application_name: "atlashub-migrate",
    ssl: needsSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query(`
      create table if not exists schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    const applied = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations")).rows.map(
        (row) => row.name,
      ),
    );
    const files = readdirSync(MIGRATION_DIR)
      .filter((file) => file.endsWith(".sql"))
      .sort();
    let ran = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = readFileSync(join(MIGRATION_DIR, file), "utf8");
      process.stdout.write(`applying ${file} ... `);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        process.stdout.write("failed\n");
        throw error;
      }
      ran += 1;
      process.stdout.write("ok\n");
    }
    console.log(ran === 0 ? "database is up to date" : `applied ${ran} migration(s)`);
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => undefined);
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
