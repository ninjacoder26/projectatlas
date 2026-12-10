"use server";

import { revalidatePath } from "next/cache";
import {
  ActionError,
  bool,
  done,
  fail,
  optionalText,
  requireActionMember,
  requireActionViewer,
  run,
  text,
  urlOrNull,
} from "@/lib/actions/shared";
import { splitList } from "@/lib/format";
import {
  createProject,
  getProjectBySlug,
  updateProject,
  type DevStatus,
  type ProjectCategory,
  type ProjectInput,
  type ProjectRow,
} from "@/lib/projects";
import { createReport } from "@/lib/reports";

function projectInput(
  form: FormData,
  submit: boolean,
  current?: ProjectRow | null,
): ProjectInput {
  const category = text(form, "category", 20) as ProjectCategory;
  const devStatus = text(form, "dev_status", 20) as DevStatus;
  return {
    title: text(form, "title", 120),
    tagline: text(form, "tagline", 160),
    description: text(form, "description", 20000),
    category,
    dev_status: devStatus,
    technologies: splitList(form.get("technologies")),
    repo_url: urlOrNull(form, "repo_url"),
    demo_url: urlOrNull(form, "demo_url"),
    // Workshop cards carry no picture. The stored value is kept, not reset,
    // so nothing is lost for projects that once had one.
    image_url: urlOrNull(form, "image_url") ?? current?.image_url ?? null,
    contributors: splitList(form.get("contributors")),
    submit,
  };
}

export async function createProjectAction(form: FormData): Promise<never> {
  let input: ProjectInput | null = null;
  let project: Awaited<ReturnType<typeof createProject>> | null = null;
  try {
    const viewer = await requireActionMember();
    input = projectInput(form, bool(form, "submit"));
    if (input.title.length < 2) throw new ActionError("Give the project a title.");
    if (input.tagline.length < 3) throw new ActionError("Add a one-line description.");
    if (input.description.length < 10) throw new ActionError("Describe what you are building.");
    project = await createProject(input, viewer.member.discord_id);
  } catch (error) {
    if (error instanceof ActionError) fail("/workshop/new", error.message);
    throw error;
  }
  revalidatePath("/workshop");
  revalidatePath("/account");
  return done(
    `/workshop/${project.slug}`,
    input.submit
      ? "Project submitted. A reviewer will take a look."
      : "Draft saved. Submit it when you are ready.",
  );
}

export async function updateProjectAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  const currentSlug = text(form, "slug", 120);
  const path = `/workshop/${currentSlug}/edit`;
  return run(path, async () => {
    const viewer = await requireActionViewer();
    const current = await getProjectBySlug(currentSlug);
    if (!current || current.id !== id) throw new ActionError("That project no longer exists.");
    const input = projectInput(form, bool(form, "submit"), current);
    if (input.title.length < 2) throw new ActionError("Give the project a title.");
    const updated = await updateProject(id, input, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
      reviewer: viewer.permissions.has("projects.review"),
    });
    revalidatePath(`/workshop/${updated.slug}`);
    revalidatePath("/account");
    return input.submit ? "Changes submitted for review." : "Changes saved.";
  });
}

export async function reportProjectAction(form: FormData): Promise<never> {
  const slug = text(form, "slug", 120);
  return run(`/workshop/${slug}`, async () => {
    const viewer = await requireActionMember();
    const project = await getProjectBySlug(slug);
    if (!project) throw new ActionError("That project no longer exists.");
    const reason = text(form, "reason", 200);
    if (reason.length < 3) throw new ActionError("Say what is wrong with the project.");
    await createReport({
      subjectType: "project",
      subjectId: project.id,
      subjectLabel: project.title,
      reason,
      details: optionalText(form, "details", 2000),
      reportedBy: viewer.member.discord_id,
    });
    return "Report sent to the moderation team.";
  });
}
