"use server";

import { revalidatePath } from "next/cache";
import {
  ActionError,
  bool,
  number,
  optionalText,
  requireActionPermission,
  run,
  text,
  utcDate,
} from "@/lib/actions/shared";
import {
  createEvent,
  getEventById,
  setEventStatus,
  updateEvent,
  type EventKind,
  type EventStatus,
} from "@/lib/events";
import {
  createTournament,
  generateBracket,
  getTournamentById,
  recordMatchResult,
  scheduleMatch,
  setTournamentStatus,
  updateTournament,
  type TournamentInput,
} from "@/lib/tournaments/service";
import type { TournamentFormat } from "@/lib/tournaments/bracket";

const EVENT_KINDS: EventKind[] = ["community", "game_night", "workshop", "meetup", "competition"];
const EVENT_STATUSES: EventStatus[] = [
  "draft",
  "published",
  "registration_open",
  "registration_closed",
  "live",
  "completed",
  "cancelled",
];

function eventFields(form: FormData) {
  const kind = text(form, "kind", 20) as EventKind;
  if (!EVENT_KINDS.includes(kind)) throw new ActionError("Choose an event type.");
  const status = text(form, "status", 30) as EventStatus;
  if (!EVENT_STATUSES.includes(status)) throw new ActionError("Choose a status.");
  const startsAt = utcDate(form, "starts_at", true)!;
  const endsAt = utcDate(form, "ends_at");
  if (endsAt && endsAt < startsAt) throw new ActionError("The end time is before the start.");
  const title = text(form, "title", 140);
  if (title.length < 3) throw new ActionError("Give the event a title.");
  return {
    title,
    summary: optionalText(form, "summary", 300),
    description: optionalText(form, "description", 20000),
    kind,
    startsAt,
    endsAt,
    timezone: text(form, "timezone", 64) || "UTC",
    location: text(form, "location", 120) || "Discord",
    capacity: number(form, "capacity"),
    registrationOpensAt: utcDate(form, "registration_opens_at"),
    registrationClosesAt: utcDate(form, "registration_closes_at"),
    status,
  };
}

export async function createEventAction(form: FormData): Promise<never> {
  return run("/admin/events", async () => {
    const viewer = await requireActionPermission("events.manage");
    const fields = eventFields(form);
    if (fields.registrationClosesAt && fields.registrationClosesAt > fields.startsAt) {
      throw new ActionError("Registration cannot close after the event starts.");
    }
    const row = await createEvent(fields, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/events");
    revalidatePath("/admin/events");
    revalidatePath(`/events/${row.slug}`);
    revalidatePath("/");
    return "Event created.";
  });
}

export async function updateEventAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/events/${id}`, async () => {
    const viewer = await requireActionPermission("events.manage");
    const existing = await getEventById(id);
    if (!existing) throw new ActionError("That event no longer exists.");
    const fields = eventFields(form);
    await updateEvent(id, fields, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/events");
    revalidatePath(`/events/${existing.slug}`);
    revalidatePath(`/admin/events/${id}`);
    revalidatePath("/");
    return "Event saved.";
  });
}

export async function setEventStatusAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/events/${id}`, async () => {
    const viewer = await requireActionPermission("events.manage");
    const status = text(form, "status", 30) as EventStatus;
    if (!EVENT_STATUSES.includes(status)) throw new ActionError("That status is not supported.");
    await setEventStatus(id, status, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/events/${id}`);
    revalidatePath("/events");
    revalidatePath("/");
    return `Event set to ${status.replace(/_/g, " ")}.`;
  });
}

function tournamentFields(form: FormData): TournamentInput {
  const format = text(form, "format", 30) as TournamentFormat;
  if (!["single_elimination", "double_elimination", "round_robin"].includes(format)) {
    throw new ActionError("Choose a tournament format.");
  }
  const participation = text(form, "participation", 10) === "team" ? "team" : "solo";
  const title = text(form, "title", 140);
  const game = text(form, "game", 80);
  if (title.length < 3) throw new ActionError("Give the tournament a title.");
  if (game.length < 1) throw new ActionError("Name the game being played.");
  const status = (text(form, "status", 20) || "draft") as TournamentInput["status"];
  if (!["draft", "registration", "seeded", "live", "completed", "cancelled"].includes(status)) {
    throw new ActionError("Choose a status.");
  }
  return {
    title,
    game,
    format,
    participation,
    teamSize: Math.min(10, Math.max(2, number(form, "team_size") ?? 2)),
    maxParticipants: number(form, "max_participants"),
    bestOf: Math.min(9, Math.max(1, number(form, "best_of") ?? 1)),
    grandFinalReset: bool(form, "grand_final_reset"),
    summary: optionalText(form, "summary", 300),
    rules: optionalText(form, "rules", 20000),
    prize: optionalText(form, "prize", 300),
    registrationOpensAt: utcDate(form, "registration_opens_at"),
    registrationClosesAt: utcDate(form, "registration_closes_at"),
    startsAt: utcDate(form, "starts_at"),
    status,
  };
}

export async function createTournamentAction(form: FormData): Promise<never> {
  return run("/admin/tournaments", async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    const fields = tournamentFields(form);
    const row = await createTournament(fields, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/tournaments");
    revalidatePath("/admin/tournaments");
    revalidatePath("/");
    return `Created “${row.title}”.`;
  });
}

export async function updateTournamentAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/tournaments/${id}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    const existing = await getTournamentById(id);
    if (!existing) throw new ActionError("That tournament no longer exists.");
    if (existing.bracket_generated_at) {
      throw new ActionError("The bracket is already generated; edit through the bracket section.");
    }
    const fields = tournamentFields(form);
    await updateTournament(id, fields, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/tournaments/${id}`);
    revalidatePath("/tournaments");
    return "Tournament saved.";
  });
}

export async function generateBracketAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/tournaments/${id}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    const result = await generateBracket(id, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/tournaments/${id}`);
    revalidatePath("/tournaments");
    return `Bracket generated: ${result.entryCount} entries, ${result.matchCount} matches.`;
  });
}

export async function recordMatchResultAction(form: FormData): Promise<never> {
  const tournamentId = text(form, "tournament_id", 64);
  return run(`/admin/tournaments/${tournamentId}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    const scoreA = number(form, "score_a");
    const scoreB = number(form, "score_b");
    if (scoreA === null || scoreB === null) throw new ActionError("Enter both scores.");
    const outcome = await recordMatchResult(text(form, "match_id", 64), scoreA, scoreB, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/tournaments/${tournamentId}`);
    revalidatePath(`/tournaments/${outcome.tournament.slug}`);
    return outcome.championName
      ? `${outcome.winnerName} wins the tournament.`
      : `${outcome.winnerName} advanced.`;
  });
}

export async function scheduleMatchAction(form: FormData): Promise<never> {
  const tournamentId = text(form, "tournament_id", 64);
  return run(`/admin/tournaments/${tournamentId}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    await scheduleMatch(text(form, "match_id", 64), utcDate(form, "scheduled_at"), {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/tournaments/${tournamentId}`);
    return "Match schedule saved.";
  });
}

export async function setTournamentStatusAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/tournaments/${id}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    const status = text(form, "status", 20) as
      | "draft"
      | "registration"
      | "seeded"
      | "live"
      | "completed"
      | "cancelled";
    if (!["draft", "registration", "seeded", "live", "completed", "cancelled"].includes(status)) {
      throw new ActionError("That status is not supported.");
    }
    await setTournamentStatus(id, status, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/tournaments/${id}`);
    revalidatePath("/tournaments");
    return `Tournament set to ${status}.`;
  });
}
