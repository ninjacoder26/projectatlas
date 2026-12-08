import { NextResponse } from "next/server";
import { unauthorized, verifyIrisRequest } from "@/lib/iris-auth";
import { buildAtlasSnapshot } from "@/lib/iris-context";
import { logIrisEvent } from "@/lib/iris";

export const dynamic = "force-dynamic";

/**
 * Grounded Atlas data for Iris (Discord `/ask` and `/atlas` commands).
 * Published content only. Bearer token, server to server.
 */
export async function GET(request: Request) {
  if (!verifyIrisRequest(request)) return unauthorized();
  try {
    const snapshot = await buildAtlasSnapshot();
    await logIrisEvent("inbound", "context", true, 200, null);
    return NextResponse.json({ ok: true, ...snapshot });
  } catch (error) {
    await logIrisEvent(
      "inbound",
      "context",
      false,
      500,
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json({ ok: false, error: "Could not build the Atlas snapshot." }, { status: 500 });
  }
}
