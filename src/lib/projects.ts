import "server-only";

import { cache } from "react";
import { isUuid, query, queryOne } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { notifySpecificMembers } from "@/lib/notifications";
import { slugify, uniqueSlug } from "@/lib/format";

export type ProjectStatus = "draft" | "submitted" | "approved" | "rejected" | "archived";
export type ProjectCategory = "game" | "tool" | "bot" | "mod" | "art" | "hardware" | "experiment" | "other";
export type DevStatus = "concept" | "in_development" | "beta" | "released" | "archived";

export type ProjectRow = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: ProjectCategory;
  dev_status: DevStatus;
  status: ProjectStatus;
  technologies: string[];
  repo_url: string | null;
  demo_url: string | null;
  image_url: string | null;
  creator_discord_id: string;
  featured: boolean;
  featured_at: Date | null;
  moderator_note: string | null;
  reviewed_by: string | null;
  submitted_at: Date | null;
  approved_at: Date | null;
  created_at: Date;
  updated_at: Date;
  creator_name?: string;
  creator_avatar?: string | null;
};

const COLUMNS = `p.id, p.slug, p.title, p.tagline, p.description, p.category, p.dev_status,
  p.status, p.technologies, p.repo_url, p.demo_url, p.image_url, p.creator_discord_id,
  p.featured, p.featured_at, p.moderator_note, p.reviewed_by, p.submitted_at, p.approved_at,
  p.created_at, p.updated_at`;

const CREATOR_NAME = `coalesce(nullif(m.global_name, ''), m.username, 'Atlas member') as creator_name,
  m.avatar_hash as creator_avatar`;

export const PROJECT_CATEGORIES: ProjectCategory[] = [
  "game",
  "tool",
  "bot",
  "mod",
  "art",
  "hardware",
  "experiment",
  "other",
];

export const DEV_STATUSES: DevStatus[] = [
  "concept",
  "in_development",
  "beta",
  "released",
  "archived",
];

export async function listProjects(options: {
  statuses?: ProjectStatus[];
  category?: ProjectCategory | null;
  featuredOnly?: boolean;
  creator?: string | null;
  limit?: number;
} = {}): Promise<ProjectRow[]> {
  const statuses = options.statuses ?? ["approved"];
  return query<ProjectRow>(
    `select ${COLUMNS}, ${CREATOR_NAME}
     from projects p left join members m on m.discord_id = p.creator_discord_id
     where p.status = any($1::text[])
       and ($2::text is null or p.category = $2)
       and ($3::boolean = false or p.featured = true)
       and ($4::text is null or p.creator_discord_id = $4)
     order by p.featured desc, p.updated_at desc limit $5`,
    [statuses, options.category ?? null, options.featuredOnly ?? false, options.creator ?? null, options.limit ?? 40],
  );
}

export async function countProjects(): Promise<number> {
  const row = await queryOne<{ count: string }>(
    `select count(*)::text as count from projects where status = 'approved'`,
  );
  return Number(row?.count ?? 0);
}

/** Read once per request, shared by the page and its `generateMetadata`. */
export const getProjectBySlug = cache(async (slug: string): Promise<ProjectRow | null> => {
  return queryOne<ProjectRow>(
    `select ${COLUMNS}, ${CREATOR_NAME}
     from projects p left join members m on m.discord_id = p.creator_discord_id
     where p.slug = $1`,
    [slug],
  );
});

export async function getProjectById(id: string): Promise<ProjectRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<ProjectRow>(
    `select ${COLUMNS}, ${CREATOR_NAME}
     from projects p left join members m on m.discord_id = p.creator_discord_id
     where p.id = $1`,
    [id],
  );
}

export type ContributorRow = {
  discord_id: string;
  role: string;
  username: string;
  global_name: string | null;
  avatar_hash: string | null;
};

/** The same list, found from the slug, so a page needs only one round trip. */
export async function listContributorsBySlug(slug: string): Promise<ContributorRow[]> {
  return query<ContributorRow>(
    `select c.discord_id, c.role, coalesce(m.username, 'unknown') as username,
            m.global_name, m.avatar_hash
     from project_contributors c
     join projects p on p.id = c.project_id
     left join members m on m.discord_id = c.discord_id
     where p.slug = $1 order by c.role, c.discord_id`,
    [slug],
  );
}

export async function listContributors(projectId: string): Promise<ContributorRow[]> {
  return query<ContributorRow>(
    `select c.discord_id, c.role, coalesce(m.username, 'unknown') as username,
            m.global_name, m.avatar_hash
     from project_contributors c left join members m on m.discord_id = c.discord_id
     where c.project_id = $1 order by c.role, c.discord_id`,
    [projectId],
  );
}

async function nextSlug(title: string): Promise<string> {
  const base = slugify(title, "project");
  const rows = await query<{ slug: string }>(`select slug from projects where slug like $1`, [
    `${base}%`,
  ]);
  return uniqueSlug(base, rows.map((row) => row.slug), "project");
}

export type ProjectInput = {
  title: string;
  tagline: string;
  description: string;
  category: ProjectCategory;
  dev_status: DevStatus;
  technologies: string[];
  repo_url: string | null;
  demo_url: string | null;
  image_url: string | null;
  contributors: string[];
  submit: boolean;
};

