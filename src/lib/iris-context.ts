import "server-only";

import { query } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { titleCase, truncate } from "@/lib/format";

/**
 * The grounded picture of Atlas that both Iris and the offline fallback answer
 * from. It is built from published rows only; nothing here is invented.
 */

export type AtlasSnapshot = {
  generatedAt: string;
  announcements: Array<{
    title: string;
    slug: string;
    summary: string | null;
    category: string;
    publishedAt: string | null;
    author: string;
  }>;
  events: Array<{
    title: string;
    slug: string;
    summary: string | null;
    startsAt: string;
    location: string;
    status: string;
    registrationClosesAt: string | null;
  }>;
  tournaments: Array<{
    title: string;
    slug: string;
    game: string;
    format: string;
    participation: string;
    status: string;
    startsAt: string | null;
    entryCount: number;
  }>;
  projects: Array<{
    title: string;
    slug: string;
    tagline: string;
    category: string;
    creator: string;
    technologies: string[];
  }>;
  resources: Array<{
    title: string;
    slug: string;
    summary: string;
    category: string;
    url: string | null;
  }>;
  counts: { members: number; projects: number; events: number; tournaments: number };
};

export async function buildAtlasSnapshot(): Promise<AtlasSnapshot> {
  const [announcements, events, tournaments, projects, resources, counts] = await Promise.all([
    query<{
      title: string;
      slug: string;
      summary: string | null;
      category: string;
      published_at: Date | null;
      author_name: string;
    }>(
      `select title, slug, summary, category, published_at, author_name
       from announcements where status = 'published'
       order by pinned desc, published_at desc nulls last limit 8`,
    ),
    query<{
      title: string;
      slug: string;
      summary: string | null;
      starts_at: Date;
      location: string;
      status: string;
      registration_closes_at: Date | null;
    }>(
      `select title, slug, summary, starts_at, location, status, registration_closes_at
       from events
       where status not in ('draft', 'cancelled') and starts_at >= now() - interval '1 day'
       order by starts_at limit 8`,
    ),
    query<{
      title: string;
      slug: string;
      game: string;
      format: string;
      participation: string;
      status: string;
      starts_at: Date | null;
      entry_count: string;
    }>(
      `select t.title, t.slug, t.game, t.format, t.participation, t.status, t.starts_at,
              (select count(*) from tournament_entries e
                where e.tournament_id = t.id
                  and e.status in ('registered', 'checked_in'))::text as entry_count
       from tournaments t
       where t.status in ('registration', 'seeded', 'live')
       order by t.starts_at nulls last limit 8`,
    ),
    query<{
      title: string;
      slug: string;
      tagline: string;
      category: string;
      global_name: string | null;
      username: string;
      technologies: string[];
    }>(
      `select p.title, p.slug, p.tagline, p.category, m.global_name, m.username, p.technologies
       from projects p
       left join members m on m.discord_id = p.creator_discord_id
       where p.status = 'approved'
       order by p.featured desc, p.updated_at desc limit 8`,
    ),
    query<{
      title: string;
      slug: string;
      summary: string;
      category: string;
      url: string | null;
    }>(
      `select title, slug, summary, category, url from resources
       where status = 'published' order by pinned desc, created_at desc limit 8`,
    ),
    query<{ members: string; projects: string; events: string; tournaments: string }>(
      `select
         (select count(*) from members where membership_state = 'member')::text as members,
         (select count(*) from projects where status = 'approved')::text as projects,
         (select count(*) from events where status in ('published', 'registration_open', 'registration_closed')
            and starts_at >= now())::text as events,
         (select count(*) from tournaments where status in ('registration', 'seeded', 'live'))::text as tournaments`,
    ),
  ]);

  const row = counts[0];
  return {
    generatedAt: new Date().toISOString(),
    announcements: announcements.map((item) => ({
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      category: item.category,
      publishedAt: item.published_at?.toISOString() ?? null,
      author: item.author_name,
    })),
    events: events.map((item) => ({
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      startsAt: item.starts_at.toISOString(),
      location: item.location,
      status: item.status,
      registrationClosesAt: item.registration_closes_at?.toISOString() ?? null,
    })),
    tournaments: tournaments.map((item) => ({
      title: item.title,
      slug: item.slug,
      game: item.game,
      format: item.format,
      participation: item.participation,
      status: item.status,
      startsAt: item.starts_at?.toISOString() ?? null,
      entryCount: Number(item.entry_count),
    })),
    projects: projects.map((item) => ({
      title: item.title,
      slug: item.slug,
      tagline: item.tagline,
      category: item.category,
      creator: item.global_name || item.username || "Atlas member",
      technologies: item.technologies ?? [],
    })),
    resources: resources.map((item) => ({
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      category: item.category,
      url: item.url,
    })),
    counts: {
      members: Number(row?.members ?? 0),
      projects: Number(row?.projects ?? 0),
      events: Number(row?.events ?? 0),
      tournaments: Number(row?.tournaments ?? 0),
    },
  };
}

