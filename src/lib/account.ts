import "server-only";

import { query } from "@/lib/db";
import { ROLE_LABELS, isRoleKey } from "@/lib/permissions";

/** Human-readable role summary for the account page. */
export async function getMemberRolesLabel(discordId: string): Promise<string> {
  const rows = await query<{ role_key: string }>(
    `select distinct role_key from member_roles where discord_id = $1`,
    [discordId],
  );
  const labels = rows
    .map((row) => row.role_key)
    .filter(isRoleKey)
    .map((role) => ROLE_LABELS[role]);
  return labels.join(", ");
}
