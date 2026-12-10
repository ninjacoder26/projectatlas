import "server-only";

import { cache } from "react";
import { isUuid, query, queryOne, transaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { notifySpecificMembers, notifyMembers } from "@/lib/notifications";
import { enqueueIrisDelivery } from "@/lib/iris";
import { hackathonPayload, resultsPayload } from "@/lib/iris-messages";
import { scheduleDeliveryFlush } from "@/lib/iris-queue";
import { slugify, uniqueSlug } from "@/lib/format";

export type HackathonStatus =
  | "draft"
  | "registration"
  | "active"
  | "judging"
  | "completed"
  | "cancelled";

export type JudgingCriterion = { key: string; label: string; max: number };

export type HackathonRow = {
  id: string;
  slug: string;
  title: string;
  theme: string | null;
  summary: string | null;
  description: string | null;
  status: HackathonStatus;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  submission_deadline: Date | null;
  judging_starts_at: Date | null;
  results_at: Date | null;
  rules: string | null;
  prizes: string | null;
  judging_criteria: JudgingCriterion[];
  max_team_size: number;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  submission_count?: number;
};

const COLUMNS = `id, slug, title, theme, summary, description, status, registration_opens_at,
  registration_closes_at, submission_deadline, judging_starts_at, results_at, rules, prizes,
  judging_criteria, max_team_size, created_by, created_at, updated_at`;

export async function listHackathons(options: { includeDrafts?: boolean; limit?: number } = {}) {
  return query<HackathonRow>(
    `select ${COLUMNS},
       (select count(*) from hackathon_submissions s
         where s.hackathon_id = hackathons.id and s.status <> 'draft')::int as submission_count
     from hackathons
     where ($1::boolean or status not in ('draft', 'cancelled'))
     order by case status when 'active' then 0 when 'registration' then 1 when 'judging' then 2 else 3 end,
              coalesce(submission_deadline, created_at) asc
     limit $2`,
    [options.includeDrafts ?? false, options.limit ?? 30],
  );
}

/** Read once per request, shared by the page and its `generateMetadata`. */
export const getHackathonBySlug = cache(async (slug: string): Promise<HackathonRow | null> => {
  return queryOne<HackathonRow>(`select ${COLUMNS} from hackathons where slug = $1`, [slug]);
});

export async function getHackathonById(id: string): Promise<HackathonRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<HackathonRow>(`select ${COLUMNS} from hackathons where id = $1`, [id]);
}

async function nextSlug(title: string): Promise<string> {
  const base = slugify(title, "hackathon");
  const rows = await query<{ slug: string }>(`select slug from hackathons where slug like $1`, [
    `${base}%`,
  ]);
  return uniqueSlug(base, rows.map((row) => row.slug), "hackathon");
}

export type HackathonInput = {
  title: string;
  theme: string | null;
  summary: string | null;
  description: string | null;
  status: HackathonStatus;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  submissionDeadline: Date | null;
  judgingStartsAt: Date | null;
  resultsAt: Date | null;
  rules: string | null;
  prizes: string | null;
  judgingCriteria: JudgingCriterion[];
  maxTeamSize: number;
};

export async function createHackathon(
  input: HackathonInput,
  actor: { discordId: string; name: string },
): Promise<HackathonRow> {
  const slug = await nextSlug(input.title);
  const row = await queryOne<HackathonRow>(
    `insert into hackathons (slug, title, theme, summary, description, status,
       registration_opens_at, registration_closes_at, submission_deadline, judging_starts_at,
       results_at, rules, prizes, judging_criteria, max_team_size, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16)
     returning ${COLUMNS}`,
    [
      slug,
      input.title,
      input.theme,
      input.summary,
      input.description,
      input.status,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.submissionDeadline,
      input.judgingStartsAt,
      input.resultsAt,
      input.rules,
      input.prizes,
      JSON.stringify(input.judgingCriteria),
      input.maxTeamSize,
      actor.discordId,
    ],
  );
  if (!row) throw new Error("The hackathon could not be created.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "hackathon.create",
    targetType: "hackathon",
    targetId: row.id,
    summary: `Created “${row.title}” (${row.status})`,
  });
  if (row.status !== "draft") await publishHackathon(row, actor);
  return row;
}