/** A compact, factual briefing for the AI prompt. */
export function snapshotAsPrompt(snapshot: AtlasSnapshot): string {
  const lines: string[] = [];
  lines.push(`Atlas One snapshot (${snapshot.generatedAt})`);
  lines.push(
    `Community: ${snapshot.counts.members} members, ${snapshot.counts.projects} approved projects, ` +
      `${snapshot.counts.events} upcoming events, ${snapshot.counts.tournaments} active tournaments.`,
  );
  if (snapshot.announcements.length) {
    lines.push("Recent Atlas Dispatch:");
    for (const item of snapshot.announcements) {
      lines.push(
        `- ${item.title} [${item.category}]${item.summary ? ` — ${truncate(item.summary, 160)}` : ""} (/dispatch/${item.slug})`,
      );
    }
  }
  if (snapshot.events.length) {
    lines.push("Upcoming events:");
    for (const item of snapshot.events) {
      lines.push(
        `- ${item.title} — ${item.startsAt.slice(0, 16).replace("T", " ")} UTC at ${item.location} [${item.status}] (/events/${item.slug})`,
      );
    }
  }
  if (snapshot.tournaments.length) {
    lines.push("Tournaments:");
    for (const item of snapshot.tournaments) {
      lines.push(
        `- ${item.title} — ${item.game}, ${titleCase(item.format.replace(/_/g, " "))}, ${item.entryCount} entrants [${item.status}] (/tournaments/${item.slug})`,
      );
    }
  }
  if (snapshot.projects.length) {
    lines.push("Workshop projects:");
    for (const item of snapshot.projects) {
      lines.push(
        `- ${item.title} by ${item.creator} — ${item.tagline}${item.technologies.length ? ` (${item.technologies.join(", ")})` : ""} (/workshop/${item.slug})`,
      );
    }
  }
  if (snapshot.resources.length) {
    lines.push("Resources:");
    for (const item of snapshot.resources) {
      lines.push(`- ${item.title}: ${truncate(item.summary, 140)} (/resources#${item.slug})`);
    }
  }
  if (
    snapshot.announcements.length === 0 &&
    snapshot.events.length === 0 &&
    snapshot.tournaments.length === 0 &&
    snapshot.projects.length === 0
  ) {
    lines.push("Atlas One currently has no published announcements, events, tournaments or projects.");
  }
  return lines.join("\n");
}

export type AtlasSource = { label: string; href: string };

export function snapshotSources(question: string, snapshot: AtlasSnapshot): AtlasSource[] {
  const terms = keywords(question);
  const scored: Array<{ score: number; source: AtlasSource }> = [];
  const add = (label: string, href: string, haystack: string, bonus = 0) => {
    let score = bonus;
    const text = haystack.toLowerCase();
    for (const term of terms) if (text.includes(term)) score += 1;
    scored.push({ score, source: { label, href } });
  };
  for (const item of snapshot.announcements) {
    add(item.title, `/dispatch/${item.slug}`, `${item.title} ${item.summary ?? ""} ${item.category}`, 1);
  }
  for (const item of snapshot.events) {
    add(item.title, `/events/${item.slug}`, `${item.title} ${item.summary ?? ""} ${item.location}`, 1);
  }
  for (const item of snapshot.tournaments) {
    add(item.title, `/tournaments/${item.slug}`, `${item.title} ${item.game} ${item.format}`, 1);
  }
  for (const item of snapshot.projects) {
    add(
      item.title,
      `/workshop/${item.slug}`,
      `${item.title} ${item.tagline} ${item.category} ${item.technologies.join(" ")}`,
    );
  }
  for (const item of snapshot.resources) {
    add(item.title, `/resources#${item.slug}`, `${item.title} ${item.summary} ${item.category}`);
  }
  return scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.source);
}

