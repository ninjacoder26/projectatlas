"use server";

import { revalidatePath } from "next/cache";
import {
  ActionError,
  bool,
  number,
  optionalText,
  requireActionMember,
  requireActionPermission,
  run,
  text,
  utcDate,
  urlOrNull,
} from "@/lib/actions/shared";
import {
  createReport,
} from "@/lib/reports";
import {
  createHackathon,
  createHackathonTeam,
  getHackathonById,
  getHackathonBySlug,
  getSubmissionById,
  joinHackathonTeam,
  leaveHackathonTeam,
  publishResults,
  registerForHackathon,
  reviewSubmission,
  saveSubmission,
  scoreSubmission,
  updateHackathon,
  type HackathonInput,
  type HackathonStatus,
  type JudgingCriterion,
} from "@/lib/hackathons";

export async function registerForHackathonAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    await registerForHackathon(hackathon, viewer.member.discord_id);
    revalidatePath(`/hackathons/${slug}`);
    return "You are registered. You can now form a team or submit a project.";
  });
}

export async function createHackathonTeamAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    const name = text(form, "team_name", 60);
    if (name.length < 2) throw new ActionError("Give your team a name.");
    await createHackathonTeam(hackathon, viewer.member.discord_id, name);
    revalidatePath(`/hackathons/${slug}`);
    return `Team “${name}” created.`;
  });
}

export async function joinHackathonTeamAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    await joinHackathonTeam(hackathon, text(form, "team_id", 64), viewer.member.discord_id);
    revalidatePath(`/hackathons/${slug}`);
    return "You joined the team.";
  });
}

export async function leaveHackathonTeamAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    await leaveHackathonTeam(hackathon.id, viewer.member.discord_id);
    revalidatePath(`/hackathons/${slug}`);
    return "You left the team.";
  });
}

export async function saveSubmissionAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}/submit`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    const title = text(form, "title", 140);
    const summary = text(form, "summary", 4000);
    if (title.length < 3) throw new ActionError("Give the submission a title.");
    if (summary.length < 10) throw new ActionError("Describe what you built.");
    const result = await saveSubmission({
      hackathon,
      discordId: viewer.member.discord_id,
      title,
      summary,
      repoUrl: urlOrNull(form, "repo_url"),
      demoUrl: urlOrNull(form, "demo_url"),
      projectId: optionalText(form, "project_id", 64),
      submit: bool(form, "submit"),
    });
    revalidatePath(`/hackathons/${slug}`);
    return result.status === "submitted"
      ? "Submission received. Judges will review it after the deadline."
      : "Draft saved.";
  });
}

function parseCriteria(form: FormData): JudgingCriterion[] {
  const raw = text(form, "judging_criteria", 2000);
  if (!raw) return [];
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)
    .map((line, index) => {
      const [label, max] = line.split(":");
      const cleaned = (label ?? "").trim().slice(0, 60) || `Criterion ${index + 1}`;
      const value = Number((max ?? "").trim() || 10);
      return {
        key: cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || `criterion_${index + 1}`,
        label: cleaned,
        max: Number.isFinite(value) && value > 0 ? Math.min(100, value) : 10,
      };
    });
}

function hackathonInput(form: FormData): HackathonInput {
  const status = text(form, "status", 20) as HackathonStatus;
  return {
    title: text(form, "title", 140),
    theme: optionalText(form, "theme", 120),
    summary: optionalText(form, "summary", 300),
    description: optionalText(form, "description", 20000),
    status,
    registrationOpensAt: utcDate(form, "registration_opens_at"),
    registrationClosesAt: utcDate(form, "registration_closes_at"),
    submissionDeadline: utcDate(form, "submission_deadline"),
    judgingStartsAt: utcDate(form, "judging_starts_at"),
    resultsAt: utcDate(form, "results_at"),
    rules: optionalText(form, "rules", 20000),
    prizes: optionalText(form, "prizes", 2000),
    judgingCriteria: parseCriteria(form),
    maxTeamSize: Math.min(12, Math.max(1, number(form, "max_team_size") ?? 4)),
  };
}

export async function createHackathonAction(form: FormData): Promise<never> {
  return run("/admin/hackathons", async () => {
    const viewer = await requireActionPermission("hackathons.manage");
    const input = hackathonInput(form);
    if (input.title.length < 3) throw new ActionError("Give the hackathon a title.");
    if (input.submissionDeadline && input.registrationClosesAt) {
      if (input.submissionDeadline < input.registrationClosesAt) {
        throw new ActionError("Submissions cannot close before registration does.");
      }
    }
    const row = await createHackathon(input, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/hackathons");
    return `Created “${row.title}”.`;
  });
}

export async function updateHackathonAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/hackathons/${id}`, async () => {
    const viewer = await requireActionPermission("hackathons.manage");
    const input = hackathonInput(form);
    if (input.title.length < 3) throw new ActionError("Give the hackathon a title.");
    await updateHackathon(id, input, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/hackathons");
    return "Hackathon saved.";
  });
}

