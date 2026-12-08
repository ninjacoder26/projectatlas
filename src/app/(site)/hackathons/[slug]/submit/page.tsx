import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getHackathonBySlug, myHackathonTeam, mySubmission } from "@/lib/hackathons";
import { listProjects } from "@/lib/projects";
import { requireMemberPage } from "@/lib/auth/viewer";
import { saveSubmissionAction } from "@/lib/actions/hackathons";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata: Metadata = { title: "Submit to hackathon" };

export default async function SubmitPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireMemberPage(`/hackathons/${slug}/submit`);
  const hackathon = await getHackathonBySlug(slug);
  if (!hackathon) notFound();
  const [team, submission, projects] = await Promise.all([
    myHackathonTeam(hackathon.id, viewer.member.discord_id),
    mySubmission(hackathon.id, viewer.member.discord_id),
    listProjects({ statuses: ["approved"], creator: viewer.member.discord_id, limit: 20 }),
  ]);
  if (!team) notFound();

  const closed =
    hackathon.submission_deadline !== null && hackathon.submission_deadline.getTime() <= Date.now();

  return (
    <div className="shell page page-hackathons">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <Link href={`/hackathons/${hackathon.slug}`} className="meta" style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
          ← {hackathon.title}
        </Link>
        <PageHeader
          title={submission ? "Edit submission" : "Submit your project"}
          description={`Submitting as ${team.name}. Title, short explanation, link — that's what judges read.`}
        />
        {closed && hackathon.status !== "completed" && hackathon.status !== "judging" ? (
          <p className="notice notice-error">The submission deadline has passed.</p>
        ) : null}
        <form action={saveSubmissionAction} className="form">
          <input type="hidden" name="slug" value={hackathon.slug} />
          <label className="field">
            <span>Submission title</span>
            <input className="input" name="title" defaultValue={submission?.title} maxLength={140} required />
          </label>
          <label className="field">
            <span>What did you build?</span>
            <textarea
              className="textarea textarea-tall"
              name="summary"
              defaultValue={submission?.summary}
              maxLength={4000}
              required
              placeholder="The idea, what works, what you learned, what is unfinished."
            />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Repository URL</span>
              <input className="input" name="repo_url" type="url" defaultValue={submission?.repo_url ?? ""} />
            </label>
            <label className="field">
              <span>Demo URL</span>
              <input className="input" name="demo_url" type="url" defaultValue={submission?.demo_url ?? ""} />
            </label>
          </div>
          {projects.length > 0 ? (
            <label className="field">
              <span>Link a Workshop project (optional)</span>
              <select className="select" name="project_id" defaultValue={submission?.project_id ?? ""}>
                <option value="">No linked project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </select>
              <span className="hint">Linking adds the project page as part of your submission.</span>
            </label>
          ) : null}
          <div className="form-foot">
            <SubmitButton pendingLabel="Submitting…" name="submit" value="true">
              Submit for judging
            </SubmitButton>
            <SubmitButton
              className="btn btn-quiet"
              pendingLabel="Saving…"
              name="submit"
              value=""
            >
              Save draft
            </SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
