"use server";

import { revalidatePath } from "next/cache";
import {
  ActionError,
  bool,
  optionalText,
  requireActionPermission,
  run,
  text,
  urlOrNull,
} from "@/lib/actions/shared";
import {
  archiveAnnouncement,
  createAnnouncement,
  publishAnnouncement,
  updateAnnouncement,
  type AnnouncementCategory,
  type AnnouncementStatus,
} from "@/lib/dispatch";
import { reviewProject, setProjectFeatured } from "@/lib/projects";
import { createResource, setResourceStatus, updateResource, type ResourceCategory } from "@/lib/resources";
import { resolveReport } from "@/lib/reports";

const CATEGORY_VALUES: AnnouncementCategory[] = [
  "platform",
  "development",
  "event",
  "tournament",
  "community",
];

function announcementFields(form: FormData) {
  const category = text(form, "category", 20) as AnnouncementCategory;
  if (!CATEGORY_VALUES.includes(category)) {
    throw new ActionError("Choose a category.");
  }
  const title = text(form, "title", 140);
  const body = text(form, "body", 20000);
  if (title.length < 3) throw new ActionError("Give the announcement a title.");
  if (body.length < 1) throw new ActionError("Write the announcement.");
  return {
    title,
    summary: optionalText(form, "summary", 300),
    body,
    category,
    pinned: bool(form, "pinned"),
  };
}

export async function createAnnouncementAction(form: FormData): Promise<never> {
  return run("/admin/dispatch", async () => {
    const viewer = await requireActionPermission("dispatch.publish");
    const fields = announcementFields(form);
    const status = (text(form, "status", 20) || "draft") as AnnouncementStatus;
    if (!["draft", "published"].includes(status)) throw new ActionError("Choose a status.");
    const row = await createAnnouncement({
      ...fields,
      status,
      author: { discordId: viewer.member.discord_id, name: viewer.member.username },
      source: "hub",
    });
    if (status === "published") {
      await publishAnnouncement(row.id, {
        discordId: viewer.member.discord_id,
        name: viewer.member.username,
      });
    }
    revalidatePath("/dispatch");
    revalidatePath("/admin/dispatch");
    revalidatePath("/");
    return status === "published" ? "Announcement published." : "Draft saved.";
  });
}