export async function createProject(
  input: ProjectInput,
  creatorDiscordId: string,
): Promise<ProjectRow> {
  const slug = await nextSlug(input.title);
  const row = await queryOne<ProjectRow>(
    `insert into projects as p (slug, title, tagline, description, category, dev_status, status,
       technologies, repo_url, demo_url, image_url, creator_discord_id, submitted_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8::text[], $9, $10, $11, $12,
       case when $7 = 'submitted' then now() else null end)
     returning ${COLUMNS}`,
    [
      slug,
      input.title,
      input.tagline,
      input.description,
      input.category,
      input.dev_status,
      input.submit ? "submitted" : "draft",
      input.technologies,
      input.repo_url,
      input.demo_url,
      input.image_url,
      creatorDiscordId,
    ],
  );
  if (!row) throw new Error("The project could not be saved.");
  await addContributors(row.id, input.contributors);
  return row;
}

export async function updateProject(
  id: string,
  input: ProjectInput,
  actor: { discordId: string; name: string; reviewer: boolean },
): Promise<ProjectRow> {
  const current = await getProjectById(id);
  if (!current) throw new Error("That project no longer exists.");
  if (!actor.reviewer && current.creator_discord_id !== actor.discordId) {
    throw new Error("Only the creator can edit this project.");
  }
  if (
    !actor.reviewer &&
    !["draft", "submitted", "rejected"].includes(current.status)
  ) {
    throw new Error("Approved projects must be edited by a reviewer.");
  }
  const nextStatus = input.submit ? "submitted" : current.status === "draft" ? "draft" : current.status;
  const row = await queryOne<ProjectRow>(
    `update projects as p set title = $2, tagline = $3, description = $4, category = $5,
       dev_status = $6, technologies = $7::text[], repo_url = $8, demo_url = $9, image_url = $10,
       status = $11, submitted_at = case when $12 then coalesce(submitted_at, now()) else submitted_at end
     where p.id = $1 returning ${COLUMNS}`,
    [
      id,
      input.title,
      input.tagline,
      input.description,
      input.category,
      input.dev_status,
      input.technologies,
      input.repo_url,
      input.demo_url,
      input.image_url,
      nextStatus,
      input.submit,
    ],
  );
  if (!row) throw new Error("The project could not be updated.");
  await query(`delete from project_contributors where project_id = $1`, [id]);
  await addContributors(id, input.contributors);
  return row;
}

async function addContributors(projectId: string, discordIds: string[]): Promise<void> {
  const ids = Array.from(new Set(discordIds.filter(Boolean)));
  if (ids.length === 0) return;
  await query(
    `insert into project_contributors (project_id, discord_id, role)
     select $1, m.discord_id, 'contributor' from members m where m.discord_id = any($2::text[])
     on conflict do nothing`,
    [projectId, ids],
  );
}

export async function reviewProject(
  id: string,
  decision: "approved" | "rejected" | "archived",
  note: string | null,
  actor: { discordId: string; name: string },
): Promise<ProjectRow> {
  const row = await queryOne<ProjectRow>(
    `update projects as p set status = $2, moderator_note = $3, reviewed_by = $4,
       approved_at = case when $2 = 'approved' then now() else approved_at end,
       featured = case when $2 = 'approved' then featured else false end
     where p.id = $1 returning ${COLUMNS}`,
    [id, decision, note, actor.discordId],
  );
  if (!row) throw new Error("That project no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: `project.${decision}`,
    targetType: "project",
    targetId: id,
    summary: `${decision === "approved" ? "Approved" : decision === "rejected" ? "Rejected" : "Archived"} “${row.title}”`,
    metadata: { note },
  });
  await notifySpecificMembers([row.creator_discord_id], {
    kind: "project",
    title:
      decision === "approved"
        ? `Your project “${row.title}” is live`
        : `Your project “${row.title}” needs attention`,
    body: note ?? (decision === "approved" ? "It now appears in Atlas Workshop." : undefined),
    href: `/workshop/${row.slug}`,
    dedupeKey: `project-review:${row.id}:${decision}:${Date.now()}`,
  });
  return row;
}

export async function setProjectFeatured(
  id: string,
  featured: boolean,
  actor: { discordId: string; name: string },
): Promise<void> {
  const row = await queryOne<ProjectRow>(
    `update projects as p set featured = $2, featured_at = case when $2 then now() else null end
     where p.id = $1 and p.status = 'approved' returning ${COLUMNS}`,
    [id, featured],
  );
  if (!row) throw new Error("Only approved projects can be featured.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "project.feature",
    targetType: "project",
    targetId: id,
    summary: `${featured ? "Featured" : "Unfeatured"} “${row.title}”`,
  });
}

export async function projectsForMember(discordId: string): Promise<ProjectRow[]> {
  return listProjects({ statuses: ["approved"], creator: discordId, limit: 12 });
}

export async function memberProjectsForReview(discordId: string): Promise<ProjectRow[]> {
  return query<ProjectRow>(
    `select ${COLUMNS}, ${CREATOR_NAME}
     from projects p left join members m on m.discord_id = p.creator_discord_id
     where p.creator_discord_id = $1 and p.status in ('draft', 'submitted', 'rejected')
     order by p.updated_at desc`,
    [discordId],
  );
}
