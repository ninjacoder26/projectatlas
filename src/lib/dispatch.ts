import "server-only";

import { cache } from "react";
import { isUuid, query, queryOne } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { notifyMembers } from "@/lib/notifications";
import { enqueueIrisDelivery } from "@/lib/iris";
import { announcementPayload } from "@/lib/iris-messages";
import { scheduleDeliveryFlush } from "@/lib/iris-queue";
import { slugify, uniqueSlug } from "@/lib/format";

export type AnnouncementCategory = "platform" | "development" | "event" | "tournament" | "community";
export type AnnouncementStatus = "draft" | "published" | "archived";

export type AnnouncementRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string;
  category: AnnouncementCategory;
  status: AnnouncementStatus;
  pinned: boolean;
  author_discord_id: string | null;
  author_name: string;
  source: "hub" | "iris";
  discord_message_id: string | null;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `id, slug, title, summary, body, category, status, pinned, author_discord_id,
  author_name, source, discord_message_id, published_at, created_at, updated_at`;

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  "platform",
  "development",
  "event",
  "tournament",
  "community",
];

export async function listAnnouncements(options: {
  includeUnpublished?: boolean;
  category?: AnnouncementCategory | null;
  limit?: number;
  offset?: number;
} = {}): Promise<AnnouncementRow[]> {
  const include = options.includeUnpublished ?? false;
  return query<AnnouncementRow>(
    `select ${COLUMNS} from announcements
     where ($1::boolean or status = 'published')
       and ($2::text is null or category = $2)
     order by pinned desc, published_at desc nulls last, created_at desc
     limit $3 offset $4`,
    [include, options.category ?? null, options.limit ?? 30, options.offset ?? 0],
  );
}

/** Read once per request, shared by the page and its `generateMetadata`. */
export const getAnnouncementBySlug = cache(async (slug: string): Promise<AnnouncementRow | null> => {
  return queryOne<AnnouncementRow>(`select ${COLUMNS} from announcements where slug = $1`, [slug]);
});

export async function getAnnouncementById(id: string): Promise<AnnouncementRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<AnnouncementRow>(`select ${COLUMNS} from announcements where id = $1`, [id]);
}

export async function getAnnouncementByDiscordMessageId(
  discordMessageId: string,
): Promise<AnnouncementRow | null> {
  return queryOne<AnnouncementRow>(
    `select ${COLUMNS} from announcements where discord_message_id = $1 limit 1`,
    [discordMessageId],
  );
}

async function nextSlug(title: string): Promise<string> {
  const base = slugify(title, "dispatch");
  const rows = await query<{ slug: string }>(
    `select slug from announcements where slug like $1`,
    [`${base}%`],
  );
  return uniqueSlug(base, rows.map((row) => row.slug), "dispatch");
}

export async function createAnnouncement(input: {
  title: string;
  summary: string | null;
  body: string;
  category: AnnouncementCategory;
  status: AnnouncementStatus;
  pinned: boolean;
  author: { discordId: string | null; name: string };
  source?: "hub" | "iris";
}): Promise<AnnouncementRow> {
  const slug = await nextSlug(input.title);
  const row = await queryOne<AnnouncementRow>(
    `insert into announcements
       (slug, title, summary, body, category, status, pinned, author_discord_id, author_name,
        source, published_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        case when $6 = 'published' then now() else null end)
     returning ${COLUMNS}`,
    [
      slug,
      input.title,
      input.summary,
      input.body,
      input.category,
      input.status,
      input.pinned,
      input.author.discordId,
      input.author.name,
      input.source ?? "hub",
    ],
  );
  if (!row) throw new Error("The announcement could not be created.");
  return row;
}

export async function updateAnnouncement(
  id: string,
  input: {
    title: string;
    summary: string | null;
    body: string;
    category: AnnouncementCategory;
    pinned: boolean;
  },
): Promise<AnnouncementRow> {
  const row = await queryOne<AnnouncementRow>(
    `update announcements set title = $2, summary = $3, body = $4, category = $5, pinned = $6
     where id = $1 returning ${COLUMNS}`,
    [id, input.title, input.summary, input.body, input.category, input.pinned],
  );
  if (!row) throw new Error("The announcement could not be updated.");
  return row;
}

/** Publishes an announcement and mirrors it to Discord once. */
export async function publishAnnouncement(
  id: string,
  actor: { discordId: string; name: string },
): Promise<AnnouncementRow> {
  const row = await queryOne<AnnouncementRow>(
    `update announcements
     set status = 'published', published_at = coalesce(published_at, now())
     where id = $1 returning ${COLUMNS}`,
    [id],
  );
  if (!row) throw new Error("The announcement no longer exists.");

  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "dispatch.publish",
    targetType: "announcement",
    targetId: id,
    summary: `Published “${row.title}” in Atlas Dispatch`,
    metadata: { category: row.category, source: row.source },
  });

  await notifyMembers({
    kind: "announcement",
    title: row.title,
    body: row.summary ?? undefined,
    href: `/dispatch/${row.slug}`,
    dedupeKey: `announcement:${row.id}`,
  });

  if (row.source === "hub") {
    const deliveryId = await enqueueIrisDelivery({
      kind: "announcement",
      entityType: "announcement",
      entityId: row.id,
      idempotencyKey: `announcement:${row.id}`,
      payload: announcementPayload({
        title: row.title,
        summary: row.summary,
        category: row.category,
        slug: row.slug,
        author_name: row.author_name,
      }),
    });
    if (deliveryId) scheduleDeliveryFlush();
  }
  return row;
}

export async function archiveAnnouncement(
  id: string,
  actor: { discordId: string; name: string },
): Promise<void> {
  await query(`update announcements set status = 'archived' where id = $1`, [id]);
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "dispatch.archive",
    targetType: "announcement",
    targetId: id,
    summary: "Archived an Atlas Dispatch announcement",
  });
}