export async function updateHackathon(
  id: string,
  input: HackathonInput,
  actor: { discordId: string; name: string },
): Promise<HackathonRow> {
  const previous = await getHackathonById(id);
  if (!previous) throw new Error("That hackathon no longer exists.");
  const row = await queryOne<HackathonRow>(
    `update hackathons set title = $2, theme = $3, summary = $4, description = $5, status = $6,
       registration_opens_at = $7, registration_closes_at = $8, submission_deadline = $9,
       judging_starts_at = $10, results_at = $11, rules = $12, prizes = $13,
       judging_criteria = $14::jsonb, max_team_size = $15
     where id = $1 returning ${COLUMNS}`,
    [
      id,
      input.title,
      input.theme,
      input.summary,
      input.description,
      input.status,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.submissionDeadline,
      input.judgingStartsAt,
      input.resultsAt,
      input.rules,
      input.prizes,
      JSON.stringify(input.judgingCriteria),
      input.maxTeamSize,
    ],
  );
  if (!row) throw new Error("The hackathon could not be updated.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "hackathon.update",
    targetType: "hackathon",
    targetId: id,
    summary: `Updated “${row.title}”`,
  });
  if (previous.status === "draft" && row.status !== "draft") await publishHackathon(row, actor);
  return row;
}

async function publishHackathon(
  hackathon: HackathonRow,
  actor: { discordId: string; name: string },
): Promise<void> {
  await notifyMembers({
    kind: "hackathon",
    title: `${hackathon.title} is open`,
    body: hackathon.summary ?? undefined,
    href: `/hackathons/${hackathon.slug}`,
    dedupeKey: `hackathon-publish:${hackathon.id}`,
  });
  await enqueueIrisDelivery({
    kind: "hackathon",
    entityType: "hackathon",
    entityId: hackathon.id,
    idempotencyKey: `hackathon:${hackathon.id}`,
    payload: hackathonPayload(hackathon),
  });
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "hackathon.publish",
    targetType: "hackathon",
    targetId: hackathon.id,
    summary: `Published “${hackathon.title}”`,
  });
  scheduleDeliveryFlush();
}

export type HackathonTeam = {
  id: string;
  name: string;
  created_by: string | null;
  members: Array<{ discord_id: string; role: string; username: string; global_name: string | null }>;
};

export async function listHackathonTeams(hackathonId: string): Promise<HackathonTeam[]> {
  const teams = await query<{ id: string; name: string; created_by: string | null }>(
    `select id, name, created_by from teams where hackathon_id = $1 order by created_at`,
    [hackathonId],
  );
  if (teams.length === 0) return [];
  const members = await query<{
    team_id: string;
    discord_id: string;
    role: string;
    username: string;
    global_name: string | null;
  }>(
    `select tm.team_id, tm.discord_id, tm.role, coalesce(m.username, 'unknown') as username,
            m.global_name
     from team_members tm join teams t on t.id = tm.team_id
     left join members m on m.discord_id = tm.discord_id
     where t.hackathon_id = $1 order by tm.role, tm.joined_at`,
    [hackathonId],
  );
  return teams.map((team) => ({
    id: team.id,
    name: team.name,
    created_by: team.created_by,
    members: members
      .filter((member) => member.team_id === team.id)
      .map((member) => ({
        discord_id: member.discord_id,
        role: member.role,
        username: member.username,
        global_name: member.global_name,
      })),
  }));
}

export async function myHackathonTeam(
  hackathonId: string,
  discordId: string,
): Promise<{ id: string; name: string; role: string; size: number } | null> {
  return queryOne<{ id: string; name: string; role: string; size: number }>(
    `select t.id, t.name, tm.role,
            (select count(*) from team_members x where x.team_id = t.id)::int as size
     from teams t join team_members tm on tm.team_id = t.id
     where t.hackathon_id = $1 and tm.discord_id = $2 limit 1`,
    [hackathonId, discordId],
  );
}

export async function createHackathonTeam(
  hackathon: HackathonRow,
  captainDiscordId: string,
  name: string,
): Promise<string> {
  if (!["registration", "active"].includes(hackathon.status)) {
    throw new Error("Team formation is closed for this hackathon.");
  }
  const existing = await myHackathonTeam(hackathon.id, captainDiscordId);
  if (existing) throw new Error("You are already on a team for this hackathon.");
  const row = await queryOne<{ id: string }>(
    `insert into teams (name, hackathon_id, created_by) values ($1, $2, $3) returning id`,
    [name, hackathon.id, captainDiscordId],
  );
  if (!row) throw new Error("The team could not be created.");
  await query(
    `insert into team_members (team_id, discord_id, role) values ($1, $2, 'captain')`,
    [row.id, captainDiscordId],
  );
  return row.id;
}

