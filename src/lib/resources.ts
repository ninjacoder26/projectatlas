import "server-only";

import { query, queryOne } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { slugify, uniqueSlug } from "@/lib/format";

export type ResourceCategory = "guide" | "reference" | "tool" | "recommendation" | "discord";
export type ResourceRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string | null;
  category: ResourceCategory;
  url: string | null;
  discord_channel_id: string | null;
  status: "draft" | "published" | "archived";
  pinned: boolean;
  author_discord_id: string | null;
  author_name: string;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `id, slug, title, summary, body, category, url, discord_channel_id, status,
  pinned, author_discord_id, author_name, created_at, updated_at`;

export const RESOURCE_CATEGORIES: ResourceCategory[] = [
  "guide",
  "reference",
  "tool",
  "recommendation",
  "discord",
];

export async function listResources(options: { includeDrafts?: boolean } = {}): Promise<ResourceRow[]> {
  return query<ResourceRow>(
    `select ${COLUMNS} from resources
     where ($1::boolean or status = 'published')
     order by (status = 'published') desc, pinned desc, category, title`,
    [options.includeDrafts ?? false],
  );
}

export async function getResourceById(id: string): Promise<ResourceRow | null> {
  return queryOne<ResourceRow>(`select ${COLUMNS} from resources where id = $1`, [id]);
}

async function nextSlug(title: string): Promise<string> {
  const base = slugify(title, "resource");
  const rows = await query<{ slug: string }>(`select slug from resources where slug like $1`, [
    `${base}%`,
  ]);
  return uniqueSlug(base, rows.map((row) => row.slug), "resource");
}

export type ResourceInput = {
  title: string;
  summary: string;
  body: string | null;
  category: ResourceCategory;
  url: string | null;
  discordChannelId: string | null;
  pinned: boolean;
  status: "draft" | "published";
};

export async function createResource(
  input: ResourceInput,
  author: { discordId: string; name: string },
): Promise<ResourceRow> {
  const slug = await nextSlug(input.title);
  const row = await queryOne<ResourceRow>(
    `insert into resources (slug, title, summary, body, category, url, discord_channel_id,
       pinned, status, author_discord_id, author_name)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning ${COLUMNS}`,
    [
      slug,
      input.title,
      input.summary,
      input.body,
      input.category,
      input.url,
      input.discordChannelId,
      input.pinned,
      input.status,
      author.discordId,
      author.name,
    ],
  );
  if (!row) throw new Error("The resource could not be created.");
  await recordAudit({
    actorDiscordId: author.discordId,
    actorName: author.name,
    action: "resource.create",
    targetType: "resource",
    targetId: row.id,
    summary: `Added “${row.title}” to community resources`,
  });
  return row;
}

export async function updateResource(
  id: string,
  input: ResourceInput,
  actor: { discordId: string; name: string },
): Promise<ResourceRow> {
  const row = await queryOne<ResourceRow>(
    `update resources set title = $2, summary = $3, body = $4, category = $5, url = $6,
       discord_channel_id = $7, pinned = $8, status = $9
     where id = $1 returning ${COLUMNS}`,
    [
      id,
      input.title,
      input.summary,
      input.body,
      input.category,
      input.url,
      input.discordChannelId,
      input.pinned,
      input.status,
    ],
  );
  if (!row) throw new Error("That resource no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "resource.update",
    targetType: "resource",
    targetId: id,
    summary: `Updated “${row.title}”`,
  });
  return row;
}

export async function setResourceStatus(
  id: string,
  status: "draft" | "published" | "archived",
  actor: { discordId: string; name: string },
): Promise<void> {
  const row = await queryOne<{ title: string }>(
    `update resources set status = $2 where id = $1 returning title`,
    [id, status],
  );
  if (!row) throw new Error("That resource no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: `resource.${status}`,
    targetType: "resource",
    targetId: id,
    summary: `Set “${row.title}” to ${status}`,
  });
}
