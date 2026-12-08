import "server-only";

import { cookies } from "next/headers";
import { query, queryOne, execute } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { hashToken, randomToken } from "@/lib/auth/crypto";

/**
 * Sessions are server-side rows. The cookie carries an opaque token; the
 * database holds its hash. Signing out deletes the row, so a copied cookie
 * stops working everywhere.
 */

const COOKIE_NAME = "atlashub_session";
const SESSION_DAYS = 30;

type SessionRow = {
  id: string;
  discord_id: string;
  expires_at: Date;
};

export async function createSession(discordId: string): Promise<string> {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await execute(
    `insert into sessions (id, discord_id, expires_at) values ($1, $2, $3)`,
    [hashToken(token), discordId, expires],
  );
  await pruneExpiredSessions();
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
  return token;
}

export async function readSession(): Promise<SessionRow | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const row = await queryOne<SessionRow>(
    `select id, discord_id, expires_at from sessions
     where id = $1 and expires_at > now()`,
    [hashToken(token)],
  );
  return row;
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) {
    await execute(`delete from sessions where id = $1`, [hashToken(token)]);
  }
  store.delete(COOKIE_NAME);
}

export function stateSecret(): string {
  const secret = getEnv().sessionSecret;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not set. Add a 32-byte hex value to your environment (openssl rand -hex 32).",
    );
  }
  return secret;
}

async function pruneExpiredSessions(): Promise<void> {
  // Cheap and bounded: sessions are small rows and this keeps the table tidy.
  await execute(`delete from sessions where expires_at < now() - interval '7 days'`).catch(
    () => undefined,
  );
}

export async function sessionCount(discordId: string): Promise<number> {
  const rows = await query<{ count: string }>(
    `select count(*)::text as count from sessions where discord_id = $1 and expires_at > now()`,
    [discordId],
  );
  return Number(rows[0]?.count ?? 0);
}
