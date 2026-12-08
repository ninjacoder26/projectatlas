import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { unauthorized, verifyIrisRequest } from "@/lib/iris-auth";
import { enqueueIrisDelivery, logIrisEvent } from "@/lib/iris";
import {
  createAnnouncement,
  getAnnouncementByDiscordMessageId,
  publishAnnouncement,
  type AnnouncementCategory,
} from "@/lib/dispatch";

export const dynamic = "force-dynamic";

const CATEGORIES: AnnouncementCategory[] = [
  "platform",
  "development",
  "event",
  "tournament",
  "community",
];

const URL_MAX = 20000;

/**
 * Iris publishes an authorised announcement from Discord. The row is marked
 * `source = 'iris'` so it is never sent back to Discord, and a Discord message
 * ID makes retries idempotent.
 */
export async function POST(request: Request) {
  if (!verifyIrisRequest(request)) return unauthorized();

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Expected JSON." }, { status: 400 });
  }
  const body = payload as Record<string, unknown>;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  const summary = typeof body.summary === "string" ? body.summary.trim().slice(0, 300) : null;
  const category = typeof body.category === "string" ? body.category : "community";
  const authorDiscordId =
    typeof body.authorDiscordId === "string" && /^\d{15,25}$/.test(body.authorDiscordId)
      ? body.authorDiscordId
      : null;
  const authorName =
    typeof body.authorName === "string" && body.authorName.trim()
      ? body.authorName.trim().slice(0, 64)
      : "Atlas staff";
  const discordMessageId =
    typeof body.discordMessageId === "string" && /^\d{15,25}$/.test(body.discordMessageId)
      ? body.discordMessageId
      : null;

  if (title.length < 3 || title.length > 140) {
    return NextResponse.json({ ok: false, error: "Title must be 3–140 characters." }, { status: 400 });
  }
  if (text.length < 1 || text.length > URL_MAX) {
    return NextResponse.json({ ok: false, error: "Body is empty or too long." }, { status: 400 });
  }
  if (!CATEGORIES.includes(category as AnnouncementCategory)) {
    return NextResponse.json({ ok: false, error: "Unknown category." }, { status: 400 });
  }

  if (discordMessageId) {
    const existing = await getAnnouncementByDiscordMessageId(discordMessageId);
    if (existing) {
      return NextResponse.json({
        ok: true,
        duplicate: true,
        id: existing.id,
        slug: existing.slug,
      });
    }
  }

  try {
    if (authorDiscordId) {
      // Keep the author link valid even if this moderator has never opened the site.
      await execute(
        `insert into members (discord_id, username, membership_state)
         values ($1, $2, 'member') on conflict (discord_id) do nothing`,
        [authorDiscordId, authorName],
      );
    }
    const row = await createAnnouncement({
      title,
      summary: summary && summary.length > 0 ? summary : null,
      body: text,
      category: category as AnnouncementCategory,
      status: "published",
      pinned: false,
      author: { discordId: authorDiscordId, name: authorName },
      source: "iris",
    });
    if (discordMessageId) {
      await execute(`update announcements set discord_message_id = $2 where id = $1`, [
        row.id,
        discordMessageId,
      ]);
    }
    await publishAnnouncement(row.id, {
      discordId: authorDiscordId ?? "iris",
      name: authorName,
    });
    // Explicitly never enqueue back to Discord: the item came from there.
    await enqueueIrisDelivery({
      kind: "announcement",
      entityType: "announcement",
      entityId: row.id,
      idempotencyKey: `announcement:${row.id}`,
      payload: { title: row.title },
      source: "iris",
    });
    await logIrisEvent("inbound", "dispatch", true, 201, title);
    return NextResponse.json({
      ok: true,
      id: row.id,
      slug: row.slug,
      url: `/dispatch/${row.slug}`,
    });
  } catch (error) {
    await logIrisEvent(
      "inbound",
      "dispatch",
      false,
      500,
      error instanceof Error ? error.message : "unknown",
    );
    return NextResponse.json(
      { ok: false, error: "Atlas could not publish that announcement." },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ ok: false, error: "Use POST." }, { status: 405 });
}

export async function HEAD() {
  const row = await queryOne<{ ok: boolean }>(`select true as ok`);
  return new Response(null, { status: row ? 204 : 500 });
}
