import "server-only";

import { cache } from "react";
import { isUuid, query, queryOne, transaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { notifyMembers, notifySpecificMembers } from "@/lib/notifications";
import { enqueueIrisDelivery } from "@/lib/iris";
import { eventPayload } from "@/lib/iris-messages";
import { scheduleDeliveryFlush } from "@/lib/iris-queue";
import { slugify, uniqueSlug } from "@/lib/format";

export type EventKind = "community" | "game_night" | "workshop" | "meetup" | "competition";
export type EventStatus =
  | "draft"
  | "published"
  | "registration_open"
  | "registration_closed"
  | "live"
  | "completed"
  | "cancelled";

export type EventRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  kind: EventKind;
  starts_at: Date;
  ends_at: Date | null;
  timezone: string;
  location: string;
  capacity: number | null;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  status: EventStatus;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  registered_count?: number;
};

const COLUMNS = `id, slug, title, summary, description, kind, starts_at, ends_at, timezone,
  location, capacity, registration_opens_at, registration_closes_at, status, created_by,
  created_at, updated_at`;

export const EVENT_KINDS: EventKind[] = [
  "community",
  "game_night",
  "workshop",
  "meetup",
  "competition",
];

export async function listEvents(options: {
  includeDrafts?: boolean;
  includePast?: boolean;
  limit?: number;
} = {}): Promise<EventRow[]> {
  return query<EventRow>(
    `select ${COLUMNS},
       (select count(*) from event_registrations r
         where r.event_id = events.id and r.status in ('registered', 'attended'))::int
         as registered_count
     from events
     where ($1::boolean or status not in ('draft', 'cancelled'))
       and ($2::boolean or starts_at >= now() - interval '2 hours')
     order by starts_at asc limit $3`,
    [options.includeDrafts ?? false, options.includePast ?? false, options.limit ?? 40],
  );
}

/**
 * Read once per request. A page and its `generateMetadata` ask for the same
 * event, so the second caller is answered from memory.
 */
export const getEventBySlug = cache(async (slug: string): Promise<EventRow | null> => {
  return queryOne<EventRow>(
    `select ${COLUMNS},
       (select count(*) from event_registrations r
         where r.event_id = events.id and r.status in ('registered', 'attended'))::int
         as registered_count
     from events where slug = $1`,
    [slug],
  );
});

export async function getEventById(id: string): Promise<EventRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<EventRow>(
    `select ${COLUMNS},
       (select count(*) from event_registrations r
         where r.event_id = events.id and r.status in ('registered', 'attended'))::int
         as registered_count
     from events where id = $1`,
    [id],
  );
}

async function nextSlug(title: string): Promise<string> {
  const base = slugify(title, "event");
  const rows = await query<{ slug: string }>(`select slug from events where slug like $1`, [
    `${base}%`,
  ]);
  return uniqueSlug(base, rows.map((row) => row.slug), "event");
}

export async function createEvent(
  input: {
    title: string;
    summary: string | null;
    description: string | null;
    kind: EventKind;
    startsAt: Date;
    endsAt: Date | null;
    timezone: string;
    location: string;
    capacity: number | null;
    registrationOpensAt: Date | null;
    registrationClosesAt: Date | null;
    status: EventStatus;
  },
  actor: { discordId: string; name: string },
): Promise<EventRow> {
  const slug = await nextSlug(input.title);
  const row = await queryOne<EventRow>(
    `insert into events (slug, title, summary, description, kind, starts_at, ends_at, timezone,
       location, capacity, registration_opens_at, registration_closes_at, status, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     returning ${COLUMNS}`,
    [
      slug,
      input.title,
      input.summary,
      input.description,
      input.kind,
      input.startsAt,
      input.endsAt,
      input.timezone,
      input.location,
      input.capacity,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.status,
      actor.discordId,
    ],
  );
  if (!row) throw new Error("The event could not be created.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "event.create",
    targetType: "event",
    targetId: row.id,
    summary: `Created “${row.title}” (${row.status})`,
    metadata: { startsAt: row.starts_at.toISOString() },
  });
  if (row.status !== "draft") await announceEvent(row, actor);
  return row;
}

