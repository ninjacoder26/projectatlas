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
import { Avatar, DefinitionList, Notice, StatusText } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { Icon } from "@/components/icons";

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
  const stage = titleCase(project.dev_status.replace(/_/g, " "));
  const category = titleCase(project.category);

  return (
    <div className="shell page page-workshop">
      <BackLink href="/workshop" label="Workshop" />
      <div className="split split-project">
        <div>
          <article className="sheet project-sheet">
            <div className={image ? "project-hero" : "project-hero is-empty"}>
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="project-hero-img" src={image} alt={`${project.title} preview`} />
              ) : (
                <span className="project-hero-art" aria-hidden="true">
                  <Icon name="layers" size={30} />
                </span>
              )}
            </div>

            <header className="detail-head">
              <div className="eyebrow">
                {category} · {stage}
                {project.featured ? " · Featured" : ""}
              </div>
              <h1 className="detail-title">{project.title}</h1>
              <p className="detail-lede">{project.tagline}</p>
              <div className="detail-meta">
                <span className="person">
                  <Avatar
                    discordId={project.creator_discord_id}
                    hash={project.creator_avatar ?? null}
                    name={project.creator_name ?? "Member"}
                    size={24}
                  />
                  <span>{project.creator_name}</span>
                </span>
                <span className="faint">·</span>
                <span className="meta">
                  {project.approved_at
                    ? `Published ${formatFullDate(project.approved_at)}`
                    : "Not published yet"}
                </span>
                {project.status !== "approved" ? (
                  <StatusText>{titleCase(project.status)}</StatusText>
                ) : null}
              </div>
            </header>

            <Notice notice={messages.notice} error={messages.error} />

            {project.status === "rejected" && project.moderator_note && isCreator ? (
              <div className="panel" style={{ marginTop: 20 }}>
                <div className="panel-head">
                  <h3>Review note</h3>
                </div>
                <p className="meta" style={{ margin: 0 }}>{project.moderator_note}</p>
              </div>
            ) : null}

            <Markdown text={project.description} />
          </article>
        </div>

        <aside className="detail-aside">
          <div className="panel">
            <div className="panel-head">
              <h3>Project sheet</h3>
              <StatusText>{stage}</StatusText>
            </div>
            <DefinitionList
              items={[
                { term: "Stage", value: stage },
                { term: "Category", value: category },
                { term: "Updated", value: formatFullDate(project.updated_at) },
                { term: "Added", value: formatFullDate(project.created_at) },
              ]}
            />
            {project.technologies.length > 0 ? (
              <>
                <span className="label" style={{ display: "block", margin: "16px 0 8px" }}>
                  Built with
                </span>
                <div className="chips">
                  {project.technologies.map((tech) => (
                    <span className="chip" key={tech}>
                      {tech}
                    </span>
                  ))}
                </div>
              </>
            ) : null}
          </div>

          {repo || demo || isCreator || isReviewer ? (
            <div className="panel">
              <div className="panel-head">
                <h3>Links</h3>
              </div>
              <div className="stack stack-sm">
                {demo ? (
                  <a className="btn btn-primary btn-block" href={demo} target="_blank" rel="noreferrer noopener">
                    Try the demo ↗
                  </a>
                ) : null}
                {repo ? (
                  <a className="btn btn-block" href={repo} target="_blank" rel="noreferrer noopener">
                    Open repository ↗
                  </a>
                ) : null}
                {isCreator || isReviewer ? (
                  <Link className="btn btn-block" href={`/workshop/${project.slug}/edit`}>
                    Edit project
                  </Link>
                ) : null}
              </div>
              <p className="hint" style={{ marginTop: 12 }}>
                Links open in a new tab.
              </p>
            </div>
          ) : null}

          {contributors.length > 0 ? (
            <div className="panel">
              <div className="panel-head">
                <h3>Contributors</h3>
                <span className="more">{contributors.length}</span>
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
            <details className="report-box">
              <summary>Report this project</summary>
              <form action={reportProjectAction} className="form" style={{ marginTop: 12 }}>
                <input type="hidden" name="slug" value={project.slug} />
                <label className="field">
                  <span>What is the problem?</span>
                  <input className="input" name="reason" maxLength={200} required />
                </label>
                <label className="field">
                  <span>Details (optional)</span>
                  <textarea
                    className="textarea"
                    name="details"
                    maxLength={2000}
                    style={{ minHeight: 90 }}
                  />
                </label>
                <div className="form-foot">
                  <SubmitButton className="btn btn-sm">Send report</SubmitButton>
                </div>
              </form>
            </details>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
