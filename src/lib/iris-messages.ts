import "server-only";

import { getEnv } from "@/lib/env";
import type { DeliveryPayload } from "@/lib/iris";

/** Builds the Discord messages Atlas One sends through Iris. */

export function atlasLink(path: string): string {
  return `${getEnv().publicUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

export function announcementPayload(announcement: {
  title: string;
  summary: string | null;
  category: string;
  slug: string;
  author_name: string;
}): DeliveryPayload {
  return {
    title: announcement.title,
    summary: announcement.summary,
    url: atlasLink(`/dispatch/${announcement.slug}`),
    fields: [
      { label: "Category", value: announcement.category },
      { label: "Published by", value: announcement.author_name },
    ],
    footer: "Atlas Dispatch",
  };
}

export function eventPayload(event: {
  title: string;
  summary: string | null;
  slug: string;
  starts_at: Date | string;
  location: string;
  timezone: string;
  status: string;
}): DeliveryPayload {
  const start = new Date(event.starts_at);
  return {
    title: event.title,
    summary: event.summary,
    url: atlasLink(`/events/${event.slug}`),
    fields: [
      {
        label: "Starts",
        value: `${start.toISOString().slice(0, 16).replace("T", " ")} UTC`,
      },
      { label: "Where", value: event.location },
    ],
    footer: "Project Atlas event",
  };
}

export function tournamentPayload(tournament: {
  title: string;
  game: string;
  format: string;
  participation: string;
  slug: string;
  starts_at: Date | null;
}): DeliveryPayload {
  return {
    title: tournament.title,
    summary: `${tournament.game} · ${formatLabel(tournament.format)} · ${
      tournament.participation === "team" ? "Teams" : "Solo"
    }`,
    url: atlasLink(`/tournaments/${tournament.slug}`),
    fields: tournament.starts_at
      ? [{ label: "Starts", value: new Date(tournament.starts_at).toISOString().slice(0, 16).replace("T", " ") + " UTC" }]
      : undefined,
    footer: "Atlas tournament",
  };
}

export function bracketPayload(tournament: {
  title: string;
  slug: string;
  entryCount: number;
}): DeliveryPayload {
  return {
    title: `${tournament.title} — bracket published`,
    summary: `${tournament.entryCount} participants are seeded. Matches are open on Atlas One.`,
    url: atlasLink(`/tournaments/${tournament.slug}`),
    footer: "Atlas tournament",
  };
}

export function matchResultPayload(input: {
  tournamentTitle: string;
  tournamentSlug: string;
  label: string;
  winnerName: string;
  loserName: string;
  scoreA: number;
  scoreB: number;
  championName?: string | null;
}): DeliveryPayload {
  const fields = [
    { label: "Result", value: `${input.winnerName} def. ${input.loserName} (${input.scoreA}–${input.scoreB})` },
  ];
  if (input.championName) fields.push({ label: "Champion", value: input.championName });
  return {
    title: `${input.tournamentTitle} — ${input.label}`,
    summary: input.championName
      ? `${input.championName} wins the tournament.`
      : `${input.winnerName} advances.`,
    url: atlasLink(`/tournaments/${input.tournamentSlug}`),
    fields,
    footer: "Atlas tournament result",
  };
}

export function hackathonPayload(hackathon: {
  title: string;
  slug: string;
  summary: string | null;
  submission_deadline: Date | null;
}): DeliveryPayload {
  return {
    title: hackathon.title,
    summary: hackathon.summary,
    url: atlasLink(`/hackathons/${hackathon.slug}`),
    fields: hackathon.submission_deadline
      ? [
          {
            label: "Submissions close",
            value: new Date(hackathon.submission_deadline).toISOString().slice(0, 16).replace("T", " ") + " UTC",
          },
        ]
      : undefined,
    footer: "Atlas hackathon",
  };
}

export function resultsPayload(input: {
  title: string;
  slug: string;
  winners: string[];
  href: string;
}): DeliveryPayload {
  return {
    title: `${input.title} — results`,
    summary: input.winners.length
      ? `Winners: ${input.winners.join(", ")}`
      : "Results have been published.",
    url: atlasLink(input.href),
    footer: "Atlas results",
  };
}

function formatLabel(format: string): string {
  if (format === "single_elimination") return "Single elimination";
  if (format === "double_elimination") return "Double elimination";
  if (format === "round_robin") return "Round robin";
  return format;
}