export async function joinHackathonTeam(
  hackathon: HackathonRow,
  teamId: string,
  discordId: string,
): Promise<void> {
  if (!["registration", "active"].includes(hackathon.status)) {
    throw new Error("Team formation is closed for this hackathon.");
  }
  const team = await queryOne<{ id: string; size: string }>(
    `select t.id, (select count(*) from team_members x where x.team_id = t.id)::text as size
     from teams t where t.id = $1 and t.hackathon_id = $2`,
    [teamId, hackathon.id],
  );
  if (!team) throw new Error("That team does not exist.");
  if (Number(team.size) >= hackathon.max_team_size) throw new Error("That team is full.");
  const existing = await myHackathonTeam(hackathon.id, discordId);
  if (existing) throw new Error("You are already on a team for this hackathon.");
  await query(
    `insert into team_members (team_id, discord_id, role) values ($1, $2, 'member')
     on conflict do nothing`,
    [teamId, discordId],
  );
}

export async function leaveHackathonTeam(
  hackathonId: string,
  discordId: string,
): Promise<void> {
  const team = await myHackathonTeam(hackathonId, discordId);
  if (!team) throw new Error("You are not on a team.");
  const remaining = await queryOne<{ count: string }>(
    `select count(*)::text as count from team_members where team_id = $1`,
    [team.id],
  );
  if (Number(remaining?.count ?? 0) <= 1) {
    await query(`delete from teams where id = $1`, [team.id]);
    return;
  }
  if (team.role === "captain") {
    await query(
      `update team_members set role = 'captain' where team_id = $1
       and discord_id = (select discord_id from team_members where team_id = $1 order by joined_at limit 1)`,
      [team.id],
    );
  }
  await query(`delete from team_members where team_id = $1 and discord_id = $2`, [
    team.id,
    discordId,
  ]);
}

export type SubmissionRow = {
  id: string;
  hackathon_id: string;
  team_id: string | null;
  discord_id: string | null;
  project_id: string | null;
  title: string;
  summary: string;
  repo_url: string | null;
  demo_url: string | null;
  status: "draft" | "submitted" | "under_review" | "scored" | "finalist" | "winner" | "rejected";
  submitted_by: string;
  submitted_at: Date | null;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: Date;
  updated_at: Date;
  team_name: string | null;
  average_score: number | null;
  score_count?: number;
};

const SUBMISSION_COLUMNS = `s.id, s.hackathon_id, s.team_id, s.discord_id, s.project_id, s.title,
  s.summary, s.repo_url, s.demo_url, s.status, s.submitted_by, s.submitted_at, s.reviewed_by,
  s.review_note, s.created_at, s.updated_at, t.name as team_name`;

export async function listSubmissions(
  hackathonId: string,
  options: { includeDrafts?: boolean } = {},
): Promise<SubmissionRow[]> {
  return query<SubmissionRow>(
    `select ${SUBMISSION_COLUMNS},
       (select round(avg(sc.total), 2)::float from submission_scores sc where sc.submission_id = s.id) as average_score,
       (select count(*)::int from submission_scores sc where sc.submission_id = s.id) as score_count
     from hackathon_submissions s left join teams t on t.id = s.team_id
     where s.hackathon_id = $1 and ($2::boolean or s.status <> 'draft')
     order by s.status desc, s.submitted_at nulls last`,
    [hackathonId, options.includeDrafts ?? false],
  );
}

export async function getSubmissionById(id: string): Promise<SubmissionRow | null> {
  return queryOne<SubmissionRow>(
    `select ${SUBMISSION_COLUMNS},
       (select round(avg(sc.total), 2)::float from submission_scores sc where sc.submission_id = s.id) as average_score
     from hackathon_submissions s left join teams t on t.id = s.team_id
     where s.id = $1`,
    [id],
  );
}

export async function mySubmission(
  hackathonId: string,
  discordId: string,
): Promise<SubmissionRow | null> {
  return queryOne<SubmissionRow>(
    `select ${SUBMISSION_COLUMNS},
       (select round(avg(sc.total), 2)::float from submission_scores sc where sc.submission_id = s.id) as average_score
     from hackathon_submissions s
     left join teams t on t.id = s.team_id
     where s.hackathon_id = $1
       and (s.discord_id = $2 or s.team_id in (select team_id from team_members where discord_id = $2))
     limit 1`,
    [hackathonId, discordId],
  );
}

