import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listReports } from "@/lib/reports";
import { resolveReportAction } from "@/lib/actions/admin/content";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, Notice } from "@/components/ui";
import { relativeTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Reports · Admin" };

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("reports.resolve");
  const messages = await searchParams;
  const reports = await listReports("all");
  const open = reports.filter((report) => report.status === "open" || report.status === "reviewing");
  const closed = reports.filter((report) => report.status !== "open" && report.status !== "reviewing");

  const renderReport = (report: (typeof reports)[number]) => (
    <div className="panel" key={report.id}>
      <div className="panel-head">
        <div>
          <h3 style={{ fontSize: "var(--text-sm)" }}>{report.subject_label}</h3>
          <p className="hint" style={{ margin: "4px 0 0" }}>
            {titleCase(report.subject_type)} · {report.reason} · {relativeTime(report.created_at)} · reported by{" "}
            <span className="mono">{report.reported_by}</span>
          </p>
        </div>
        <span className="status">{titleCase(report.status)}</span>
      </div>
      {report.details ? <p className="meta" style={{ margin: 0 }}>{report.details}</p> : null}
      {report.resolution_note ? (
        <p className="hint" style={{ marginTop: 8 }}>Resolution: {report.resolution_note}</p>
      ) : null}
      {report.status !== "resolved" && report.status !== "dismissed" ? (
        <form action={resolveReportAction} className="form" style={{ marginTop: 14, gap: 10 }}>
          <input type="hidden" name="id" value={report.id} />
          <div className="form-grid">
            <label className="field">
              <span>Outcome</span>
              <select className="select" name="status" defaultValue="resolved">
                <option value="reviewing">Mark as reviewing</option>
                <option value="resolved">Resolve</option>
                <option value="dismissed">Dismiss</option>
              </select>
            </label>
            <label className="field">
              <span>Note</span>
              <input className="input" name="note" maxLength={1000} />
            </label>
          </div>
          <div className="form-foot">
            <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
              Record decision
            </SubmitButton>
          </div>
        </form>
      ) : null}
      <p className="hint" style={{ marginTop: 10 }}>
        {report.subject_type === "project" ? (
          <Link href="/admin/projects?status=submitted">Review the project</Link>
        ) : report.subject_type === "submission" ? (
          <Link href="/admin/hackathons">Review submissions</Link>
        ) : null}
      </p>
    </div>
  );

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Reports</h1>
          <p>
            Reports come from members; nothing is removed automatically. Each decision is recorded in the
            audit log.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="section-head">
        <h2>Open</h2>
        <span className="more">{open.length}</span>
      </div>
      {open.length === 0 ? (
        <EmptyState title="No open reports">
          Members can report a project from its page. Reports appear here for review.
        </EmptyState>
      ) : (
        <div className="stack" style={{ gap: 12 }}>{open.map(renderReport)}</div>
      )}

      {closed.length > 0 ? (
        <section className="admin-section">
          <div className="section-head">
            <h2>Closed</h2>
            <span className="more">{closed.length}</span>
          </div>
          <div className="stack" style={{ gap: 12 }}>{closed.map(renderReport)}</div>
        </section>
      ) : null}
    </div>
  );
}
