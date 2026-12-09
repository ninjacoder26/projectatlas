import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listProjects, type ProjectStatus } from "@/lib/projects";
import { featureProjectAction, reviewProjectAction } from "@/lib/actions/admin/content";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, Notice } from "@/components/ui";
import { FilterNav } from "@/components/filter-nav";
import { relativeTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Workshop · Admin" };

const TABS: Array<{ key: ProjectStatus; label: string }> = [
  { key: "submitted", label: "Waiting" },
  { key: "approved", label: "Published" },
  { key: "rejected", label: "Rejected" },
  { key: "archived", label: "Archived" },
];

export default async function AdminProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; notice?: string; error?: string }>;
}) {
  await requirePermissionPage("projects.review");
  const params = await searchParams;
  const status = TABS.some((tab) => tab.key === params.status)
    ? (params.status as ProjectStatus)
    : "submitted";
  const projects = await listProjects({ statuses: [status], limit: 60 });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Workshop review</h1>
          <p>
            Approve what belongs in the showcase, reject with a reason, and feature the strongest work
            on the home page.
          </p>
        </div>
      </div>
      <Notice notice={params.notice} error={params.error} />

      <FilterNav
        label="Filter projects by status"
        activeHref={`/admin/projects?status=${status}`}
        links={TABS.map((tab) => ({
          href: `/admin/projects?status=${tab.key}`,
          label: tab.label,
        }))}
      />

      {projects.length === 0 ? (
        <EmptyState title="Nothing in this list">
          Projects appear here when a member submits one. The Workshop page shows what is published.
        </EmptyState>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {projects.map((project) => (
            <div className="panel" key={project.id}>
              <div className="panel-head">
                <div>
                  <h3>
                    <Link href={`/workshop/${project.slug}`}>{project.title}</Link>
                  </h3>
                  <p className="hint" style={{ margin: "4px 0 0" }}>
                    {project.creator_name} · submitted {relativeTime(project.submitted_at ?? project.created_at)} ·{" "}
                    {titleCase(project.category)} · {titleCase(project.dev_status.replace(/_/g, " "))}
                  </p>
                </div>
                <span className="mono faint">{project.featured ? "Featured" : ""}</span>
              </div>
              <p className="meta" style={{ marginTop: 0 }}>{project.tagline}</p>
              <p className="hint" style={{ marginTop: 8 }}>{project.description.slice(0, 320)}</p>
              <div className="chips" style={{ marginTop: 10 }}>
                {project.technologies.map((tech) => (
                  <span className="chip" key={tech}>{tech}</span>
                ))}
                {project.repo_url ? (
                  <a className="chip" href={project.repo_url} target="_blank" rel="noreferrer noopener">
                    Repository ↗
                  </a>
                ) : null}
                {project.demo_url ? (
                  <a className="chip" href={project.demo_url} target="_blank" rel="noreferrer noopener">
                    Demo ↗
                  </a>
                ) : null}
              </div>

              <div className="admin-grid" style={{ marginTop: 16, gap: 20 }}>
                <form action={reviewProjectAction} className="form" style={{ gap: 10 }}>
                  <input type="hidden" name="id" value={project.id} />
                  <label className="field">
                    <span>Decision</span>
                    <select className="select" name="decision" defaultValue={status === "approved" ? "archived" : "approved"}>
                      <option value="approved">Approve and publish</option>
                      <option value="rejected">Reject</option>
                      <option value="archived">Archive</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Note to the creator</span>
                    <input className="input" name="note" maxLength={1000} defaultValue={project.moderator_note ?? ""} />
                  </label>
                  <div className="form-foot">
                    <SubmitButton className="btn btn-sm btn-primary" pendingLabel="Saving…">
                      Apply
                    </SubmitButton>
                  </div>
                </form>

                {project.status === "approved" ? (
                  <form action={featureProjectAction} className="form" style={{ gap: 10 }}>
                    <input type="hidden" name="id" value={project.id} />
                    <label className="check">
                      <input type="checkbox" name="featured" defaultChecked={project.featured} />
                      <span>Feature on the home page</span>
                    </label>
                    <div className="form-foot">
                      <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
                        Save feature
                      </SubmitButton>
                    </div>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
