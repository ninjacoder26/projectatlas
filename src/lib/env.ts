/**
 * Typed, lazy environment access.
 *
 * Values are read on demand so a missing database or Discord credential cannot
 * break unrelated rendering, and so a build without secrets still succeeds.
 *
 * Only the values a deployment genuinely has to supply are read from the
 * environment. Everything with a sensible default (pool size, timeouts, the
 * Iris bridge address, the Discord callback path, TLS for Supabase) is derived
 * or fixed here, so the deployment has fewer things to get right.
 */

export type AppEnv = {
  databaseUrl: string;
  databaseDirectUrl: string;
  databaseSsl: boolean;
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
  cronSecret: string | null;
  devAuth: boolean;
};

/** The Iris bridge runs next to the bot, which defaults to this loopback port. */
const DEFAULT_IRIS_BRIDGE_URL = "http://127.0.0.1:8766";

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
 * Supabase terminates TLS, so hosted URLs use `ssl`, while a local or
 * self-hosted server keeps plain connections. An explicit `?sslmode=require`
 * in the URL always wins.
 */
function resolveDatabaseSsl(url: string): boolean {
  return /[?&]sslmode=(require|verify-full)/.test(url) || isSupabaseHost(url);
}

/**
 * Supabase's pooler URL already contains everything the direct connection
 * needs: `postgres.<project-ref>@aws-0-<region>.pooler.supabase.com:6543`.
 * Rebuild it as `postgres:<password>@db.<project-ref>.supabase.co:5432`, so a
 * deployment only has to provide one connection string.
 */
export function deriveDirectUrl(poolerUrl: string): string {
  try {
    const parsed = new URL(poolerUrl);
    const match = /^postgres\.([a-z0-9]+)$/.exec(decodeURIComponent(parsed.username));
    if (!match || !parsed.hostname.endsWith(".pooler.supabase.com")) return "";
    parsed.hostname = `db.${match[1]}.supabase.co`;
    parsed.port = "5432";
    parsed.username = "postgres";
    parsed.search = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function missingEnv(name: string): never {
  throw new Error(
    `Atlas One is missing the required environment variable ${name}. See .env.example.`,
  );
}

export function getEnv(): AppEnv {
  const publicUrl = (read("ATLASHUB_PUBLIC_URL") || "http://localhost:3000").replace(/\/$/, "");
  const databaseUrl = firstSet("SUPABASE_DB_URL", "DATABASE_URL");
  return {
    databaseUrl,
    // Migrations need a direct (session) connection: DDL plus an advisory lock
    // do not belong on a transaction pooler.
    databaseDirectUrl:
      firstSet("SUPABASE_DB_DIRECT_URL", "SUPABASE_DB_URL", "DATABASE_URL") ||
      deriveDirectUrl(databaseUrl),
    databaseSsl: resolveDatabaseSsl(databaseUrl),
    publicUrl,
    sessionSecret: read("SESSION_SECRET"),
    discordClientId: read("DISCORD_CLIENT_ID"),
    discordClientSecret: read("DISCORD_CLIENT_SECRET"),
    discordBotToken: read("DISCORD_BOT_TOKEN"),
    discordGuildId: read("DISCORD_GUILD_ID"),
    // The callback is always <origin>/auth/callback, so it is never configured twice.
    discordRedirectUri: `${publicUrl}/auth/callback`,
    ownerDiscordIds: read("OWNER_DISCORD_IDS")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
    // The site only talks to the bridge when a token is present; the address is
    // implied by the co-located bot unless a deployment overrides it.
    irisBridgeUrl: read("IRIS_INTEGRATION_TOKEN")
      ? (read("IRIS_BRIDGE_URL") || DEFAULT_IRIS_BRIDGE_URL).replace(/\/$/, "")
      : null,
    irisToken: read("IRIS_INTEGRATION_TOKEN") || null,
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
