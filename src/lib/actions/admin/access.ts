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
import { isRoleKey } from "@/lib/permissions";
import { assignRole, revokeRole, removeRoleMapping, setRoleMapping } from "@/lib/roles";
import { updateSettings, type SettingsKey } from "@/lib/settings";
import { drainIrisDeliveries, irisHealth, retryIrisDelivery } from "@/lib/iris";

export async function assignRoleAction(form: FormData): Promise<never> {
  return run("/admin/members", async () => {
    const viewer = await requireActionPermission("members.roles");
    const discordId = text(form, "discord_id", 30);
    const role = text(form, "role", 30);
    if (!/^\d{15,25}$/.test(discordId)) throw new ActionError("That Discord ID is not valid.");
    if (!isRoleKey(role)) throw new ActionError("Choose a role.");
    await assignRole(viewer.member.discord_id, viewer.member.username, discordId, role);
    revalidatePath("/admin/members");
    return `Granted ${role} to ${discordId}.`;
  });
}

export async function revokeRoleAction(form: FormData): Promise<never> {
  return run("/admin/members", async () => {
    const viewer = await requireActionPermission("members.roles");
    const discordId = text(form, "discord_id", 30);
    const role = text(form, "role", 30);
    if (!isRoleKey(role)) throw new ActionError("Choose a role.");
    if (discordId === viewer.member.discord_id && role === "owner") {
      throw new ActionError("You cannot remove your own owner role. Ask another owner.");
    }
    await revokeRole(viewer.member.discord_id, viewer.member.username, discordId, role);
    revalidatePath("/admin/members");
    return `Revoked ${role} from ${discordId}.`;
  });
}

export async function addRoleMappingAction(form: FormData): Promise<never> {
  return run("/admin/members", async () => {
    const viewer = await requireActionPermission("members.roles");
    const discordRoleId = text(form, "discord_role_id", 30);
    const role = text(form, "role", 30);
    if (!/^\d{15,25}$/.test(discordRoleId)) throw new ActionError("That Discord role ID is not valid.");
    if (!isRoleKey(role)) throw new ActionError("Choose a platform role.");
    await setRoleMapping(viewer.member.discord_id, viewer.member.username, discordRoleId, role);
    revalidatePath("/admin/members");
    return "Discord role mapping saved. Members holding it are synced on their next visit.";
  });
}

export async function removeRoleMappingAction(form: FormData): Promise<never> {
  return run("/admin/members", async () => {
    const viewer = await requireActionPermission("members.roles");
    await removeRoleMapping(
      viewer.member.discord_id,
      viewer.member.username,
      text(form, "discord_role_id", 30),
    );
    revalidatePath("/admin/members");
    return "Mapping removed.";
  });
}

export async function saveSettingsAction(form: FormData): Promise<never> {
  return run("/admin/settings", async () => {
    const viewer = await requireActionPermission("settings.manage");
    const patch: Partial<Record<SettingsKey, unknown>> = {
      community_discord_url: urlOrNull(form, "community_discord_url") ?? "",
      community_tagline: optionalText(form, "community_tagline", 160) ?? "",
      iris_enabled: bool(form, "iris_enabled"),
      iris_dispatch_channel_id: optionalText(form, "iris_dispatch_channel_id", 30) ?? "",
      iris_events_channel_id: optionalText(form, "iris_events_channel_id", 30) ?? "",
      iris_tournaments_channel_id: optionalText(form, "iris_tournaments_channel_id", 30) ?? "",
      iris_match_results_enabled: bool(form, "iris_match_results_enabled"),
    };
    for (const key of [
      "iris_dispatch_channel_id",
      "iris_events_channel_id",
      "iris_tournaments_channel_id",
    ] as const) {
      const value = patch[key];
      if (typeof value === "string" && value.length > 0 && !/^\d{15,25}$/.test(value)) {
        throw new ActionError("Discord channel IDs are numeric.");
      }
    }
    await updateSettings(viewer.member.discord_id, patch);
    revalidatePath("/admin/settings");
    revalidatePath("/");
    return "Settings saved.";
  });
}

export async function checkIrisAction(): Promise<never> {
  return run("/admin/settings", async () => {
    await requireActionPermission("iris.manage");
    const health = await irisHealth();
    revalidatePath("/admin/settings");
    return health.reachable
      ? "Iris bridge is online."
      : `Iris bridge is unreachable: ${health.detail}`;
  });
}

export async function retryDeliveryAction(form: FormData): Promise<never> {
  return run("/admin/settings", async () => {
    await requireActionPermission("iris.manage");
    await retryIrisDelivery(text(form, "id", 64));
    revalidatePath("/admin/settings");
    return "Delivery attempted again.";
  });
}

export async function drainDeliveriesAction(): Promise<never> {
  return run("/admin/settings", async () => {
    await requireActionPermission("iris.manage");
    const result = await drainIrisDeliveries(8);
    revalidatePath("/admin/settings");
    return `Drained the queue: ${result.sent} sent, ${result.failed} failed.`;
  });
}
