import { NextResponse } from "next/server";
import { unauthorized, verifyIrisRequest } from "@/lib/iris-auth";
import { queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Connectivity probe used by the Iris bridge and the admin Iris panel. */
export async function GET(request: Request) {
  if (!verifyIrisRequest(request)) return unauthorized();
  const row = await queryOne<{ now: Date }>(`select now()`);
  return NextResponse.json({
    ok: true,
    service: "atlashub",
    time: row?.now?.toISOString() ?? new Date().toISOString(),
  });
}
