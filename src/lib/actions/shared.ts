import "server-only";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getViewer, type Viewer } from "@/lib/auth/viewer";
import { can, type Permission } from "@/lib/permissions";

/** Raised when a server action cannot proceed; callers translate it to a redirect. */
export class ActionError extends Error {}

export function text(form: FormData, key: string, max = 20000): string {
  const value = form.get(key);
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function optionalText(form: FormData, key: string, max = 20000): string | null {
  const value = text(form, key, max);
  return value.length > 0 ? value : null;
}

export function bool(form: FormData, key: string): boolean {
  const value = form.get(key);
  return value === "on" || value === "true" || value === "1";
}

export function number(form: FormData, key: string): number | null {
  const raw = text(form, key, 20);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function id(form: FormData, key: string): string {
  const value = text(form, key, 64);
  if (!value) throw new ActionError("That action needs a record to target.");
  return value;
}

export function date(form: FormData, key: string): Date | null {
  const raw = text(form, key, 40);
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new ActionError("That date could not be read.");
  }
  return parsed;
}

export function urlOrNull(form: FormData, key: string): string | null {
  const raw = optionalText(form, key, 500);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new ActionError("Links must start with https:// or http://.");
    }
    return url.toString();
  } catch {
    throw new ActionError("That link is not a valid URL.");
  }
}

export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ActionError(result.error.issues[0]?.message ?? "That input could not be validated.");
  }
  return result.data;
}

export async function requireActionViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new ActionError("Sign in with Discord to continue.");
  return viewer;
}

export async function requireActionMember(): Promise<Viewer> {
  const viewer = await requireActionViewer();
  if (!viewer.isMember) throw new ActionError("Join the Atlas Discord server to take part.");
  return viewer;
}

export async function requireActionPermission(permission: Permission): Promise<Viewer> {
  const viewer = await requireActionViewer();
  if (!viewer.isMember || !can(viewer.permissions, permission)) {
    throw new ActionError("Your account does not have permission for that action.");
  }
  return viewer;
}

/** Redirects back with a readable message; never swallows the failure. */
export function fail(path: string, message: string): never {
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}error=${encodeURIComponent(message.slice(0, 240))}`);
}

export function done(path: string, message: string): never {
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}notice=${encodeURIComponent(message.slice(0, 240))}`);
}

/** Reads a form date as UTC. `datetime-local` sends no timezone, so we pin it. */
export function utcDate(form: FormData, key: string, required = false): Date | null {
  const raw = text(form, key, 40);
  if (!raw) {
    if (required) throw new ActionError("A date and time are required.");
    return null;
  }
  const value = raw.includes("T") ? raw : `${raw}T00:00`;
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
    ? value
    : value.length === 16
      ? `${value}:00Z`
      : `${value}Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) throw new ActionError("That date could not be read.");
  return parsed;
}

/**
 * Runs an action and finishes with a redirect carrying its message. Expected
 * failures become a readable notice; unexpected ones are logged and reported.
 */
export async function run(path: string, fn: () => Promise<string>): Promise<never> {
  let message: string;
  try {
    message = await fn();
  } catch (error) {
    if (error instanceof ActionError) fail(path, error.message);
    console.error("[action]", error);
    fail(path, "Something went wrong. Please try again.");
  }
  return done(path, message);
}

export function checkbox(form: FormData, key: string): boolean {
  return form.get(key) !== null;
}
