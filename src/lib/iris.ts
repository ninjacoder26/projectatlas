import "server-only";

import { getEnv } from "@/lib/env";
import { execute, query } from "@/lib/db";
import { getSettings, type Settings } from "@/lib/settings";

/**
 * Transport for the Iris bridge.
 *
 * Atlas One never talks to Discord directly: it writes an outbox row, and the
 * bridge (IrisBot/atlas.py) posts it. Rows are claimed atomically so a retry
 * or a second request cannot post the same item twice.
 */

export const DELIVERY_KINDS = [
  "announcement",
  "event",
  "event_schedule",
  "tournament",
  "bracket",
  "match_result",
  "hackathon",
  "results",
] as const;
export type DeliveryKind = (typeof DELIVERY_KINDS)[number];

export type DeliveryPayload = {
  title: string;
  summary?: string | null;
  url?: string | null;
  fields?: Array<{ label: string; value: string }>;
  footer?: string | null;
  channelId?: string | null;
};

export type IrisDeliveryRow = {
  id: string;
  kind: DeliveryKind;
  entity_type: string;
  entity_id: string;
  idempotency_key: string;
  payload: DeliveryPayload;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  last_error: string | null;
  discord_channel_id: string | null;
  discord_message_id: string | null;
  created_at: Date;
  sent_at: Date | null;
};

const MAX_ATTEMPTS = 4;
/** The bridge answers health checks in milliseconds; 8s is already generous. */
const BRIDGE_TIMEOUT_MS = 8_000;

function channelFor(kind: DeliveryKind, settings: Settings): string | null {
  switch (kind) {
    case "announcement":
      return settings.iris_dispatch_channel_id || null;
    case "event":
    case "event_schedule":
      return settings.iris_events_channel_id || null;
    case "hackathon":
      return settings.iris_events_channel_id || settings.iris_tournaments_channel_id || null;
    case "match_result":
      if (!settings.iris_match_results_enabled) return null;
      return settings.iris_tournaments_channel_id || null;
    default:
      return settings.iris_tournaments_channel_id || null;
  }
}

export function irisUsable(): boolean {
  const env = getEnv();
  return Boolean(env.irisBridgeUrl && env.irisToken);
}

/**
 * Queues a Discord mirror of Atlas content.
 *
 * `source: "iris"` is accepted and deliberately ignored: content that came
 * from Discord is never sent back to Discord. That is the loop guard.
 */
export async function enqueueIrisDelivery(input: {
  kind: DeliveryKind;
  entityType: string;
  entityId: string;
  idempotencyKey: string;
  payload: DeliveryPayload;
  source?: "hub" | "iris";
}): Promise<string | null> {
  if (input.source === "iris") return null;
  const settings = await getSettings();
  if (!settings.iris_enabled) return null;

  const channelId = channelFor(input.kind, settings);
  const status = channelId ? "pending" : "skipped";
  const lastError = channelId
    ? null
    : "No Discord channel is configured for this kind of post. Set it in Admin → Iris.";
  const rows = await query<{ id: string }>(
    `insert into iris_deliveries
       (kind, entity_type, entity_id, idempotency_key, payload, status, last_error, discord_channel_id)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     on conflict (idempotency_key) do nothing
     returning id`,
    [
      input.kind,
      input.entityType,
      input.entityId,
      input.idempotencyKey,
      JSON.stringify({ ...input.payload, channelId }),
      status,
      lastError,
      channelId,
    ],
  );
  return rows[0]?.id ?? null;
}

async function logIrisEvent(
  direction: "inbound" | "outbound",
  operation: string,
  ok: boolean,
  statusCode: number | null,
  detail: string | null,
): Promise<void> {
  await execute(
    `insert into iris_events (direction, operation, ok, status_code, detail)
     values ($1, $2, $3, $4, $5)`,
    [direction, operation, ok, statusCode, detail?.slice(0, 500) ?? null],
  ).catch((error) => console.error("[iris] could not record the integration log", error));
}

