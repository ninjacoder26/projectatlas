import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { createSession } from "@/lib/auth/session";
import { upsertDiscordMember } from "@/lib/members";
import { execute } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Local-only sign-in used to exercise member and admin flows without Discord.
 * It exists only when ATLASHUB_DEV_AUTH=1 and NODE_ENV is not production, and
 * cannot sign in a real Discord ID.
 */
const PRESETS = {
  owner: { id: "900000000000000001", username: "dev-owner", role: "owner" },
  admin: { id: "900000000000000002", username: "dev-admin", role: "admin" },
  event_manager: { id: "900000000000000003", username: "dev-events", role: "event_manager" },
  member: { id: "900000000000000004", username: "dev-member", role: "member" },
  guest: { id: "900000000000000005", username: "dev-guest", role: "guest" },
} as const;

export async function GET(request: Request) {
  const env = getEnv();
  if (!env.devAuth) {
    return NextResponse.redirect(new URL("/login?error=dev-auth-disabled", env.publicUrl));
  }
  const url = new URL(request.url);
  const presetKey = (url.searchParams.get("as") ?? "owner") as keyof typeof PRESETS;
  const preset = PRESETS[presetKey] ?? PRESETS.owner;
  const next = url.searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  await upsertDiscordMember({
    id: preset.id,
    username: preset.username,
    global_name: preset.username,
    avatar: null,
  });
  await execute(
    `update members set membership_state = $2, guild_checked_at = now(),
       headline = coalesce(headline, 'Local development account')
     where discord_id = $1`,
    [preset.id, preset.role === "guest" ? "guest" : "member"],
  );
  await execute(`delete from member_roles where discord_id = $1 and source = 'platform'`, [
    preset.id,
  ]);
  if (preset.role !== "guest" && preset.role !== "member") {
    await execute(
      `insert into member_roles (discord_id, role_key, source, granted_by)
       values ($1, $2, 'platform', 'dev-auth')`,
      [preset.id, preset.role],
    );
  }
  await createSession(preset.id);
  return NextResponse.redirect(new URL(safeNext, env.publicUrl));
}
