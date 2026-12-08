import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { askIris, irisUsable } from "@/lib/iris";
import {
  buildAtlasSnapshot,
  offlineAnswer,
  snapshotAsPrompt,
  snapshotSources,
} from "@/lib/iris-context";

export const dynamic = "force-dynamic";

/** Small in-memory limiter; serverless instances are short-lived by design. */
const buckets = new Map<string, number[]>();
const LIMIT = 10;
const WINDOW_MS = 60_000;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= LIMIT) {
    buckets.set(key, recent);
    return true;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 2000) buckets.clear();
  return false;
}

export async function POST(request: Request) {
  const env = getEnv();
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(env.publicUrl).host) {
        return NextResponse.json({ ok: false, error: "Cross-origin request refused." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ ok: false, error: "Bad origin." }, { status: 400 });
    }
  }
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { ok: false, error: "Too many questions in a short time. Give it a minute." },
      { status: 429 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Expected JSON." }, { status: 400 });
  }
  const body = payload as { question?: unknown; history?: unknown };
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 2 || question.length > 500) {
    return NextResponse.json(
      { ok: false, error: "Ask a question between 2 and 500 characters." },
      { status: 400 },
    );
  }
  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  if (Array.isArray(body.history)) {
    for (const entry of body.history.slice(-8)) {
      if (
        entry &&
        typeof entry === "object" &&
        ((entry as { role?: unknown }).role === "user" ||
          (entry as { role?: unknown }).role === "assistant") &&
        typeof (entry as { content?: unknown }).content === "string"
      ) {
        history.push({
          role: (entry as { role: "user" | "assistant" }).role,
          content: (entry as { content: string }).content.slice(0, 1200),
        });
      }
    }
  }

  const snapshot = await buildAtlasSnapshot();

  if (irisUsable()) {
    const result = await askIris({
      question,
      context: snapshotAsPrompt(snapshot),
      history,
    });
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        mode: "iris",
        answer: result.answer,
        sources: snapshotSources(question, snapshot),
      });
    }
  }

  const fallback = offlineAnswer(question, snapshot);
  return NextResponse.json({
    ok: true,
    mode: "offline",
    answer: fallback.answer,
    sources: fallback.sources,
  });
}
