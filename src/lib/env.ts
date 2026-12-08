/**
 * Typed, lazy environment access.
 *
 * Values are read on demand so a missing database or Discord credential cannot
 * break unrelated rendering, and so a build without secrets still succeeds.
 */

export type AppEnv = {
  databaseUrl: string;
  databaseDirectUrl: string;
  databaseSsl: boolean;
  databasePoolMax: number;
  publicUrl: string;
  sessionSecret: string;
  discordClientId: string;
  discordClientSecret: string;
  discordBotToken: string;
  discordGuildId: string;
  discordRedirectUri: string;
  ownerDiscordIds: string[];
  irisBridgeUrl: string | null;
  irisToken: string | null;
  irisTimeoutMs: number;
  cronSecret: string | null;
  devAuth: boolean;
};

function read(name: string): string {
  return (process.env[name] ?? "").trim();
}

/** First non-empty value wins, so Supabase settings outrank the legacy names. */
function firstSet(...names: string[]): string {
  for (const name of names) {
    const value = read(name);
    if (value) return value;
  }
  return "";
}

function isSupabaseHost(url: string): boolean {
  try {
    return /(^|\.)supabase\.(co|com)$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Supabase terminates TLS, so hosted URLs default to `ssl`, while a local or
 * self-hosted server keeps plain connections. `DATABASE_SSL` always wins.
 */
function resolveDatabaseSsl(url: string): boolean {
  const explicit = read("DATABASE_SSL").toLowerCase();
  if (["require", "true", "1", "verify-full"].includes(explicit)) return true;
  if (["disable", "false", "0", "allow", "prefer"].includes(explicit)) return false;
  return /[?&]sslmode=require/.test(url) || isSupabaseHost(url);
}

export function missingEnv(name: string): never {
  throw new Error(
    `Atlas One is missing the required environment variable ${name}. See .env.example.`,
  );
}

export function getEnv(): AppEnv {
  const publicUrl = (read("ATLASHUB_PUBLIC_URL") || "http://localhost:3000").replace(/\/$/, "");
  return {
    databaseUrl: firstSet("SUPABASE_DB_URL", "DATABASE_URL"),
    // Migrations need a direct (session) connection: DDL plus an advisory lock
    // do not belong on a transaction pooler.
    databaseDirectUrl: firstSet(
      "SUPABASE_DB_DIRECT_URL",
      "SUPABASE_DB_URL",
      "DATABASE_URL",
    ),
    databaseSsl: resolveDatabaseSsl(firstSet("SUPABASE_DB_URL", "DATABASE_URL")),
    databasePoolMax: Math.max(1, Math.min(20, Number(read("DATABASE_POOL_MAX")) || 3)),
    publicUrl,
    sessionSecret: read("SESSION_SECRET"),
    discordClientId: read("DISCORD_CLIENT_ID"),
    discordClientSecret: read("DISCORD_CLIENT_SECRET"),
    discordBotToken: read("DISCORD_BOT_TOKEN"),
    discordGuildId: read("DISCORD_GUILD_ID"),
    discordRedirectUri: read("DISCORD_REDIRECT_URI") || `${publicUrl}/auth/callback`,
    ownerDiscordIds: read("OWNER_DISCORD_IDS")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
    irisBridgeUrl: read("IRIS_BRIDGE_URL") ? read("IRIS_BRIDGE_URL").replace(/\/$/, "") : null,
    irisToken: read("IRIS_INTEGRATION_TOKEN") || null,
    irisTimeoutMs: Math.max(1000, Math.min(20000, Number(read("IRIS_TIMEOUT_MS")) || 8000)),
    cronSecret: read("CRON_SECRET") || null,
    devAuth: read("ATLASHUB_DEV_AUTH") === "1" && process.env.NODE_ENV !== "production",
  };
}

export function discordConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.discordClientId && env.discordClientSecret);
}

export function botConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.discordBotToken && env.discordGuildId);
}

export function irisConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.irisBridgeUrl && env.irisToken);
}
