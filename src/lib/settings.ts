import "server-only";

import { cache } from "react";
import { query, execute } from "@/lib/db";

/** Platform settings live in `platform_settings` as typed JSON values. */

export const SETTINGS_DEFAULTS = {
  /** Public invite shown in navigation and on the home page. Empty hides the link. */
  community_discord_url: "",
  /** Short line under the Atlas One wordmark on the home page. */
  community_tagline: "A gaming, development and technology community.",
  iris_enabled: true,
  /** Discord channel IDs used by Iris when posting Atlas content. */
  iris_dispatch_channel_id: "",
  iris_events_channel_id: "",
  iris_tournaments_channel_id: "",
  iris_match_results_enabled: true,
} as const;

export type SettingsKey = keyof typeof SETTINGS_DEFAULTS;
export type Settings = { [K in SettingsKey]: (typeof SETTINGS_DEFAULTS)[K] };

export const SETTINGS_LABELS: Record<SettingsKey, string> = {
  community_discord_url: "Discord invite URL",
  community_tagline: "Community line",
  iris_enabled: "Send Atlas content to Iris",
  iris_dispatch_channel_id: "Atlas Dispatch channel ID",
  iris_events_channel_id: "Events channel ID",
  iris_tournaments_channel_id: "Tournaments channel ID",
  iris_match_results_enabled: "Post match results to Discord",
};

export const SETTINGS_KEYS = Object.keys(SETTINGS_DEFAULTS) as SettingsKey[];

function coerce<K extends SettingsKey>(key: K, value: unknown): Settings[K] {
  const fallback = SETTINGS_DEFAULTS[key];
  if (typeof fallback === "boolean") {
    return (typeof value === "boolean" ? value : fallback) as Settings[K];
  }
  return (typeof value === "string" ? value : fallback) as Settings[K];
}

/**
 * Read once per request for the layout, the footer and the page. The result
 * also stays in memory for a few seconds, so a run of page views does not
 * repeat the same read; saving settings clears it at once.
 */
const SETTINGS_CACHE_MS = 20_000;
let settingsCache: { at: number; value: Settings } | null = null;

export const getSettings = cache(async (): Promise<Settings> => {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_CACHE_MS) {
    return settingsCache.value;
  }
  const rows = await query<{ key: string; value: unknown }>(
    `select key, value from platform_settings`,
  );
  const merged = { ...SETTINGS_DEFAULTS } as Settings;
  for (const row of rows) {
    if ((SETTINGS_KEYS as string[]).includes(row.key)) {
      const key = row.key as SettingsKey;
      (merged as Record<string, unknown>)[key] = coerce(key, row.value);
    }
  }
  settingsCache = { at: Date.now(), value: merged };
  return merged;
});

export async function updateSettings(
  actorDiscordId: string,
  patch: Partial<Record<SettingsKey, unknown>>,
): Promise<Settings> {
  for (const key of SETTINGS_KEYS) {
    if (!(key in patch)) continue;
    const value = coerce(key, patch[key]);
    await execute(
      `insert into platform_settings (key, value, updated_by) values ($1, $2::jsonb, $3)
       on conflict (key) do update set value = excluded.value, updated_at = now(),
         updated_by = excluded.updated_by`,
      [key, JSON.stringify(value), actorDiscordId],
    );
  }
  settingsCache = null;
  return getSettings();
}
