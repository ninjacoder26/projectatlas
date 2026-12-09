import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listAudit } from "@/lib/audit";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Audit log · Admin" };

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>;
}) {
  await requirePermissionPage("audit.view");
  const params = await searchParams;
  const offset = Math.max(0, Number(params.offset) || 0);
  const entries = await listAudit(60, offset);

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Audit log</h1>
          <p>
            Privileged operations — role changes, moderation decisions, publishing, bracket generation
            and match results — with who did what.
          </p>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState title="No activity recorded yet">
          Role changes, publishing and match results appear here as staff use the panel.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="num">{formatDateTime(entry.created_at)}</td>
                  <td>{entry.actor_name}</td>
                  <td className="num">{entry.action}</td>
                  <td className="num">
                    {entry.target_type ? `${entry.target_type}:${entry.target_id ?? ""}` : "—"}
                  </td>
                  <td>{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="cluster" style={{ marginTop: 20, justifyContent: "flex-end" }}>
        {offset > 0 ? (
          <Link className="btn btn-sm" href={`/admin/audit?offset=${Math.max(0, offset - 60)}`}>
            ← Newer
          </Link>
        ) : null}
        {entries.length === 60 ? (
          <Link className="btn btn-sm" href={`/admin/audit?offset=${offset + 60}`}>
            Older →
          </Link>
        ) : null}
      </div>
    </div>
  );
}
