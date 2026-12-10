import "server-only";

import { cookies } from "next/headers";
import { query, queryOne, execute } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { hashToken, randomToken } from "@/lib/auth/crypto";
import { MEMBER_COLUMNS, type MemberRow } from "@/lib/members";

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

/**
 * Reads the session, the member and their roles in one round trip. This is the
 * hot path for every signed-in page, so it does not make three trips.
 */
export async function readSessionMember(): Promise<{
  member: MemberRow;
  roleKeys: string[];
  /** Unread notifications, read in the same query as the member. */
  unread: number;
} | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const columns = MEMBER_COLUMNS.split(",")
    .map((column) => `m.${column.trim()}`)
    .join(", ");
  const row = await queryOne<MemberRow & { role_keys: string[] | null; unread: number }>(
    `select ${columns},
       coalesce(array_agg(distinct mr.role_key) filter (where mr.role_key is not null), '{}') as role_keys,
       (select count(*) from notifications n
         where n.discord_id = m.discord_id and n.read_at is null)::int as unread
     from sessions s
     join members m on m.discord_id = s.discord_id
     left join member_roles mr on mr.discord_id = m.discord_id
     where s.id = $1 and s.expires_at > now()
     group by m.id`,
    [hashToken(token)],
  );
  if (!row) return null;
  return { member: row, roleKeys: row.role_keys ?? [], unread: Number(row.unread ?? 0) };
}

/**
 * The stored hash of the current cookie, without a database call. Pages use it
 * to read a signed-in person's own row in the same round trip as their content.
 */
export async function sessionIdHash(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  return token ? hashToken(token) : null;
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
