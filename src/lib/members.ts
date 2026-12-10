import "server-only";

import { cache } from "react";
import { query, queryOne } from "@/lib/db";
import type { DiscordUser } from "@/lib/auth/discord";

export type MemberRow = {
  id: string;
  discord_id: string;
  username: string;
  global_name: string | null;
  avatar_hash: string | null;
  headline: string | null;
  bio: string | null;
  location: string | null;
  website_url: string | null;
  interests: string[];
  skills: string[];
  membership_state: "guest" | "member";
  guild_checked_at: Date | null;
  show_discord: boolean;
  created_at: Date;
  updated_at: Date;
  last_login_at: Date | null;
};

export const MEMBER_COLUMNS = `id, discord_id, username, global_name, avatar_hash, headline, bio,
  location, website_url, interests, skills, membership_state, guild_checked_at, show_discord,
  created_at, updated_at, last_login_at`;

/** Creates the member on first Discord sign-in, then refreshes identity fields. */
export async function upsertDiscordMember(user: DiscordUser): Promise<MemberRow> {
  const row = await queryOne<MemberRow>(
    `insert into members (discord_id, username, global_name, avatar_hash, last_login_at)
     values ($1, $2, $3, $4, now())
     on conflict (discord_id) do update set
       username = excluded.username,
       global_name = excluded.global_name,
       avatar_hash = excluded.avatar_hash,
       last_login_at = now()
     returning ${MEMBER_COLUMNS}`,
    [user.id, user.username, user.global_name ?? null, user.avatar ?? null],
  );
  if (!row) throw new Error("Could not create the member record.");
  return row;
}

export async function getMemberByDiscordId(discordId: string): Promise<MemberRow | null> {
  return queryOne<MemberRow>(
    `select ${MEMBER_COLUMNS} from members where discord_id = $1`,
    [discordId],
  );
}

/** Read once per request, shared by the page and its `generateMetadata`. */
export const getMemberByUsername = cache(async (username: string): Promise<MemberRow | null> => {
  return queryOne<MemberRow>(
    `select ${MEMBER_COLUMNS} from members
     where lower(username) = lower($1) or lower(coalesce(global_name, '')) = lower($1)
     order by (membership_state = 'member') desc
     limit 1`,
    [username],
  );
});

export async function listMembers(limit = 60, offset = 0): Promise<MemberRow[]> {
  return query<MemberRow>(
    `select ${MEMBER_COLUMNS} from members
     order by (membership_state = 'member') desc, last_login_at desc nulls last
     limit $1 offset $2`,
    [limit, offset],
  );
}

export async function countMembers(): Promise<number> {
  const row = await queryOne<{ count: string }>(
    `select count(*)::text as count from members where membership_state = 'member'`,
  );
  return Number(row?.count ?? 0);
}

export async function memberCountByDiscordIds(discordIds: string[]): Promise<Map<string, MemberRow>> {
  if (discordIds.length === 0) return new Map();
  const rows = await query<MemberRow>(
    `select ${MEMBER_COLUMNS} from members where discord_id = any($1::text[])`,
    [discordIds],
  );
  return new Map(rows.map((row) => [row.discord_id, row]));
}
