import Link from "next/link";
import type { Metadata } from "next";
import { listProjects, PROJECT_CATEGORIES, type ProjectCategory } from "@/lib/projects";
import { listResources, RESOURCE_CATEGORIES } from "@/lib/resources";
import { getEnv } from "@/lib/env";
import { getViewer } from "@/lib/auth/viewer";
import { EmptyState, PageHeader, Section } from "@/components/ui";
import { titleCase, truncate } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { FilterNav } from "@/components/filter-nav";

export const metadata: Metadata = { title: "Workshop" };

const RESOURCE_DESCRIPTIONS: Record<string, string> = {
  guide: "How to get started, set up tools and take part.",
  reference: "Specifications, rules and material worth keeping open.",
  tool: "Software the community actually uses.",
  recommendation: "Hardware, services and reading the team recommends.",
  discord: "Channels for conversations that belong in Discord.",
};

export default async function WorkshopPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const params = await searchParams;
  const category = PROJECT_CATEGORIES.includes(params.category as ProjectCategory)
    ? (params.category as ProjectCategory)
    : null;
  const [projects, viewer, resources] = await Promise.all([
    listProjects({ category, limit: 60 }),
    getViewer(),
    listResources(),
  ]);
  const canSubmit = viewer?.isMember;
  const guildId = getEnv().discordGuildId;
  const resourceGroups = RESOURCE_CATEGORIES.map((item) => ({
    category: item,
    items: resources.filter((resource) => resource.category === item),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="shell page page-workshop">
      <PageHeader
        icon="layers"
        eyebrow="Atlas Workshop"
        title="Made by members."
        description="Games, tools, bots and experiments — plus guides and references for building your own."
        actions={
          canSubmit ? (
            <Link className="btn btn-primary" href="/workshop/new">
              Submit a project
            </Link>
          ) : (
            <Link className="btn" href="/login?next=/workshop/new">
              Sign in to submit
            </Link>
          )
        }
      />

      <FilterNav
        label="Filter projects by category"
        activeHref={category ? `/workshop?category=${category}` : "/workshop"}
        links={[
          { href: "/workshop", label: "All" },
          ...PROJECT_CATEGORIES.map((item) => ({
            href: `/workshop?category=${item}`,
            label: titleCase(item),
          })),
        ]}
      />

      {projects.length === 0 ? (
        <EmptyState title={category ? `No ${category} projects yet` : "Workshop's quiet"}>
          Approved projects show up here. Members submit from this page.
        </EmptyState>
      ) : (
        <div className="rows projects stagger">
          {projects.map((project) => (
            <Link className="row row-2col" href={`/workshop/${project.slug}`} key={project.id}>
              <div>
                <div className="row-title">
                  {project.featured ? <span style={{ color: "var(--accent)" }}>Featured · </span> : null}
                  {project.title}
                </div>
                <div className="row-sub">{truncate(project.tagline, 140)}</div>
                <div className="chips" style={{ marginTop: 9 }}>
                  <span className="chip">{titleCase(project.category)}</span>
                  <span className="chip">{titleCase(project.dev_status.replace(/_/g, " "))}</span>
                  {project.technologies.slice(0, 3).map((tech) => (
                    <span className="chip" key={tech}>{tech}</span>
                  ))}
                </div>
              </div>
              <div className="row-side">
                {project.creator_name}
                <br />
                <span className="faint">
                  {project.technologies.length > 0 ? `${project.technologies.length} tech` : ""}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Section
        title="Resources"
        id="resources"
        href="/workshop#resources"
        linkLabel={`${resources.length} saved`}
        className="reveal"
      >
        {resourceGroups.length === 0 ? (
          <EmptyState title="Nothing saved yet">
            Guides and tools show up here. Until then, ask in the{" "}
            <a
              className="link-accent"
              href="https://discord.com"
              rel="noreferrer noopener"
              target="_blank"
            >
              Discord server
            </a>
            .
          </EmptyState>
        ) : (
          <div className="stack" style={{ gap: 34 }}>
            {resourceGroups.map((group) => (
              <div key={group.category}>
                <div className="section-head">
                  <h2>{titleCase(group.category === "discord" ? "In Discord" : group.category)}</h2>
                  <span className="more">{group.items.length}</span>
                </div>
                <p className="hint" style={{ marginTop: -10, marginBottom: 14 }}>
                  {RESOURCE_DESCRIPTIONS[group.category]}
                </p>
                <div className="rows stagger">
                  {group.items.map((resource) => {
                    const channelUrl =
                      resource.discord_channel_id && guildId
                        ? `https://discord.com/channels/${guildId}/${resource.discord_channel_id}`
                        : null;
                    const href = resource.url ?? channelUrl;
                    return (
                      <div className="row row-2col" key={resource.id} style={{ alignItems: "baseline" }}>
                        <div>
                          <div className="row-title">
                            {href ? (
                              <a href={href} target="_blank" rel="noreferrer noopener">
                                {resource.title} ↗
                              </a>
                            ) : (
                              resource.title
                            )}
                          </div>
                          <div className="row-sub">{resource.summary}</div>
                          {resource.body ? (
                            <details style={{ marginTop: 10 }}>
                              <summary
                                className="meta"
                                style={{
                                  cursor: "pointer",
                                  fontSize: "var(--text-xs)",
                                  fontFamily: "var(--font-mono)",
                                }}
                              >
                                Read
                              </summary>
                              <div style={{ marginTop: 12 }}>
                                <Markdown text={resource.body} />
                              </div>
                            </details>
                          ) : null}
                        </div>
                        <div className="row-side">{resource.author_name}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
