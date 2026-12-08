import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProjectBySlug, listContributors } from "@/lib/projects";
import { getViewer } from "@/lib/auth/viewer";
import { can } from "@/lib/permissions";
import { reportProjectAction } from "@/lib/actions/projects";
import { formatFullDate, safeUrl, titleCase } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { SubmitButton } from "@/components/submit-button";
import { Avatar, Notice, StatusText } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await getProjectBySlug(slug);
  return { title: project?.title ?? "Project" };
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const [{ slug }, messages] = await Promise.all([params, searchParams]);
  const project = await getProjectBySlug(slug);
  if (!project) notFound();
  const [viewer, contributors] = await Promise.all([getViewer(), listContributors(project.id)]);
  const isCreator = viewer?.member.discord_id === project.creator_discord_id;
  const isReviewer = viewer ? can(viewer.permissions, "projects.review") : false;
  const canView = project.status === "approved" || isCreator || isReviewer;
  if (!canView) notFound();

  const repo = safeUrl(project.repo_url);
  const demo = safeUrl(project.demo_url);
  const image = safeUrl(project.image_url);

  return (
    <div className="shell page page-workshop">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <Link href="/workshop" className="meta" style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
          ← Workshop
        </Link>
        <div className="eyebrow" style={{ marginTop: 26 }}>
          {titleCase(project.category)} · {titleCase(project.dev_status.replace(/_/g, " "))}
          {project.featured ? " · Featured" : ""}
        </div>
        <h1 style={{ marginTop: 12 }}>{project.title}</h1>
        <p className="dim" style={{ marginTop: 12, fontSize: "1.0625rem", maxWidth: "56ch" }}>
          {project.tagline}
        </p>

        <div className="cluster" style={{ marginTop: 22 }}>
          <div className="person">
            <Avatar
              discordId={project.creator_discord_id}
              hash={project.creator_avatar ?? null}
              name={project.creator_name ?? "Member"}
              size={26}
            />
            <span>{project.creator_name}</span>
          </div>
          <span className="faint">·</span>
          <span className="meta">
            {project.approved_at ? `Published ${formatFullDate(project.approved_at)}` : "Not published yet"}
          </span>
          {project.status !== "approved" ? (
            <>
              <span className="faint">·</span>
              <StatusText>{titleCase(project.status)}</StatusText>
            </>
          ) : null}
        </div>

        <Notice notice={messages.notice} error={messages.error} />

        {project.status === "rejected" && project.moderator_note && isCreator ? (
          <div className="panel" style={{ marginTop: 20 }}>
            <div className="panel-head">
              <h3>Review note</h3>
            </div>
            <p className="meta" style={{ margin: 0 }}>{project.moderator_note}</p>
          </div>
        ) : null}

        <div className="chips" style={{ marginTop: 22 }}>
          {project.technologies.map((tech) => (
            <span className="chip" key={tech}>{tech}</span>
          ))}
        </div>

        <div className="cluster" style={{ marginTop: 24 }}>
          {repo ? (
            <a className="btn btn-sm" href={repo} target="_blank" rel="noreferrer noopener">
              Repository ↗
            </a>
          ) : null}
          {demo ? (
            <a className="btn btn-sm" href={demo} target="_blank" rel="noreferrer noopener">
              Try it ↗
            </a>
          ) : null}
          {(isCreator || isReviewer) ? (
            <Link className="btn btn-sm" href={`/workshop/${project.slug}/edit`}>
              Edit project
            </Link>
          ) : null}
        </div>

        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={`${project.title} preview`}
            style={{
              marginTop: 30,
              border: "1px solid var(--line)",
              borderRadius: 3,
              width: "100%",
            }}
          />
        ) : null}

        <div style={{ marginTop: 32 }}>
          <Markdown text={project.description} />
        </div>

        {contributors.length > 0 ? (
          <div style={{ marginTop: 40 }}>
            <div className="section-head">
              <h2>Contributors</h2>
            </div>
            <div className="rows" style={{ borderTop: 0 }}>
              {contributors.map((contributor) => (
                <div className="row-plain" key={contributor.discord_id} style={{ padding: "9px 0" }}>
                  <span className="person">
                    <Avatar
                      discordId={contributor.discord_id}
                      hash={contributor.avatar_hash}
                      name={contributor.global_name ?? contributor.username}
                      size={24}
                    />
                    {contributor.global_name ?? contributor.username}
                  </span>
                  <span className="meta">{titleCase(contributor.role)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {viewer?.isMember && !isCreator ? (
          <details style={{ marginTop: 44 }}>
            <summary className="meta" style={{ cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
              Report this project
            </summary>
            <form action={reportProjectAction} className="form" style={{ marginTop: 16 }}>
              <input type="hidden" name="slug" value={project.slug} />
              <label className="field">
                <span>What is the problem?</span>
                <input className="input" name="reason" maxLength={200} required />
              </label>
              <label className="field">
                <span>Details (optional)</span>
                <textarea className="textarea" name="details" maxLength={2000} style={{ minHeight: 90 }} />
              </label>
              <div className="form-foot">
                <SubmitButton className="btn btn-sm">Send report</SubmitButton>
              </div>
            </form>
          </details>
        ) : null}
      </div>
    </div>
  );
}
