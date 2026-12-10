import "server-only";

import { getEnv } from "@/lib/env";

/** Minimal Discord REST client used server-side only. */

const API = "https://discord.com/api/v10";

export type DiscordUser = {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
};

export type DiscordGuildMember = {
  user?: { id: string };
  roles: string[];
  nick?: string | null;
};

export type DiscordGuildRole = {
  id: string;
  name: string;
  color: number;
  position: number;
};

export function authorizeUrl(state: string): string {
  const env = getEnv();
  const params = new URLSearchParams({
    client_id: env.discordClientId,
    redirect_uri: env.discordRedirectUri,
    response_type: "code",
    scope: "identify guilds",
    state,
    prompt: "consent",
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

async function discordFetch(
  path: string,
  init: RequestInit & { token: string; timeoutMs?: number },
): Promise<Response> {
  const { token, timeoutMs = 8000, ...rest } = init;
  return fetch(`${API}${path}`, {
    ...rest,
    cache: "no-store",
    headers: {
      authorization: `Bot ${token}`,
      accept: "application/json",
      ...(rest.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function exchangeCode(code: string): Promise<{ accessToken: string } | null> {
  const env = getEnv();
  if (!env.discordClientId || !env.discordClientSecret) return null;
  const body = new URLSearchParams({
    client_id: env.discordClientId,
    client_secret: env.discordClientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: env.discordRedirectUri,
  });
  const response = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error("[discord] token exchange failed", response.status);
    return null;
  }
  const json = (await response.json()) as { access_token?: string };
  return json.access_token ? { accessToken: json.access_token } : null;
}

export async function fetchCurrentUser(accessToken: string): Promise<DiscordUser | null> {
  const response = await fetch(`${API}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("[discord] user fetch failed", response.status);
    return null;
  }
  const user = (await response.json()) as DiscordUser;
  return user?.id ? user : null;
}

/**
 * Guild membership is authoritative and only ever checked with the bot token.
 * A guild the bot has not joined cannot be verified, so this reports
 * `available: false` and callers must not grant member access.
 */
export async function fetchGuildMember(
  discordId: string,
): Promise<{ available: boolean; member: DiscordGuildMember | null }> {
  const env = getEnv();
  if (!env.discordBotToken || !env.discordGuildId) {
    return { available: false, member: null };
  }
  try {
    const response = await discordFetch(
      `/guilds/${env.discordGuildId}/members/${discordId}`,
      { token: env.discordBotToken },
    );
    if (response.status === 404) return { available: true, member: null };
    if (!response.ok) {
      console.error("[discord] member lookup failed", response.status);
      return { available: false, member: null };
    }
    return { available: true, member: (await response.json()) as DiscordGuildMember };
  } catch (error) {
    console.error("[discord] member lookup error", error);
    return { available: false, member: null };
  }
}

/**
 * The role list changes rarely, so it is held in memory for a few minutes.
 * Admin pages that show Discord roles then open without waiting on Discord.
 */
const ROLE_CACHE_MS = 5 * 60 * 1000;
let roleCache: { at: number; roles: DiscordGuildRole[] | null } | null = null;

export async function fetchGuildRoles(): Promise<DiscordGuildRole[] | null> {
  if (roleCache && Date.now() - roleCache.at < ROLE_CACHE_MS) return roleCache.roles;
  const env = getEnv();
  if (!env.discordBotToken || !env.discordGuildId) {
    roleCache = { at: Date.now(), roles: null };
    return null;
  }
  try {
    const response = await discordFetch(`/guilds/${env.discordGuildId}/roles`, {
      token: env.discordBotToken,
    });
    if (!response.ok) return null;
    const roles = (await response.json()) as DiscordGuildRole[];
    const sorted = roles
      .filter((role) => role.id !== env.discordGuildId)
      .sort((a, b) => b.position - a.position);
    roleCache = { at: Date.now(), roles: sorted };
    return sorted;
  } catch {
    return null;
  }
}
