import "server-only";

import { getEnv } from "@/lib/env";
import { safeEqual } from "@/lib/auth/crypto";

/**
 * Every Iris-facing endpoint checks this before doing anything. A missing
 * token fails closed: with no configured secret, nothing is accepted.
 */
export function verifyIrisRequest(request: Request): boolean {
  const env = getEnv();
  if (!env.irisToken) return false;
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 && safeEqual(token, env.irisToken);
}

export function verifyCronRequest(request: Request): boolean {
  const env = getEnv();
  if (!env.cronSecret) return false;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  const queryToken = new URL(request.url).searchParams.get("secret") ?? "";
  if (token && safeEqual(token, env.cronSecret)) return true;
  return queryToken.length > 0 && safeEqual(queryToken, env.cronSecret);
}

export function unauthorized(): Response {
  return Response.json({ ok: false, error: "Unauthorized." }, { status: 401 });
}