function keywords(question: string): string[] {
  const stop = new Set([
    "the", "and", "for", "what", "when", "where", "who", "how", "is", "are", "can", "you",
    "tell", "me", "about", "with", "this", "that", "there", "any", "next", "atlas", "atlas's",
    "please", "does", "did", "will", "have", "has", "our", "your", "from", "into", "about",
  ]);
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word))
    .slice(0, 12);
}

/**
 * The answer used when Iris is offline. It is retrieval over real Atlas rows,
 * not generated prose, and it says so plainly.
 */
export function offlineAnswer(
  question: string,
  snapshot: AtlasSnapshot,
): { answer: string; sources: AtlasSource[] } {
  const sources = snapshotSources(question, snapshot);
  const lines: string[] = [];
  const terms = keywords(question);
  const matches = <T>(items: T[], text: (item: T) => string): T[] =>
    items.filter((item) => {
      const haystack = text(item).toLowerCase();
      return terms.some((term) => haystack.includes(term));
    });

  const announcements = matches(snapshot.announcements, (item) => `${item.title} ${item.summary ?? ""}`);
  if (announcements.length) {
    lines.push("From Atlas Dispatch:");
    for (const item of announcements.slice(0, 3)) {
      lines.push(`• ${item.title} — ${item.summary ?? titleCase(item.category)}`);
    }
  }
  const events = matches(snapshot.events, (item) => `${item.title} ${item.summary ?? ""} ${item.location}`);
  if (events.length) {
    lines.push("Upcoming events:");
    for (const item of events.slice(0, 3)) {
      lines.push(
        `• ${item.title} — ${item.startsAt.slice(0, 16).replace("T", " ")} UTC, ${item.location}`,
      );
    }
  }
  const tournaments = matches(
    snapshot.tournaments,
    (item) => `${item.title} ${item.game} ${item.format}`,
  );
  if (tournaments.length) {
    lines.push("Tournaments:");
    for (const item of tournaments.slice(0, 3)) {
      lines.push(
        `• ${item.title} — ${item.game}, ${item.entryCount} entrant${item.entryCount === 1 ? "" : "s"}, ${item.status}`,
      );
    }
  }
  const projects = matches(
    snapshot.projects,
    (item) => `${item.title} ${item.tagline} ${item.technologies.join(" ")}`,
  );
  if (projects.length) {
    lines.push("From the Workshop:");
    for (const item of projects.slice(0, 3)) {
      lines.push(`• ${item.title} by ${item.creator} — ${item.tagline}`);
    }
  }

  if (lines.length === 0) {
    if (snapshot.events.length === 0 && snapshot.tournaments.length === 0 && snapshot.announcements.length === 0) {
      return {
        answer:
          "Iris is offline, and Atlas has no published announcements, events or tournaments right now. " +
          "When the team publishes something, it will appear in Atlas Dispatch first.",
        sources: [],
      };
    }
    lines.push(
      "Iris is offline, so I answered straight from Atlas. I could not match your question to a specific item, but this is what is current:",
    );
    if (snapshot.events.length) {
      lines.push("Upcoming events:");
      for (const item of snapshot.events.slice(0, 3)) {
        lines.push(
          `• ${item.title} — ${item.startsAt.slice(0, 16).replace("T", " ")} UTC, ${item.location}`,
        );
      }
    }
    if (snapshot.tournaments.length) {
      lines.push("Open tournaments:");
      for (const item of snapshot.tournaments.slice(0, 3)) {
        lines.push(`• ${item.title} — ${item.game}, ${item.entryCount} entrants`);
      }
    }
    if (snapshot.announcements.length) {
      lines.push(`Latest dispatch: ${snapshot.announcements[0]!.title}`);
    }
  }

  return {
    answer: `${lines.join("\n")}\n\nIris is offline, so this came directly from published Atlas content.`,
    sources,
  };
}

export function snapshotIsEmpty(snapshot: AtlasSnapshot): boolean {
  return (
    snapshot.announcements.length === 0 &&
    snapshot.events.length === 0 &&
    snapshot.tournaments.length === 0 &&
    snapshot.projects.length === 0
  );
}

export async function irisPanelContext(): Promise<{
  snapshot: AtlasSnapshot;
  prompt: string;
  communityUrl: string;
}> {
  const [snapshot, settings] = await Promise.all([buildAtlasSnapshot(), getSettings()]);
  return {
    snapshot,
    prompt: snapshotAsPrompt(snapshot),
    communityUrl: settings.community_discord_url,
  };
}

export function publicOrigin(): string {
  return getEnv().publicUrl;
}