export async function updateEvent(
  id: string,
  input: {
    title: string;
    summary: string | null;
    description: string | null;
    kind: EventKind;
    startsAt: Date;
    endsAt: Date | null;
    timezone: string;
    location: string;
    capacity: number | null;
    registrationOpensAt: Date | null;
    registrationClosesAt: Date | null;
    status: EventStatus;
  },
  actor: { discordId: string; name: string },
): Promise<EventRow> {
  const previous = await getEventById(id);
  if (!previous) throw new Error("That event no longer exists.");
  const row = await queryOne<EventRow>(
    `update events set title = $2, summary = $3, description = $4, kind = $5, starts_at = $6,
       ends_at = $7, timezone = $8, location = $9, capacity = $10, registration_opens_at = $11,
       registration_closes_at = $12, status = $13
     where id = $1 returning ${COLUMNS}`,
    [
      id,
      input.title,
      input.summary,
      input.description,
      input.kind,
      input.startsAt,
      input.endsAt,
      input.timezone,
      input.location,
      input.capacity,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.status,
    ],
  );
  if (!row) throw new Error("The event could not be updated.");

  const scheduleChanged = previous.starts_at.getTime() !== row.starts_at.getTime();
  const becamePublished = previous.status === "draft" && row.status !== "draft";
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: scheduleChanged ? "event.schedule" : "event.update",
    targetType: "event",
    targetId: id,
    summary: scheduleChanged
      ? `Moved “${row.title}” to ${row.starts_at.toISOString().slice(0, 16).replace("T", " ")} UTC`
      : `Updated “${row.title}”`,
  });

  if (becamePublished) {
    await announceEvent(row, actor);
  } else if (scheduleChanged && row.status !== "draft" && row.status !== "cancelled") {
    await notifySpecificMembers(await registeredDiscordIds(id), {
      kind: "event",
      title: `${row.title} has a new time`,
      body: `Now ${row.starts_at.toISOString().slice(0, 16).replace("T", " ")} UTC.`,
      href: `/events/${row.slug}`,
      dedupeKey: `event-schedule:${id}:${row.starts_at.toISOString()}`,
    });
    await enqueueIrisDelivery({
      kind: "event_schedule",
      entityType: "event",
      entityId: id,
      idempotencyKey: `event-schedule:${id}:${row.starts_at.toISOString()}`,
      payload: eventPayload({ ...row, summary: `Schedule change — ${row.summary ?? ""}`.trim() }),
    });
    scheduleDeliveryFlush();
  }
  return row;
}

export async function announceEvent(
  event: EventRow,
  actor: { discordId: string; name: string },
): Promise<void> {
  await notifyMembers({
    kind: "event",
    title: `New event: ${event.title}`,
    body: event.summary ?? `${event.starts_at.toISOString().slice(0, 16).replace("T", " ")} UTC at ${event.location}`,
    href: `/events/${event.slug}`,
    dedupeKey: `event-publish:${event.id}`,
  });
  await enqueueIrisDelivery({
    kind: "event",
    entityType: "event",
    entityId: event.id,
    idempotencyKey: `event:${event.id}`,
    payload: eventPayload(event),
  });
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "event.publish",
    targetType: "event",
    targetId: event.id,
    summary: `Published “${event.title}”`,
  });
  scheduleDeliveryFlush();
}

export async function setEventStatus(
  id: string,
  status: EventStatus,
  actor: { discordId: string; name: string },
): Promise<void> {
  const previous = await getEventById(id);
  if (!previous) throw new Error("That event no longer exists.");
  const row = await queryOne<EventRow>(
    `update events set status = $2 where id = $1 returning ${COLUMNS}`,
    [id, status],
  );
  if (!row) throw new Error("That event no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "event.status",
    targetType: "event",
    targetId: id,
    summary: `Set “${row.title}” to ${status.replace(/_/g, " ")}`,
  });
  // Leaving draft is a publication: announce it the same way Save does.
  if (previous.status === "draft" && status !== "draft" && status !== "cancelled") {
    await announceEvent(row, actor);
  }
}

export function registrationState(event: EventRow): "open" | "closes_soon" | "closed" | "full" | "ended" {
  const now = Date.now();
  if (event.status === "cancelled" || event.status === "completed") return "ended";
  if (event.starts_at.getTime() < now) return "ended";
  if (event.registration_closes_at && event.registration_closes_at.getTime() < now) return "closed";
  if (event.registration_opens_at && event.registration_opens_at.getTime() > now) return "closed";
  if (!["published", "registration_open", "registration_closed"].includes(event.status)) {
    return "closed";
  }
  if (event.status === "registration_closed") return "closed";
  if (event.capacity && (event.registered_count ?? 0) >= event.capacity) return "full";
  const closesAt = event.registration_closes_at?.getTime();
  if (closesAt && closesAt - now < 1000 * 60 * 60 * 48) return "closes_soon";
  return "open";
}

export async function registeredDiscordIds(eventId: string): Promise<string[]> {
  const rows = await query<{ discord_id: string }>(
    `select discord_id from event_registrations
     where event_id = $1 and status in ('registered', 'waitlisted')`,
    [eventId],
  );
  return rows.map((row) => row.discord_id);
}

export type RegistrationRow = {
  id: string;
  discord_id: string;
  status: "registered" | "waitlisted" | "cancelled" | "attended";
  note: string | null;
  created_at: Date;
  username: string;
  global_name: string | null;
  avatar_hash: string | null;
};

export async function listEventRegistrations(eventId: string): Promise<RegistrationRow[]> {
  return query<RegistrationRow>(
    `select r.id, r.discord_id, r.status, r.note, r.created_at,
            coalesce(m.username, 'unknown') as username, m.global_name, m.avatar_hash
     from event_registrations r
     left join members m on m.discord_id = r.discord_id
     where r.event_id = $1
     order by case r.status when 'registered' then 0 when 'attended' then 1 when 'waitlisted' then 2 else 3 end,
              r.created_at`,
    [eventId],
  );
}