export async function saveSubmission(input: {
  hackathon: HackathonRow;
  discordId: string;
  title: string;
  summary: string;
  repoUrl: string | null;
  demoUrl: string | null;
  projectId: string | null;
  submit: boolean;
}): Promise<{ id: string; status: string; team_id: string | null }> {
  const team = await myHackathonTeam(input.hackathon.id, input.discordId);
  if (input.submit) {
    if (input.hackathon.status !== "active" && input.hackathon.status !== "registration") {
      throw new Error("Submissions are not open for this hackathon.");
    }
    if (
      input.hackathon.submission_deadline &&
      input.hackathon.submission_deadline.getTime() < Date.now()
    ) {
      throw new Error("The submission deadline has passed.");
    }
  }
  const existing = await queryOne<{ id: string; status: string }>(
    `select id, status from hackathon_submissions
     where hackathon_id = $1
       and (case when $2::uuid is null then discord_id = $3 else team_id = $2 end)
     limit 1`,
    [input.hackathon.id, team?.id ?? null, input.discordId],
  );

  if (existing) {
    if (["winner", "finalist"].includes(existing.status) && !input.submit) {
      // Allow editing a draft copy only through the review flow.
    }
    const row = await queryOne<{ id: string; status: string; team_id: string | null }>(
      `update hackathon_submissions
       set title = $2, summary = $3, repo_url = $4, demo_url = $5, project_id = $6,
           status = case when $7 then 'submitted' else status end,
           submitted_at = case when $7 then coalesce(submitted_at, now()) else submitted_at end
       where id = $1 returning id, status, team_id`,
      [
        existing.id,
        input.title,
        input.summary,
        input.repoUrl,
        input.demoUrl,
        input.projectId,
        input.submit,
      ],
    );
    if (!row) throw new Error("That submission could not be saved.");
    if (input.projectId) {
      await query(`update hackathon_submissions set project_id = $2 where id = $1`, [
        row.id,
        input.projectId,
      ]);
    }
    return row;
  }

  const row = await queryOne<{ id: string; status: string; team_id: string | null }>(
    `insert into hackathon_submissions
       (hackathon_id, team_id, discord_id, project_id, title, summary, repo_url, demo_url,
        status, submitted_by, submitted_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        case when $9 = 'submitted' then now() else null end)
     returning id, status, team_id`,
    [
      input.hackathon.id,
      team?.id ?? null,
      team?.id ? null : input.discordId,
      input.projectId,
      input.title,
      input.summary,
      input.repoUrl,
      input.demoUrl,
      input.submit ? "submitted" : "draft",
      input.discordId,
    ],
  );
  if (!row) throw new Error("The submission could not be saved.");
  return row;
}

export async function reviewSubmission(
  submissionId: string,
  status: "under_review" | "finalist" | "winner" | "rejected",
  note: string | null,
  actor: { discordId: string; name: string },
): Promise<SubmissionRow> {
  const updated = await queryOne<{ id: string }>(
    `update hackathon_submissions set status = $2, review_note = $3, reviewed_by = $4
     where id = $1 returning id`,
    [submissionId, status, note, actor.discordId],
  );
  if (!updated) throw new Error("That submission no longer exists.");
  const row = await getSubmissionById(submissionId);
  if (!row) throw new Error("That submission no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: `submission.${status}`,
    targetType: "submission",
    targetId: submissionId,
    summary: `Set “${row.title}” to ${status.replace("_", " ")}`,
  });
  const recipients = row.team_id
    ? (
        await query<{ discord_id: string }>(
          `select discord_id from team_members where team_id = $1`,
          [row.team_id],
        )
      ).map((member) => member.discord_id)
    : row.discord_id
      ? [row.discord_id]
      : [];
  await notifySpecificMembers(recipients, {
    kind: "submission",
    title: `Submission update: ${row.title}`,
    body: note ?? `Your submission is now marked ${status.replace("_", " ")}.`,
    href: `/hackathons/${(await getHackathonById(row.hackathon_id))?.slug ?? ""}`,
    dedupeKey: `submission-status:${row.id}:${status}:${Date.now()}`,
  });
  return row;
}

