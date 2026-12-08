import { NextResponse } from "next/server";
import { unauthorized, verifyCronRequest } from "@/lib/iris-auth";
import { drainIrisDeliveries } from "@/lib/iris";

export const dynamic = "force-dynamic";

/**
 * Drains the Discord outbox. Call from Vercel Cron (or any scheduler) with
 * `Authorization: Bearer $CRON_SECRET`. Idempotent: deliveries are claimed
 * atomically, so overlapping runs are safe.
 */
export async function GET(request: Request) {
  if (!verifyCronRequest(request)) return unauthorized();
  const result = await drainIrisDeliveries(20);
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(request: Request) {
  return GET(request);
}
