import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { getHackathonById, listSubmissions } from "@/lib/hackathons";
import {
  publishHackathonResultsAction,
  reviewSubmissionAction,
  scoreSubmissionAction,
  updateHackathonAction,
} from "@/lib/actions/hackathons";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { datetimeLocal, formatDateTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Hackathon · Admin" };

export default async function AdminHackathonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("hackathons.manage");
  const [{ id }, messages] = await Promise.all([params, searchParams]);
  const hackathon = await getHackathonById(id);
  if (!hackathon) notFound();
  const submissions = await listSubmissions(hackathon.id, { includeDrafts: true });
  const criteriaText = hackathon.judging_criteria
    .map((criterion) => `${criterion.label}:${criterion.max}`)
    .join("\n");

  return (
    <div>
      <BackLink href="/admin/hackathons" label="Hackathons" />
      <div className="admin-head" style={{ marginTop: 10 }}>
        <div>
          <h1>{hackathon.title}</h1>
          <p>
            {titleCase(hackathon.status)} · {submissions.length} submissions ·{" "}
            {hackathon.submission_deadline
              ? `deadline ${formatDateTime(hackathon.submission_deadline)} UTC`
              : "no deadline"}
          </p>
        </div>
        <div className="head-actions">
          <Link className="btn btn-sm" href={`/hackathons/${hackathon.slug}`}>
            Public page
          </Link>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <section>
        <div className="section-head">
          <h2>Settings</h2>
        </div>
        <form action={updateHackathonAction} className="form">
          <input type="hidden" name="id" value={hackathon.id} />
          <div className="form-grid">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" defaultValue={hackathon.title} required />
            </label>
            <label className="field">
              <span>Theme</span>
              <input className="input" name="theme" defaultValue={hackathon.theme ?? ""} />
            </label>
            <label className="field">
              <span>Status</span>
              <select className="select" name="status" defaultValue={hackathon.status}>
                {["draft", "registration", "active", "judging", "completed", "cancelled"].map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Max team size</span>
              <input className="input" type="number" name="max_team_size" min={1} max={12} defaultValue={hackathon.max_team_size} />
            </label>
            <label className="field">
              <span>Registration opens</span>
              <input className="input" type="datetime-local" name="registration_opens_at" defaultValue={datetimeLocal(hackathon.registration_opens_at)} />
            </label>
            <label className="field">
              <span>Registration closes</span>
              <input className="input" type="datetime-local" name="registration_closes_at" defaultValue={datetimeLocal(hackathon.registration_closes_at)} />
            </label>
            <label className="field">
              <span>Submissions close</span>
              <input className="input" type="datetime-local" name="submission_deadline" defaultValue={datetimeLocal(hackathon.submission_deadline)} />
            </label>
            <label className="field">
              <span>Judging starts</span>
              <input className="input" type="datetime-local" name="judging_starts_at" defaultValue={datetimeLocal(hackathon.judging_starts_at)} />
            </label>
            <label className="field">
              <span>Results</span>
              <input className="input" type="datetime-local" name="results_at" defaultValue={datetimeLocal(hackathon.results_at)} />
            </label>
          </div>
          <label className="field">
            <span>Summary</span>
            <input className="input" name="summary" defaultValue={hackathon.summary ?? ""} maxLength={300} />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea className="textarea" name="description" defaultValue={hackathon.description ?? ""} />
          </label>
          <label className="field">
            <span>Rules</span>
            <textarea className="textarea" name="rules" defaultValue={hackathon.rules ?? ""} />
          </label>
          <label className="field">
            <span>Prizes</span>
            <input className="input" name="prizes" defaultValue={hackathon.prizes ?? ""} />
          </label>
          <label className="field">
            <span>Judging criteria</span>
            <textarea className="textarea" name="judging_criteria" defaultValue={criteriaText} style={{ minHeight: 90 }} />
          </label>
          <div className="form-foot">
            <SubmitButton pendingLabel="Saving…">Save hackathon</SubmitButton>
            <SubmitButton
              className="btn"
              pendingLabel="Publishing…"
              name="publish_results"
              value="true"
              formAction={publishHackathonResultsAction}
            >
              Publish results
            </SubmitButton>
          </div>
        </form>
      </section>

      <section className="admin-section">
        <div className="section-head">
          <h2>Submissions</h2>
          <span className="more">{submissions.length}</span>
        </div>
        {submissions.length === 0 ? (
          <p className="hint">No submissions yet.</p>
        ) : (
          <div className="stack" style={{ gap: 14 }}>
            {submissions.map((submission) => (
              <div className="panel" key={submission.id}>
                <div className="panel-head">
                  <div>
                    <h3>{submission.title}</h3>
                    <p className="hint" style={{ margin: "4px 0 0" }}>
                      {submission.team_name ?? "Solo"} · {titleCase(submission.status.replace(/_/g, " "))} ·{" "}
                      {submission.average_score !== null && submission.average_score !== undefined
                        ? `average ${submission.average_score}`
                        : "not scored"}
                    </p>
                  </div>
                  <span className="mono faint">
                    {submission.score_count ?? 0} judge{(submission.score_count ?? 0) === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="meta" style={{ marginTop: 0 }}>{submission.summary}</p>
                <div className="chips">
                  {submission.repo_url ? (
                    <a className="chip" href={submission.repo_url} target="_blank" rel="noreferrer noopener">
                      Repository ↗
                    </a>
                  ) : null}
                  {submission.demo_url ? (
                    <a className="chip" href={submission.demo_url} target="_blank" rel="noreferrer noopener">
                      Demo ↗
                    </a>
                  ) : null}
                </div>

                <div className="admin-grid" style={{ marginTop: 18, gap: 22 }}>
                  <form action={scoreSubmissionAction} className="form" style={{ gap: 10 }}>
                    <input type="hidden" name="hackathon_id" value={hackathon.id} />
                    <input type="hidden" name="submission_id" value={submission.id} />
                    {hackathon.judging_criteria.length === 0 ? (
                      <label className="field">
                        <span>Score (0–100)</span>
                        <input className="input" type="number" name="overall" min={0} max={100} step="0.5" required />
                      </label>
                    ) : (
                      <div className="form-grid">
                        {hackathon.judging_criteria.map((criterion) => (
                          <label className="field" key={criterion.key}>
                            <span>
                              {criterion.label} (0–{criterion.max})
                            </span>
                            <input
                              className="input"
                              type="number"
                              name={`criterion_${criterion.key}`}
                              min={0}
                              max={criterion.max}
                              step="0.5"
                              required
                            />
                          </label>
                        ))}
                      </div>
                    )}
                    <label className="field">
                      <span>Judge notes</span>
                      <input className="input" name="notes" maxLength={1000} />
                    </label>
                    <div className="form-foot">
                      <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
                        Save score
                      </SubmitButton>
                    </div>
                  </form>

                  <form action={reviewSubmissionAction} className="form" style={{ gap: 10 }}>
                    <input type="hidden" name="hackathon_id" value={hackathon.id} />
                    <input type="hidden" name="submission_id" value={submission.id} />
                    <label className="field">
                      <span>Review status</span>
                      <select className="select" name="status" defaultValue={submission.status}>
                        <option value="under_review">Under review</option>
                        <option value="finalist">Finalist</option>
                        <option value="winner">Winner</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>Note to the team</span>
                      <input className="input" name="note" maxLength={1000} defaultValue={submission.review_note ?? ""} />
                    </label>
                    <div className="form-foot">
                      <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
                        Update review
                      </SubmitButton>
                    </div>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