export async function updateAnnouncementAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/dispatch/${id}`, async () => {
    const viewer = await requireActionPermission("dispatch.publish");
    const fields = announcementFields(form);
    await updateAnnouncement(id, fields);
    revalidatePath(`/admin/dispatch/${id}`);
    revalidatePath("/dispatch");
    return "Changes saved.";
  });
}

export async function publishAnnouncementAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/dispatch/${id}`, async () => {
    const viewer = await requireActionPermission("dispatch.publish");
    const row = await publishAnnouncement(id, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath(`/admin/dispatch/${id}`);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/${row.slug}`);
    revalidatePath("/");
    return "Published. Iris will mirror it to Discord if a channel is configured.";
  });
}

export async function archiveAnnouncementAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run(`/admin/dispatch/${id}`, async () => {
    const viewer = await requireActionPermission("dispatch.publish");
    await archiveAnnouncement(id, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/admin/dispatch");
    revalidatePath("/dispatch");
    return "Announcement archived.";
  });
}

export async function reviewProjectAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run("/admin/projects", async () => {
    const viewer = await requireActionPermission("projects.review");
    const decision = text(form, "decision", 20);
    if (!["approved", "rejected", "archived"].includes(decision)) {
      throw new ActionError("Choose a review decision.");
    }
    const project = await reviewProject(
      id,
      decision as "approved" | "rejected" | "archived",
      optionalText(form, "note", 1000),
      { discordId: viewer.member.discord_id, name: viewer.member.username },
    );
    revalidatePath("/admin/projects");
    revalidatePath("/workshop");
    revalidatePath(`/workshop/${project.slug}`);
    return `Project ${decision}.`;
  });
}

export async function featureProjectAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run("/admin/projects", async () => {
    const viewer = await requireActionPermission("projects.review");
    const featured = bool(form, "featured");
    await setProjectFeatured(id, featured, {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/admin/projects");
    revalidatePath("/workshop");
    revalidatePath("/");
    return featured ? "Project featured." : "Project removed from the featured list.";
  });
}

export async function createResourceAction(form: FormData): Promise<never> {
  return run("/admin/resources", async () => {
    const viewer = await requireActionPermission("resources.manage");
    const title = text(form, "title", 140);
    const summary = text(form, "summary", 500);
    if (title.length < 3) throw new ActionError("Give the resource a title.");
    if (summary.length < 10) throw new ActionError("Write a short description.");
    const category = text(form, "category", 20) as ResourceCategory;
    if (!["guide", "reference", "tool", "recommendation", "discord"].includes(category)) {
      throw new ActionError("Choose a category.");
    }
    const url = urlOrNull(form, "url");
    const channelId = optionalText(form, "discord_channel_id", 30);
    if (!url && !channelId) throw new ActionError("Add a link or a Discord channel ID.");
    if (channelId && !/^\d{15,25}$/.test(channelId)) {
      throw new ActionError("Discord channel IDs are numeric.");
    }
    await createResource(
      {
        title,
        summary,
        body: optionalText(form, "body", 20000),
        category,
        url,
        discordChannelId: channelId,
        pinned: bool(form, "pinned"),
        status: text(form, "status", 20) === "draft" ? "draft" : "published",
      },
      { discordId: viewer.member.discord_id, name: viewer.member.username },
    );
    revalidatePath("/resources");
    revalidatePath("/admin/resources");
    return "Resource saved.";
  });
}

export async function updateResourceAction(form: FormData): Promise<never> {
  const id = text(form, "id", 64);
  return run("/admin/resources", async () => {
    const viewer = await requireActionPermission("resources.manage");
    const title = text(form, "title", 140);
    const summary = text(form, "summary", 500);
    if (title.length < 3) throw new ActionError("Give the resource a title.");
    if (summary.length < 10) throw new ActionError("Write a short description.");
    await updateResource(
      id,
      {
        title,
        summary,
        body: optionalText(form, "body", 20000),
        category: text(form, "category", 20) as ResourceCategory,
        url: urlOrNull(form, "url"),
        discordChannelId: optionalText(form, "discord_channel_id", 30),
        pinned: bool(form, "pinned"),
        status: text(form, "status", 20) === "draft" ? "draft" : "published",
      },
      { discordId: viewer.member.discord_id, name: viewer.member.username },
    );
    revalidatePath("/resources");
    return "Resource updated.";
  });
}

export async function setResourceStatusAction(form: FormData): Promise<never> {
  return run("/admin/resources", async () => {
    const viewer = await requireActionPermission("resources.manage");
    const status = text(form, "status", 20);
    if (!["draft", "published", "archived"].includes(status)) {
      throw new ActionError("That status is not supported.");
    }
    await setResourceStatus(text(form, "id", 64), status as "draft" | "published" | "archived", {
      discordId: viewer.member.discord_id,
      name: viewer.member.username,
    });
    revalidatePath("/resources");
    revalidatePath("/admin/resources");
    return `Resource ${status}.`;
  });
}

export async function resolveReportAction(form: FormData): Promise<never> {
  return run("/admin/reports", async () => {
    const viewer = await requireActionPermission("reports.resolve");
    const status = text(form, "status", 20);
    if (!["reviewing", "resolved", "dismissed"].includes(status)) {
      throw new ActionError("That status is not supported.");
    }
    await resolveReport(
      text(form, "id", 64),
      status as "reviewing" | "resolved" | "dismissed",
      optionalText(form, "note", 1000),
      { discordId: viewer.member.discord_id, name: viewer.member.username },
    );
    revalidatePath("/admin/reports");
    return `Report ${status}.`;
  });
}