export async function scoreSubmission(input: {
  submissionId: string;
  judge: { discordId: string; name: string };
  criteria: Record<string, number>;
  notes: string | null;
}): Promise<{ total: number }> {
  const submission = await queryOne<{ id: string; hackathon_id: string; title: string }>(
    `select id, hackathon_id, title from hackathon_submissions where id = $1`,
    [input.submissionId],
  );
  if (!submission) throw new Error("That submission no longer exists.");
  const hackathon = await getHackathonById(submission.hackathon_id);
  if (!hackathon) throw new Error("That hackathon no longer exists.");
  const criteria = hackathon.judging_criteria;
  let total: number;
  if (criteria.length === 0) {
    const raw = Number(input.criteria.overall ?? 0);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
      throw new Error("Scores must be between 0 and 100.");
    }
    total = raw;
  } else {
    let earned = 0;
    let possible = 0;
    for (const criterion of criteria) {
      const value = Number(input.criteria[criterion.key] ?? 0);
      if (!Number.isFinite(value) || value < 0 || value > criterion.max) {
        throw new Error(`“${criterion.label}” must be between 0 and ${criterion.max}.`);
      }
      earned += value;
      possible += criterion.max;
    }
    total = possible === 0 ? 0 : Math.round((earned / possible) * 10000) / 100;
  }
  await query(
    `insert into submission_scores (submission_id, judge_discord_id, criteria, total, notes)
     values ($1, $2, $3::jsonb, $4, $5)
     on conflict (submission_id, judge_discord_id)
     do update set criteria = excluded.criteria, total = excluded.total, notes = excluded.notes`,
    [input.submissionId, input.judge.discordId, JSON.stringify(input.criteria), total, input.notes],
  );
  await query(
    `update hackathon_submissions set status = case when status = 'submitted' then 'scored' else status end
     where id = $1`,
    [input.submissionId],
  );
  await recordAudit({
    actorDiscordId: input.judge.discordId,
    actorName: input.judge.name,
    action: "submission.score",
    targetType: "submission",
    targetId: input.submissionId,
    summary: `Scored “${submission.title}” at ${total}`,
  });
  return { total };
}

export async function leaderboard(hackathonId: string): Promise<SubmissionRow[]> {
  const rows = await listSubmissions(hackathonId);
  return rows
    .filter((row) => row.score_count && row.score_count > 0)
    .sort((a, b) => (b.average_score ?? 0) - (a.average_score ?? 0));
}

export async function publishResults(
  hackathon: HackathonRow,
  actor: { discordId: string; name: string },
): Promise<void> {
  const rows = await query<{ title: string; status: string }>(
    `select title, status from hackathon_submissions
     where hackathon_id = $1 and status in ('winner', 'finalist')`,
    [hackathon.id],
  );
  await query(`update hackathons set status = 'completed' where id = $1`, [hackathon.id]);
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "hackathon.results",
    targetType: "hackathon",
    targetId: hackathon.id,
    summary: `Published results for “${hackathon.title}”`,
    metadata: { winners: rows.map((row) => row.title) },
  });
  await notifyMembers({
    kind: "hackathon",
    title: `${hackathon.title} results are published`,
    body: rows.length ? rows.map((row) => row.title).join(", ") : undefined,
    href: `/hackathons/${hackathon.slug}`,
    dedupeKey: `hackathon-results:${hackathon.id}`,
  });
  await enqueueIrisDelivery({
    kind: "results",
    entityType: "hackathon",
    entityId: hackathon.id,
    idempotencyKey: `hackathon-results:${hackathon.id}`,
    payload: resultsPayload({
      title: hackathon.title,
      slug: hackathon.slug,
      winners: rows.map((row) => row.title),
      href: `/hackathons/${hackathon.slug}`,
    }),
  });
  scheduleDeliveryFlush();
}

export async function registerForHackathon(
  hackathon: HackathonRow,
  discordId: string,
): Promise<void> {
  if (!["registration", "active"].includes(hackathon.status)) {
    throw new Error("Registration is closed for this hackathon.");
  }
  const now = Date.now();
  if (hackathon.registration_opens_at && hackathon.registration_opens_at.getTime() > now) {
    throw new Error("Registration has not opened yet.");
  }
  if (hackathon.registration_closes_at && hackathon.registration_closes_at.getTime() < now) {
    throw new Error("Registration has closed for this hackathon.");
  }
  await transaction(async (client) => {
    // Solo participants get a one-person team so submissions have a consistent owner.
    const existing = await client.query<{ id: string }>(
      `select t.id from teams t join team_members tm on tm.team_id = t.id
       where t.hackathon_id = $1 and tm.discord_id = $2 limit 1`,
      [hackathon.id, discordId],
    );
    if (existing.rows[0]) return;
    const team = await client.query<{ id: string }>(
      `insert into teams (name, hackathon_id, created_by) values ($1, $2, $3) returning id`,
      ["Solo entry", hackathon.id, discordId],
    );
    await client.query(
      `insert into team_members (team_id, discord_id, role) values ($1, $2, 'captain')`,
      [team.rows[0]!.id, discordId],
    );
  });
}
