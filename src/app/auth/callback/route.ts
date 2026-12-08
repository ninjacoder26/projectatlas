import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyValue } from "@/lib/auth/crypto";
import { exchangeCode, fetchCurrentUser } from "@/lib/auth/discord";
import { createSession } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { upsertDiscordMember } from "@/lib/members";
import { bootstrapOwner, verifyMembership } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const env = getEnv();
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const denied = url.searchParams.get("error");
  const store = await cookies();
  const signedState = store.get("atlashub_oauth_state")?.value;
  store.delete("atlashub_oauth_state");

  if (denied) {
    return NextResponse.redirect(new URL("/login?error=access-denied", env.publicUrl));
  }
  if (!code || !state) {
    return NextResponse.redirect(new URL("/login?error=missing-code", env.publicUrl));
  }

  const stateValue = verifyValue(signedState, env.sessionSecret);
  if (!stateValue) {
    return NextResponse.redirect(new URL("/login?error=expired-state", env.publicUrl));
  }
  const separator = stateValue.lastIndexOf(":");
  const cookieState = stateValue.slice(0, separator);
  const nextPath = stateValue.slice(separator + 1);
  if (cookieState !== state) {
    return NextResponse.redirect(new URL("/login?error=state-mismatch", env.publicUrl));
  }

  const tokens = await exchangeCode(code);
  if (!tokens) {
    return NextResponse.redirect(new URL("/login?error=token-exchange", env.publicUrl));
  }
  const user = await fetchCurrentUser(tokens.accessToken);
  if (!user) {
    return NextResponse.redirect(new URL("/login?error=profile", env.publicUrl));
  }

  await upsertDiscordMember(user);
  // Owner IDs are applied before membership so an owner is never locked out
  // of the platform by a Discord API hiccup.
  await bootstrapOwner(user.id);
  await verifyMembership(user.id).catch((error) => {
    console.error("[auth] membership check failed", error);
  });
  await createSession(user.id);

  const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  return NextResponse.redirect(new URL(safeNext, env.publicUrl));
}
