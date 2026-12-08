import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Stateless signed values (OAuth state, dev login hand-off) and opaque session
 * tokens. Session tokens are random; only their SHA-256 hash is stored, so a
 * database leak does not expose usable cookies.
 */

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHmac("sha256", "atlashub-session-token").update(token).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function signValue(value: string, secret: string, ttlSeconds: number): string {
  const payload = Buffer.from(
    JSON.stringify({ value, exp: Math.floor(Date.now() / 1000) + ttlSeconds }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyValue(signed: string | undefined | null, secret: string): string | null {
  if (!signed) return null;
  const [payload, signature] = signed.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  if (!safeEqual(signature, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      value?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.value !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp * 1000 < Date.now()) return null;
    return parsed.value;
  } catch {
    return null;
  }
}