export async function reviewSubmissionAction(form: FormData): Promise<never> {
  const hackathonId = text(form, "hackathon_id", 64);
  return run(`/admin/hackathons/${hackathonId}`, async () => {
    const viewer = await requireActionPermission("hackathons.manage");
    const status = text(form, "status", 20) as "under_review" | "finalist" | "winner" | "rejected";
    if (!["under_review", "finalist", "winner", "rejected"].includes(status)) {
      throw new ActionError("That review state is not supported.");
    }
    await reviewSubmission(text(form, "submission_id", 64), status, optionalText(form, "note", 1000), {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    return `Submission marked ${status.replace("_", " ")}.`;
  });
}

export async function scoreSubmissionAction(form: FormData): Promise<never> {
  const hackathonId = text(form, "hackathon_id", 64);
  return run(`/admin/hackathons/${hackathonId}`, async () => {
    const viewer = await requireActionPermission("hackathons.manage");
    const hackathon = await getHackathonById(hackathonId);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    const criteria: Record<string, number> = {};
    if (hackathon.judging_criteria.length === 0) {
      criteria.overall = number(form, "overall") ?? 0;
    } else {
      for (const criterion of hackathon.judging_criteria) {
        criteria[criterion.key] = number(form, `criterion_${criterion.key}`) ?? 0;
      }
    }
    const result = await scoreSubmission({
      submissionId: text(form, "submission_id", 64),
      judge: { discordId: viewer.member.discord_id, name: viewer.member.username },
      criteria,
      notes: optionalText(form, "notes", 1000),
    });
    return `Score saved: ${result.total}.`;
  });
}

export async function publishHackathonResultsAction(form: FormData): Promise<never> {
  const hackathonId = text(form, "hackathon_id", 64);
  return run(`/admin/hackathons/${hackathonId}`, async () => {
    const viewer = await requireActionPermission("hackathons.manage");
    const hackathon = await getHackathonById(hackathonId);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    await publishResults(hackathon, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/hackathons/${hackathon.slug}`);
    return "Results published and announced.";
  });
}

export async function reportSubmissionAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/hackathons/${slug}`, async () => {
    const viewer = await requireActionMember();
    const hackathon = await getHackathonBySlug(slug);
    if (!hackathon) throw new ActionError("That hackathon no longer exists.");
    const submission = await getSubmissionById(text(form, "submission_id", 64));
    if (!submission || submission.hackathon_id !== hackathon.id) {
      throw new ActionError("That submission no longer exists.");
    }
    const reason = text(form, "reason", 200);
    if (reason.length < 3) throw new ActionError("Say what is wrong with the submission.");
    await createReport({
      subjectType: "submission",
      subjectId: submission.id,
      subjectLabel: submission.title,
      reason,
      details: optionalText(form, "details", 2000),
      reportedBy: viewer.member.discord_id,
    });
    return "Report sent to the moderation team.";
  });
}