export type RegisterResult = { status: "registered" | "waitlisted" };

/** Registers the member, waiting when the event is full. */
export async function registerForEvent(
  event: EventRow,
  discordId: string,
  note: string | null,
): Promise<RegisterResult> {
  if (registrationState(event) === "closed" || registrationState(event) === "ended") {
    throw new Error("Registration is closed for this event.");
  }
  const existing = await queryOne<{ status: string }>(
    `select status from event_registrations where event_id = $1 and discord_id = $2`,
    [event.id, discordId],
  );
  if (existing && existing.status !== "cancelled") {
    throw new Error("You are already registered for this event.");
  }
  const counts = await queryOne<{ registered: string; waitlisted: string }>(
    `select
       count(*) filter (where status in ('registered', 'attended'))::text as registered,
       count(*) filter (where status = 'waitlisted')::text as waitlisted
     from event_registrations where event_id = $1`,
    [event.id],
  );
  const registered = Number(counts?.registered ?? 0);
  const waitlisted = Number(counts?.waitlisted ?? 0);
  const status: "registered" | "waitlisted" =
    event.capacity && registered >= event.capacity ? "waitlisted" : "registered";
  await query(
    `insert into event_registrations (event_id, discord_id, status, note)
     values ($1, $2, $3, $4)
     on conflict (event_id, discord_id)
     do update set status = excluded.status, note = excluded.note`,
    [event.id, discordId, status, note],
  );
  if (status === "waitlisted") {
    await notifySpecificMembers([discordId], {
      kind: "event",
      title: `Waitlisted for ${event.title}`,
      body: `The event is full. You are number ${waitlisted + 1} on the waitlist and will be moved up if a place opens.`,
      href: `/events/${event.slug}`,
      dedupeKey: `event-waitlist:${event.id}:${discordId}`,
    });
  }
  return { status };
}

/** Cancels a registration and promotes the first person on the waitlist. */
export async function cancelEventRegistration(
  event: EventRow,
  discordId: string,
  actor: { discordId: string; name: string },
): Promise<{ promoted: string | null }> {
  const current = await queryOne<{ status: string }>(
    `select status from event_registrations where event_id = $1 and discord_id = $2`,
    [event.id, discordId],
  );
  if (!current || current.status === "cancelled") {
    throw new Error("You are not registered for this event.");
  }
  return transaction(async (client) => {
    await client.query(
      `update event_registrations set status = 'cancelled' where event_id = $1 and discord_id = $2`,
      [event.id, discordId],
    );
    const next = await client.query<{ discord_id: string }>(
      `select discord_id from event_registrations
       where event_id = $1 and status = 'waitlisted'
       order by created_at limit 1 for update skip locked`,
      [event.id],
    );
    const promoted = next.rows[0]?.discord_id ?? null;
    if (promoted) {
      await client.query(
        `update event_registrations set status = 'registered' where event_id = $1 and discord_id = $2`,
        [event.id, promoted],
      );
    }
    return { promoted };
  }).then(async (result) => {
    await recordAudit({
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      action: "event.cancel-registration",
      targetType: "event",
      targetId: event.id,
      summary: `Cancelled a registration for “${event.title}”`,
      metadata: { promoted: result.promoted },
    });
    if (result.promoted) {
      await notifySpecificMembers([result.promoted], {
        kind: "event",
        title: `A place opened for ${event.title}`,
        body: "You were moved from the waitlist and are now registered.",
        href: `/events/${event.slug}`,
        dedupeKey: `event-promoted:${event.id}:${result.promoted}`,
      });
    }
    return result;
  });
}

export async function setRegistrationStatus(
  registrationId: string,
  status: "registered" | "waitlisted" | "cancelled" | "attended",
  actor: { discordId: string; name: string },
): Promise<void> {
  const row = await queryOne<{ event_id: string; discord_id: string }>(
    `update event_registrations set status = $2 where id = $3 returning event_id, discord_id`,
    [registrationId, status, registrationId],
  );
  if (!row) throw new Error("That registration no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "event.registration-status",
    targetType: "registration",
    targetId: registrationId,
    summary: `Set a registration to ${status}`,
  });
}

export async function myEventRegistration(
  eventId: string,
  discordId: string,
): Promise<{ status: string } | null> {
  return queryOne<{ status: string }>(
    `select status from event_registrations where event_id = $1 and discord_id = $2`,
    [eventId, discordId],
  );
}

/**
 * The same answer, found from the event slug and the session hash. A page can
 * then read the event and this person's registration in one round trip instead
 * of waiting for the viewer first. An invalid or expired session finds nothing.
 */
export async function myEventRegistrationForSession(
  slug: string,
  sessionHash: string,
): Promise<{ status: string } | null> {
  return queryOne<{ status: string }>(
    `select r.status from event_registrations r
     join events e on e.id = r.event_id
     join sessions s on s.discord_id = r.discord_id
     where e.slug = $1 and s.id = $2 and s.expires_at > now()`,
    [slug, sessionHash],
  );
}

export { notifyMembers };
