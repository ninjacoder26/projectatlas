"use server";

import { revalidatePath } from "next/cache";
import { execute } from "@/lib/db";
import { text, optionalText, urlOrNull, bool, requireActionViewer, run } from "@/lib/actions/shared";
import { splitList } from "@/lib/format";
import {
  markAllNotificationsRead,
  markNotificationRead,
  setNotificationPreference,
  NOTIFICATION_KINDS,
  type NotificationKind,
} from "@/lib/notifications";

export async function updateProfile(form: FormData): Promise<never> {
  return run("/account", async () => {
    const viewer = await requireActionViewer();
    const headline = optionalText(form, "headline", 120);
    const bio = optionalText(form, "bio", 2000);
    const location = optionalText(form, "location", 80);
    const website = urlOrNull(form, "website_url");
    const interests = splitList(form.get("interests"));
    const skills = splitList(form.get("skills"));
    await execute(
      `update members set headline = $2, bio = $3, location = $4, website_url = $5,
         interests = $6::text[], skills = $7::text[], show_discord = $8
       where discord_id = $1`,
      [
        viewer.member.discord_id,
        headline,
        bio,
        location,
        website,
        interests,
        skills,
        bool(form, "show_discord"),
      ],
    );
    revalidatePath("/account");
    revalidatePath(`/members/${viewer.member.username}`);
    return "Profile saved.";
  });
}

export async function updateNotifications(form: FormData): Promise<never> {
  return run("/account", async () => {
    const viewer = await requireActionViewer();
    for (const kind of NOTIFICATION_KINDS) {
      await setNotificationPreference(
        viewer.member.discord_id,
        kind as NotificationKind,
        form.get(`kind_${kind}`) !== null,
      );
    }
    revalidatePath("/account");
    return "Notification preferences saved.";
  });
}

export async function readNotification(form: FormData): Promise<never> {
  return run("/account", async () => {
    const viewer = await requireActionViewer();
    const id = text(form, "id", 64);
    if (id) await markNotificationRead(viewer.member.discord_id, id);
    revalidatePath("/account");
    return "Marked as read.";
  });
}

export async function readAllNotifications(): Promise<never> {
  return run("/account", async () => {
    const viewer = await requireActionViewer();
    await markAllNotificationsRead(viewer.member.discord_id);
    revalidatePath("/account");
    return "All notifications marked as read.";
  });
}
