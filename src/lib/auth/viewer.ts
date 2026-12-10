import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { readSessionMember } from "@/lib/auth/session";
import { getMemberByDiscordId, type MemberRow } from "@/lib/members";
import { membershipIsStale, roleKeysFor, verifyMembership } from "@/lib/roles";
import {
  can,
  isRoleKey,
  isStaff,
  permissionsForRoles,
  type Permission,
  type RoleKey,
} from "@/lib/permissions";
import { getEnv } from "@/lib/env";

export type Viewer = {
  member: MemberRow;
  roles: RoleKey[];
  permissions: Set<Permission>;
  /** Atlas server member, as last verified against Discord. */
  isMember: boolean;
  /** Whether the platform holds an up-to-date membership answer. */
  membershipVerified: boolean;
  /** Unread notifications, so the header does not need a second query. */
  unread: number;
  isStaff: boolean;
};

/**
 * Resolves the signed-in person. Session and member are read once per request
 * (React `cache`), and a stale membership answer is refreshed here.
 *
 * If Discord is briefly unreachable the last verified state is kept, so members
 * are not locked out by a Discord outage; a successful re-check that reports
 * "not in the guild" downgrades immediately.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // One query returns the session, the member row and the role keys together.
  const session = await readSessionMember();
  if (!session) return null;
  let member = session.member;
  let roles = session.roleKeys.filter(isRoleKey);

  let membershipVerified = Boolean(member.guild_checked_at);
  const env = getEnv();
  const canVerify = Boolean(env.discordBotToken && env.discordGuildId);
  if (canVerify && membershipIsStale(member.guild_checked_at)) {
    const result = await verifyMembership(member.discord_id);
    membershipVerified = result.verified;
    if (result.verified) {
      member = (await getMemberByDiscordId(member.discord_id)) ?? member;
      // The re-check may have granted or removed Discord-sourced roles.
      roles = await roleKeysFor(member.discord_id);
    }
  }

  const permissions = permissionsForRoles(roles);
  return {
    member,
    roles,
    permissions,
    isMember: member.membership_state === "member",
    membershipVerified,
    unread: session.unread,
    isStaff: isStaff(permissions),
  };
});

/** Pages under /admin: never reveal an admin page to a non-staff visitor. */
export async function requireStaffPage(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/admin");
  if (!viewer.isStaff) redirect("/");
  return viewer;
}

export async function requirePermissionPage(permission: Permission): Promise<Viewer> {
  const viewer = await requireStaffPage();
  if (!can(viewer.permissions, permission)) redirect("/admin");
  return viewer;
}

export async function requireViewerPage(next = "/"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

export async function requireMemberPage(next = "/"): Promise<Viewer> {
  const viewer = await requireViewerPage(next);
  if (!viewer.isMember) redirect("/?notice=members-only");
  return viewer;
}
