/**
 * Applies every db/migrations/*.sql file exactly once, in name order, inside a
 * transaction and behind an advisory lock so two deployments cannot race.
 *
 * Usage: bun run db:migrate
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

import { deriveDirectUrl } from "../lib/env";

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
  const explicit = (process.env.SUPABASE_DB_DIRECT_URL || "").trim();
  if (explicit) return explicit;
  const fallback = (process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || "").trim();
  // A Supabase pooler URL contains the project ref, so the direct connection
  // used for DDL is rebuilt from it instead of being configured twice.
  return deriveDirectUrl(fallback) || fallback;
}

/** Supabase needs TLS; a local server usually does not. */
function needsSsl(url: string): boolean {
  return /[?&]sslmode=(require|verify-full)/.test(url) || /supabase\.(co|com)/.test(url);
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
      "No database is configured. Set SUPABASE_DB_URL to the Supabase pooler connection string in .env.local.",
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

    // Adopt an already-created initial schema when its migration-history
    // table is missing. Do not rerun 0001 over existing tables.
    const initialMigration = "0001_init.sql";
    if (!applied.has(initialMigration)) {
      const baselineTables = [
        "members", "sessions", "roles", "member_roles", "discord_role_mappings",
        "platform_settings", "announcements", "events", "event_registrations",
        "tournaments", "teams", "team_members", "tournament_entries", "matches",
        "hackathons", "hackathon_submissions", "submission_scores", "projects",
        "project_contributors", "resources", "notifications",
        "notification_preferences", "reports", "audit_log",
        "iris_deliveries", "iris_events",
      ];
      const existing = await client.query<{ table_name: string }>(
        `select table_name
           from information_schema.tables
          where table_schema = current_schema()
            and table_type = 'BASE TABLE'
            and table_name = any($1::text[])`,
        [baselineTables],
      );
      const existingNames = new Set(existing.rows.map((row) => row.table_name));
      const missing = baselineTables.filter((name) => !existingNames.has(name));

      if (existingNames.size > 0 && missing.length === 0) {
        await client.query(
          "insert into schema_migrations (name) values ($1) on conflict (name) do nothing",
          [initialMigration],
        );
        applied.add(initialMigration);
        console.log("detected existing AtlasHub schema; recorded 0001_init.sql as applied");
      } else if (existingNames.size > 0) {
        throw new Error(
          `Database contains a partial AtlasHub schema (found ${existingNames.size}/${baselineTables.length} initial tables). ` +
          `Refusing to rerun 0001_init.sql or modify existing data. Missing tables: ${missing.join(", ")}. ` +
          "Inspect the database schema and back it up before repairing it.",
        );
      }
    }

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
