import "server-only";

import { query, execute } from "@/lib/db";
import { fetchGuildMember } from "@/lib/auth/discord";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { isRoleKey, type RoleKey } from "@/lib/permissions";

/** How long a verified guild membership is trusted before re-checking. */
const MEMBERSHIP_TTL_MS = 15 * 60 * 1000;

export type MemberRoleRow = {
  role_key: RoleKey;
  source: "platform" | "discord";
  granted_at: Date;
  granted_by: string | null;
};

export async function listMemberRoles(discordId: string): Promise<MemberRoleRow[]> {
  return query<MemberRoleRow>(
    `select role_key, source, granted_at, granted_by from member_roles
     where discord_id = $1 order by granted_at`,
    [discordId],
  );
}

export async function roleKeysFor(discordId: string): Promise<RoleKey[]> {
  const rows = await query<{ role_key: string }>(
    `select distinct role_key from member_roles where discord_id = $1`,
    [discordId],
  );
  return rows.map((row) => row.role_key).filter(isRoleKey);
}

/**
 * Applies Discord role mappings: grants the mapped platform roles and removes
 * Discord-sourced roles that no longer apply. Manual (platform) grants are never
 * touched here.
 */
export async function syncDiscordRoles(discordId: string, discordRoleIds: string[]): Promise<void> {
  const desired = await query<{ role_key: RoleKey }>(
    `select distinct role_key from discord_role_mappings where discord_role_id = any($1::text[])`,
    [discordRoleIds],
  );
  const desiredKeys = desired.map((row) => row.role_key);
  if (desiredKeys.length > 0) {
    await execute(
      `insert into member_roles (discord_id, role_key, source, granted_by)
       select $1, key, 'discord', 'discord'
       from unnest($2::text[]) as key
       on conflict (discord_id, role_key, source) do nothing`,
      [discordId, desiredKeys],
    );
  }
  await execute(
    `delete from member_roles
     where discord_id = $1 and source = 'discord' and role_key <> all($2::text[])`,
    [discordId, desiredKeys],
  );
}

/** Owner IDs from OWNER_DISCORD_IDS always hold the owner role. */
export async function bootstrapOwner(discordId: string): Promise<void> {
  const owners = getEnv().ownerDiscordIds;
  if (!owners.includes(discordId)) return;
  await execute(
    `insert into member_roles (discord_id, role_key, source, granted_by)
     values ($1, 'owner', 'platform', 'environment')
     on conflict (discord_id, role_key, source) do nothing`,
    [discordId],
  );
}

export type MembershipResult = {
  /** Whether a definitive answer was available from Discord. */
  verified: boolean;
  isMember: boolean;
  lastCheckedAt: Date | null;
  reason: "unconfigured" | "unreachable" | "checked";
};

/**
 * Re-checks guild membership with the bot token. This is the only place that
 * decides whether an authenticated person is an Atlas member.
 */
export async function verifyMembership(discordId: string): Promise<MembershipResult> {
  const lookup = await fetchGuildMember(discordId);
  if (!lookup.available) {
    const env = getEnv();
    return {
      verified: false,
      isMember: false,
      lastCheckedAt: null,
      reason: env.discordBotToken && env.discordGuildId ? "unreachable" : "unconfigured",
    };
  }
  const isMember = Boolean(lookup.member);
  const checkedAt = new Date();
  await execute(
    `update members set membership_state = $2, guild_checked_at = $3 where discord_id = $1`,
    [discordId, isMember ? "member" : "guest", checkedAt],
  );
  if (lookup.member) {
    await syncDiscordRoles(discordId, lookup.member.roles ?? []);
    await bootstrapOwner(discordId);
  } else {
    await execute(
      `delete from member_roles where discord_id = $1 and source = 'discord'`,
      [discordId],
    );
  }
  return { verified: true, isMember, lastCheckedAt: checkedAt, reason: "checked" };
}

export function membershipIsStale(lastCheckedAt: Date | null): boolean {
  if (!lastCheckedAt) return true;
  return Date.now() - lastCheckedAt.getTime() > MEMBERSHIP_TTL_MS;
}

export async function assignRole(
  actorDiscordId: string,
  actorName: string,
  targetDiscordId: string,
  roleKey: RoleKey,
): Promise<void> {
  await execute(
    `insert into member_roles (discord_id, role_key, source, granted_by)
     values ($1, $2, 'platform', $3)
     on conflict (discord_id, role_key, source) do update set granted_by = excluded.granted_by`,
    [targetDiscordId, roleKey, actorDiscordId],
  );
  await recordAudit({
    actorDiscordId,
    actorName,
    action: "role.assign",
    targetType: "member",
    targetId: targetDiscordId,
    summary: `Granted ${roleKey} to ${targetDiscordId}`,
    metadata: { role: roleKey },
  });
}

export async function revokeRole(
  actorDiscordId: string,
  actorName: string,
  targetDiscordId: string,
  roleKey: RoleKey,
): Promise<void> {
  await execute(
    `delete from member_roles where discord_id = $1 and role_key = $2 and source = 'platform'`,
    [targetDiscordId, roleKey],
  );
  await recordAudit({
    actorDiscordId,
    actorName,
    action: "role.revoke",
    targetType: "member",
    targetId: targetDiscordId,
    summary: `Revoked ${roleKey} from ${targetDiscordId}`,
    metadata: { role: roleKey },
  });
}

export type RoleMapping = {
  discord_role_id: string;
  role_key: RoleKey;
  created_at: Date;
};

export async function listRoleMappings(): Promise<RoleMapping[]> {
  return query<RoleMapping>(
    `select discord_role_id, role_key, created_at from discord_role_mappings order by created_at`,
  );
}

export async function setRoleMapping(
  actorDiscordId: string,
  actorName: string,
  discordRoleId: string,
  roleKey: RoleKey,
): Promise<void> {
  await execute(
    `insert into discord_role_mappings (discord_role_id, role_key, created_by)
     values ($1, $2, $3)
     on conflict (discord_role_id) do update set role_key = excluded.role_key`,
    [discordRoleId, roleKey, actorDiscordId],
  );
  await recordAudit({
    actorDiscordId,
    actorName,
    action: "role.map",
    targetType: "discord_role",
    targetId: discordRoleId,
    summary: `Mapped Discord role ${discordRoleId} to ${roleKey}`,
    metadata: { role: roleKey },
  });
}

export async function removeRoleMapping(
  actorDiscordId: string,
  actorName: string,
  discordRoleId: string,
): Promise<void> {
  await execute(`delete from discord_role_mappings where discord_role_id = $1`, [discordRoleId]);
  await recordAudit({
    actorDiscordId,
    actorName,
    action: "role.unmap",
    targetType: "discord_role",
    targetId: discordRoleId,
    summary: `Removed the mapping for Discord role ${discordRoleId}`,
  });
}
