/** Presentation helpers shared by server components and actions. */

export function slugify(input: string, fallback = "untitled"): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
  return slug || fallback;
}

export function uniqueSlug(base: string, taken: string[], fallback = "item"): string {
  const root = slugify(base, fallback);
  if (!taken.includes(root)) return root;
  for (let index = 2; index < 500; index += 1) {
    const candidate = `${root}-${index}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

const FULL_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatDate(value: Date | string): string {
  return DATE_FORMAT.format(asDate(value));
}

export function formatTime(value: Date | string): string {
  return TIME_FORMAT.format(asDate(value));
}

export function formatDateTime(value: Date | string): string {
  return `${formatDate(value)} · ${formatTime(value)}`;
}

export function formatFullDate(value: Date | string): string {
  return FULL_DATE.format(asDate(value));
}

export function formatDayMonth(value: Date | string): string {
  const date = asDate(value);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export function isoDate(value: Date | string): string {
  return asDate(value).toISOString().slice(0, 10);
}

/** Value for `<input type="datetime-local">`, in UTC (the platform's display zone). */
export function datetimeLocal(value: Date | string | null): string {
  if (!value) return "";
  return asDate(value).toISOString().slice(0, 16);
}

export function relativeTime(value: Date | string, now = new Date()): string {
  const target = asDate(value);
  const diff = target.getTime() - now.getTime();
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [day * 365, "year"],
    [day * 30, "month"],
    [day * 7, "week"],
    [day, "day"],
    [hour, "hour"],
    [minute, "minute"],
  ];
  for (const [size, unit] of units) {
    if (abs >= size) {
      const amount = Math.round(diff / size);
      return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(amount, unit);
    }
  }
  return diff >= 0 ? "in a moment" : "just now";
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function splitList(input: FormDataEntryValue | null | undefined): string[] {
  if (typeof input !== "string") return [];
  return Array.from(
    new Set(
      input
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ).slice(0, 24);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function truncate(text: string, length = 160): string {
  const clean = text.trim();
  if (clean.length <= length) return clean;
  return `${clean.slice(0, length - 1).trimEnd()}…`;
}

export function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

/**
 * Discord's CDN only accepts power-of-two sizes. Any other value (84, 204…)
 * answers 400, which showed as a broken image, so sizes are rounded up here.
 * Animated hashes start with `a_` and only decode from the GIF endpoint.
 */
const AVATAR_SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

export function avatarUrl(discordId: string, hash: string | null, size = 96): string | null {
  if (!hash) return null;
  const pixel = AVATAR_SIZES.find((step) => step >= size) ?? 4096;
  const format = hash.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${discordId}/${hash}.${format}?size=${pixel}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? parts[parts.length - 1]![0] : "";
  return `${first}${second}`.toUpperCase();
}

export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function displayName(member: {
  global_name: string | null;
  username: string;
}): string {
  return member.global_name?.trim() || member.username;
}
