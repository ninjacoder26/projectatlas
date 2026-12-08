import "server-only";

import { query, queryOne } from "@/lib/db";

export type AuditEntry = {
  id: string;
  actor_discord_id: string | null;
  actor_name: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: Date;
};

export async function recordAudit(input: {
  actorDiscordId: string | null;
  actorName: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await queryOne(
      `insert into audit_log (actor_discord_id, actor_name, action, target_type, target_id, summary, metadata)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)
       returning id`,
      [
        input.actorDiscordId,
        input.actorName.slice(0, 120),
        input.action,
        input.targetType ?? null,
        input.targetId ?? null,
        input.summary.slice(0, 500),
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  } catch (error) {
    // Audit history should never block the action it describes; log loudly instead.
    console.error("[audit] failed to record", input.action, error);
  }
}

export async function listAudit(limit = 80, offset = 0): Promise<AuditEntry[]> {
  return query<AuditEntry>(
    `select id::text, actor_discord_id, actor_name, action, target_type, target_id, summary,
            metadata, created_at
     from audit_log order by created_at desc limit $1 offset $2`,
    [limit, offset],
  );
}
