import "server-only";

import { query, execute } from "@/lib/db";

export const NOTIFICATION_KINDS = [
  "announcement",
  "event",
  "tournament",
  "match",
  "hackathon",
  "submission",
  "project",
  "system",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  announcement: "Atlas Dispatch",
  event: "Events and schedules",
  tournament: "Tournaments and brackets",
  match: "Match results",
  hackathon: "Hackathons and deadlines",
  submission: "Submission status",
  project: "Project reviews",
  system: "Platform notices",
};

export type NotificationRow = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  href: string | null;
  created_at: Date;
  read_at: Date | null;
};

/** Inserts one notification into every eligible member's inbox. */
export async function notifyMembers(input: {
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  dedupeKey: string;
}): Promise<void> {
  await execute(
    `insert into notifications (discord_id, kind, title, body, href, dedupe_key)
     select m.discord_id, $1, $2, $3, $4, $5
     from members m
     left join notification_preferences p
       on p.discord_id = m.discord_id and p.kind = $1
     where m.membership_state = 'member' and coalesce(p.in_app, true)
     on conflict (discord_id, dedupe_key) do nothing`,
    [input.kind, input.title.slice(0, 200), input.body?.slice(0, 1000) ?? null, input.href ?? null, input.dedupeKey],
  );
}

/** Inserts a notification for specific members, honouring their preferences. */
export async function notifySpecificMembers(
  discordIds: string[],
  input: {
    kind: NotificationKind;
    title: string;
    body?: string;
    href?: string;
    dedupeKey: string;
  },
): Promise<void> {
  const ids = Array.from(new Set(discordIds.filter(Boolean)));
  if (ids.length === 0) return;
  await execute(
    `insert into notifications (discord_id, kind, title, body, href, dedupe_key)
     select m.discord_id, $1, $2, $3, $4, $5
     from members m
     left join notification_preferences p
       on p.discord_id = m.discord_id and p.kind = $1
     where m.discord_id = any($6::text[]) and coalesce(p.in_app, true)
     on conflict (discord_id, dedupe_key) do nothing`,
    [
      input.kind,
      input.title.slice(0, 200),
      input.body?.slice(0, 1000) ?? null,
      input.href ?? null,
      input.dedupeKey,
      ids,
    ],
  );
}

export async function listNotifications(discordId: string, limit = 30): Promise<NotificationRow[]> {
  return query<NotificationRow>(
    `select id, kind, title, body, href, created_at, read_at
     from notifications where discord_id = $1 order by created_at desc limit $2`,
    [discordId, limit],
  );
}

export async function unreadNotificationCount(discordId: string): Promise<number> {
  const rows = await query<{ count: string }>(
    `select count(*)::text as count from notifications where discord_id = $1 and read_at is null`,
    [discordId],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function markNotificationRead(discordId: string, id: string): Promise<void> {
  await execute(
    `update notifications set read_at = now() where id = $1 and discord_id = $2 and read_at is null`,
    [id, discordId],
  );
}

export async function markAllNotificationsRead(discordId: string): Promise<void> {
  await execute(
    `update notifications set read_at = now() where discord_id = $1 and read_at is null`,
    [discordId],
  );
}

export type NotificationPreference = {
  kind: NotificationKind;
  in_app: boolean;
  discord_dm: boolean;
};

export async function listNotificationPreferences(
  discordId: string,
): Promise<NotificationPreference[]> {
  const rows = await query<NotificationPreference>(
    `select kind, in_app, discord_dm from notification_preferences where discord_id = $1`,
    [discordId],
  );
  const byKind = new Map(rows.map((row) => [row.kind, row]));
  return NOTIFICATION_KINDS.map((kind) => ({
    kind,
    in_app: byKind.get(kind)?.in_app ?? true,
    discord_dm: byKind.get(kind)?.discord_dm ?? false,
  }));
}

export async function setNotificationPreference(
  discordId: string,
  kind: NotificationKind,
  inApp: boolean,
): Promise<void> {
  await execute(
    `insert into notification_preferences (discord_id, kind, in_app, discord_dm)
     values ($1, $2, $3, false)
     on conflict (discord_id, kind) do update set in_app = excluded.in_app`,
    [discordId, kind, inApp],
  );
}