async function postDelivery(row: IrisDeliveryRow): Promise<{
  ok: boolean;
  messageId?: string;
  channelId?: string;
  error?: string;
}> {
  const env = getEnv();
  if (!env.irisBridgeUrl || !env.irisToken) {
    return { ok: false, error: "The Iris bridge is not configured on this deployment." };
  }
  const channelId = row.discord_channel_id ?? row.payload.channelId ?? null;
  if (!channelId) {
    return { ok: false, error: "No Discord channel is configured for this delivery." };
  }
  try {
    const response = await fetch(`${env.irisBridgeUrl}/v1/deliver`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.irisToken}`,
      },
      body: JSON.stringify({
        deliveryId: row.id,
        kind: row.kind,
        channelId,
        payload: row.payload,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(BRIDGE_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as
      | { ok?: boolean; messageId?: string; channelId?: string; error?: string }
      | null;
    if (!response.ok || !body?.ok) {
      return {
        ok: false,
        error: body?.error ?? `Iris bridge responded with ${response.status}.`,
      };
    }
    return { ok: true, messageId: body.messageId, channelId: body.channelId ?? channelId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The Iris bridge could not be reached.";
    return { ok: false, error: message };
  }
}

/** Sends queued deliveries. Safe to call concurrently and from cron. */
export async function drainIrisDeliveries(limit = 5): Promise<{
  sent: number;
  failed: number;
  skipped: number;
}> {
  if (!irisUsable()) return { sent: 0, failed: 0, skipped: 0 };
  const claimed = await query<IrisDeliveryRow>(
    `update iris_deliveries
     set status = 'sending', claimed_at = now(), attempts = attempts + 1
     where id in (
       select id from iris_deliveries
       where status in ('pending', 'failed') and attempts < $2
       order by created_at
       limit $1
       for update skip locked
     )
     returning id, kind, entity_type, entity_id, idempotency_key, payload, status, attempts,
       last_error, discord_channel_id, discord_message_id, created_at, sent_at`,
    [limit, MAX_ATTEMPTS],
  );
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of claimed) {
    const result = await postDelivery(row);
    if (result.ok) {
      sent += 1;
      await execute(
        `update iris_deliveries
         set status = 'sent', sent_at = now(), discord_message_id = $2,
             discord_channel_id = $3, last_error = null
         where id = $1`,
        [row.id, result.messageId ?? null, result.channelId ?? null],
      );
      await logIrisEvent("outbound", `deliver:${row.kind}`, true, 200, result.messageId ?? null);
    } else {
      failed += 1;
      const exhausted = row.attempts >= MAX_ATTEMPTS;
      if (!exhausted) skipped += 0;
      await execute(
        `update iris_deliveries
         set status = $2, last_error = $3
         where id = $1`,
        [row.id, exhausted ? "failed" : "pending", result.error ?? "Unknown error"],
      );
      await logIrisEvent("outbound", `deliver:${row.kind}`, false, null, result.error ?? null);
    }
  }
  return { sent, failed, skipped };
}

export async function retryIrisDelivery(id: string): Promise<void> {
  await execute(
    `update iris_deliveries set status = 'pending', attempts = 0, last_error = null, claimed_at = null
     where id = $1`,
    [id],
  );
  await drainIrisDeliveries(3);
}

export async function listIrisDeliveries(limit = 25): Promise<IrisDeliveryRow[]> {
  return query<IrisDeliveryRow>(
    `select id, kind, entity_type, entity_id, idempotency_key, payload, status, attempts,
       last_error, discord_channel_id, discord_message_id, created_at, sent_at
     from iris_deliveries order by created_at desc limit $1`,
    [limit],
  );
}

export async function countPendingDeliveries(): Promise<number> {
  const rows = await query<{ count: string }>(
    `select count(*)::text as count from iris_deliveries where status in ('pending', 'failed')`,
  );
  return Number(rows[0]?.count ?? 0);
}

export async function irisHealth(): Promise<{ reachable: boolean; detail: string }> {
  const env = getEnv();
  if (!env.irisBridgeUrl || !env.irisToken) {
    return { reachable: false, detail: "The Iris bridge URL or token is not configured." };
  }
  try {
    const response = await fetch(`${env.irisBridgeUrl}/health`, {
      headers: { authorization: `Bearer ${env.irisToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(BRIDGE_TIMEOUT_MS),
    });
    if (!response.ok) return { reachable: false, detail: `Bridge responded with ${response.status}.` };
    const body = (await response.json()) as { ok?: boolean; guilds?: number };
    return { reachable: Boolean(body.ok), detail: "Iris bridge is online." };
  } catch (error) {
    return {
      reachable: false,
      detail: error instanceof Error ? error.message : "The Iris bridge could not be reached.",
    };
  }
}

export type AskResult =
  | { ok: true; answer: string; model: string | null }
  | { ok: false; error: string };

/** Asks the running Iris for an answer grounded in real Atlas content. */
export async function askIris(input: {
  question: string;
  context: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<AskResult> {
  const env = getEnv();
  if (!env.irisBridgeUrl || !env.irisToken) {
    return { ok: false, error: "The Iris bridge is not configured on this deployment." };
  }
  try {
    const response = await fetch(`${env.irisBridgeUrl}/v1/ask`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.irisToken}`,
      },
      body: JSON.stringify({
        question: input.question,
        context: input.context,
        history: input.history.slice(-8),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(BRIDGE_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as
      | { ok?: boolean; answer?: string; model?: string; error?: string }
      | null;
    if (!response.ok || !body?.ok || !body.answer) {
      await logIrisEvent("outbound", "ask", false, response.status, body?.error ?? null);
      return { ok: false, error: body?.error ?? "Iris could not answer that." };
    }
    await logIrisEvent("outbound", "ask", true, response.status, null);
    return { ok: true, answer: body.answer, model: body.model ?? null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Iris is unreachable.";
    await logIrisEvent("outbound", "ask", false, null, message);
    return { ok: false, error: message };
  }
}

export type IrisIntegrationEvent = {
  id: string;
  direction: "inbound" | "outbound";
  operation: string;
  ok: boolean;
  status_code: number | null;
  detail: string | null;
  created_at: Date;
};

export async function listIrisEvents(limit = 20): Promise<IrisIntegrationEvent[]> {
  return query<IrisIntegrationEvent>(
    `select id::text, direction, operation, ok, status_code, detail, created_at
     from iris_events order by created_at desc limit $1`,
    [limit],
  );
}

export { logIrisEvent };
