import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listHackathons } from "@/lib/hackathons";
import { createHackathonAction } from "@/lib/actions/hackathons";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Hackathons · Admin" };

export default async function AdminHackathonsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("hackathons.manage");
  const messages = await searchParams;
  const hackathons = await listHackathons({ includeDrafts: true, limit: 40 });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Hackathons</h1>
          <p>
            Build sprints with registration, teams, submissions and judging. Published results notify
            participants and are mirrored to Discord once.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>All hackathons</h2>
            <span className="more">{hackathons.length}</span>
          </div>
          {hackathons.length === 0 ? (
            <p className="hint">No hackathons yet.</p>
          ) : (
            <div className="rows" style={{ borderTop: 0 }}>
              {hackathons.map((hackathon) => (
                <div className="row-plain" key={hackathon.id}>
                  <span style={{ minWidth: 0 }}>
                    <Link href={`/admin/hackathons/${hackathon.id}`}>{hackathon.title}</Link>
                    <br />
                    <span className="hint">
                      {titleCase(hackathon.status)} · {hackathon.submission_count ?? 0} submissions ·{" "}
                      {hackathon.theme ?? "no theme"}
                    </span>
                  </span>
                  <Link className="row-action" href={`/admin/hackathons/${hackathon.id}`}>
                    Manage
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>New hackathon</h2>
          </div>
          <form action={createHackathonAction} className="form">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" maxLength={140} required />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Theme</span>
                <input className="input" name="theme" maxLength={120} placeholder="Tools for communities" />
              </label>
              <label className="field">
                <span>Max team size</span>
                <input className="input" type="number" name="max_team_size" min={1} max={12} defaultValue={4} />
              </label>
              <label className="field">
                <span>Registration opens (UTC)</span>
                <input className="input" type="datetime-local" name="registration_opens_at" />
              </label>
              <label className="field">
                <span>Registration closes (UTC)</span>
                <input className="input" type="datetime-local" name="registration_closes_at" />
              </label>
              <label className="field">
                <span>Submissions close (UTC)</span>
                <input className="input" type="datetime-local" name="submission_deadline" />
              </label>
              <label className="field">
                <span>Judging starts (UTC)</span>
                <input className="input" type="datetime-local" name="judging_starts_at" />
              </label>
              <label className="field">
                <span>Results (UTC)</span>
                <input className="input" type="datetime-local" name="results_at" />
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue="draft">
                  <option value="draft">Draft</option>
                  <option value="registration">Registration</option>
                  <option value="active">Active</option>
                  <option value="judging">Judging</option>
                  <option value="completed">Completed</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Summary</span>
              <input className="input" name="summary" maxLength={300} />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea className="textarea" name="description" placeholder="Markdown supported" />
            </label>
            <label className="field">
              <span>Rules</span>
              <textarea className="textarea" name="rules" style={{ minHeight: 100 }} />
            </label>
            <label className="field">
              <span>Prizes</span>
              <input className="input" name="prizes" maxLength={2000} />
            </label>
            <label className="field">
              <span>Judging criteria</span>
              <textarea
                className="textarea"
                name="judging_criteria"
                style={{ minHeight: 90 }}
                placeholder={"Innovation:10\nExecution:20\nDesign:10"}
              />
              <span className="hint">One per line as `label:maximum points`. Leave empty for a single 0–100 score.</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Creating…">Create hackathon</SubmitButton>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
