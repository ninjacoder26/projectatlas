import "server-only";

import { query, queryOne } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export type ReportRow = {
  id: string;
  subject_type: "project" | "submission" | "member" | "resource";
  subject_id: string;
  subject_label: string;
  reason: string;
  details: string | null;
  reported_by: string;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  resolution_note: string | null;
  resolved_by: string | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `id, subject_type, subject_id, subject_label, reason, details, reported_by,
  status, resolution_note, resolved_by, created_at, updated_at`;

export async function createReport(input: {
  subjectType: ReportRow["subject_type"];
  subjectId: string;
  subjectLabel: string;
  reason: string;
  details: string | null;
  reportedBy: string;
}): Promise<void> {
  await query(
    `insert into reports (subject_type, subject_id, subject_label, reason, details, reported_by)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      input.subjectType,
      input.subjectId,
      input.subjectLabel,
      input.reason,
      input.details,
      input.reportedBy,
    ],
  );
}

export async function listReports(status: ReportRow["status"] | "all" = "open"): Promise<ReportRow[]> {
  return query<ReportRow>(
    `select ${COLUMNS} from reports
     where ($1::text = 'all' or status = $1)
     order by case status when 'open' then 0 when 'reviewing' then 1 else 2 end, created_at desc`,
    [status],
  );
}

export async function resolveReport(
  id: string,
  status: "reviewing" | "resolved" | "dismissed",
  note: string | null,
  actor: { discordId: string; name: string },
): Promise<void> {
  const row = await queryOne<{ subject_label: string }>(
    `update reports set status = $2, resolution_note = $3, resolved_by = $4
     where id = $1 returning subject_label`,
    [id, status, note, actor.discordId],
  );
  if (!row) throw new Error("That report no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "report.resolve",
    targetType: "report",
    targetId: id,
    summary: `Marked the report on “${row.subject_label}” as ${status}`,
    metadata: { note },
  });
}
