"use server";

import { revalidatePath } from "next/cache";
import { text, optionalText, requireActionMember, run, ActionError, requireActionPermission } from "@/lib/actions/shared";
import {
  cancelEventRegistration,
  getEventBySlug,
  registerForEvent,
  setRegistrationStatus,
} from "@/lib/events";
import {
  getTournamentBySlug,
  registerSolo,
  registerTeam,
  withdrawEntry,
} from "@/lib/tournaments/service";
import { splitList } from "@/lib/format";

export async function registerForEventAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  const path = `/events/${slug}`;
  return run(path, async () => {
    const viewer = await requireActionMember();
    const event = await getEventBySlug(slug);
    if (!event) throw new ActionError("That event no longer exists.");
    const result = await registerForEvent(
      event,
      viewer.member.discord_id,
      optionalText(form, "note", 300),
    );
    revalidatePath(path);
    return result.status === "waitlisted"
      ? "The event is full — you are on the waitlist."
      : "You are registered. It is on your account page.";
  });
}

export async function cancelEventRegistrationAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  const path = `/events/${slug}`;
  return run(path, async () => {
    const viewer = await requireActionMember();
    const event = await getEventBySlug(slug);
    if (!event) throw new ActionError("That event no longer exists.");
    const result = await cancelEventRegistration(event, viewer.member.discord_id, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(path);
    return result.promoted
      ? "Registration cancelled. The next person on the waitlist was moved up."
      : "Registration cancelled.";
  });
}

export async function registerForTournamentAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  const path = `/tournaments/${slug}`;
  return run(path, async () => {
    const viewer = await requireActionMember();
    const tournament = await getTournamentBySlug(slug);
    if (!tournament) throw new ActionError("That tournament no longer exists.");
    if (tournament.participation === "team") {
      const teamName = text(form, "team_name", 60);
      if (teamName.length < 2) throw new ActionError("Give your team a name.");
      const roster = splitList(form.get("roster")).filter(
        (id) => /^\d{15,25}$/.test(id) && id !== viewer.member.discord_id,
      );
      await registerTeam(tournament, viewer.member.discord_id, teamName, roster);
      revalidatePath(path);
      return `Team “${teamName}” is registered.`;
    }
    await registerSolo(tournament, viewer.member.discord_id);
    revalidatePath(path);
    return "You are registered for the tournament.";
  });
}

export async function withdrawTournamentEntryAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  const entryId = text(form, "entry_id", 64);
  const path = `/tournaments/${slug}`;
  return run(path, async () => {
    const viewer = await requireActionMember();
    const tournament = await getTournamentBySlug(slug);
    if (!tournament) throw new ActionError("That tournament no longer exists.");
    if (tournament.bracket_generated_at) {
      throw new ActionError("The bracket is already seeded. Ask an event manager to withdraw you.");
    }
    await withdrawEntry(entryId, viewer.member.discord_id, false);
    revalidatePath(path);
    return "Withdrawn from the tournament.";
  });
}

export async function setEventRegistrationStatusAction(form: FormData): Promise<never> {
  const eventId = text(form, "event_id", 64);
  const registrationId = text(form, "registration_id", 64);
  const status = text(form, "status", 20) as "registered" | "waitlisted" | "cancelled" | "attended";
  return run(`/admin/events/${eventId}`, async () => {
    const viewer = await requireActionPermission("events.manage");
    if (!["registered", "waitlisted", "cancelled", "attended"].includes(status)) {
      throw new ActionError("That status is not supported.");
    }
    await setRegistrationStatus(registrationId, status, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/events/${eventId}`);
    return `Registration set to ${status}.`;
  });
}

export async function withdrawTournamentEntryAdminAction(form: FormData): Promise<never> {
  const tournamentId = text(form, "tournament_id", 64);
  const entryId = text(form, "entry_id", 64);
  return run(`/admin/tournaments/${tournamentId}`, async () => {
    const viewer = await requireActionPermission("tournaments.manage");
    await withdrawEntry(entryId, viewer.member.discord_id, true);
    revalidatePath(`/admin/tournaments/${tournamentId}`);
    return "Entry withdrawn.";
  });
}
