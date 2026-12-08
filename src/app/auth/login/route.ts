import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authorizeUrl } from "@/lib/auth/discord";
import { randomToken, signValue } from "@/lib/auth/crypto";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Starts the Discord OAuth2 authorization-code flow with a signed, short-lived
 * `state` cookie that the callback verifies (CSRF protection).
 */
export async function GET(request: Request) {
  const env = getEnv();
  const url = new URL(request.url);
  const next = url.searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (!env.discordClientId || !env.discordClientSecret || !env.sessionSecret) {
    return NextResponse.redirect(
      new URL("/login?error=discord-not-configured", env.publicUrl),
    );
  }

  const state = randomToken(24);
  const signed = signValue(`${state}:${safeNext}`, env.sessionSecret, 600);
  const store = await cookies();
  store.set("atlashub_oauth_state", signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(authorizeUrl(state));
}
