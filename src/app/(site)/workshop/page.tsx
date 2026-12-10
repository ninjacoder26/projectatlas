import Link from "next/link";
import type { Metadata } from "next";
import { listProjects, PROJECT_CATEGORIES, type ProjectCategory } from "@/lib/projects";
import { listResources, RESOURCE_CATEGORIES } from "@/lib/resources";
import { getEnv } from "@/lib/env";
import { getViewer } from "@/lib/auth/viewer";
import { ProjectCard } from "@/components/showcase";
import { EmptyState, ExploreMore, PageHeader, Section } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { titleCase } from "@/lib/format";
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
  const [projects, viewer, resources, settings] = await Promise.all([
    listProjects({ category, limit: 60 }),
    getViewer(),
    listResources(),
    getSettings(),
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
        eyebrow="Workshop"
        title="Projects from members"
        description="Games, tools, bots and experiments. Browse the shelf, or add your own work."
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
        <EmptyState
          title={category ? `No ${category} projects yet` : "No projects yet"}
          icon="layers"
          action={
            canSubmit ? (
              <Link className="btn btn-primary" href="/workshop/new">
                Submit the first project
              </Link>
            ) : (
              <Link className="btn" href="/login?next=/workshop/new">
                Sign in to submit
              </Link>
            )
          }
        >
          Members post what they are working on, at any stage. Approved projects appear here with a
          short description and links.
        </EmptyState>
      ) : (
        <div className="project-list">
          {projects.map((project) => (
            <ProjectCard project={project} key={project.id} />
          ))}
        </div>
      )}

      <Section title="Resources" id="resources">
        {resourceGroups.length === 0 ? (
          <EmptyState
            title="No resources saved yet"
            icon="book"
            action={
              <a
                className="btn btn-sm"
                href={settings.community_discord_url || "https://discord.com"}
                target="_blank"
                rel="noreferrer noopener"
              >
                Open Discord
              </a>
            }
          >
            Guides and tools appear here once the team adds them. Until then, ask the
            community on Discord.
          </EmptyState>
        ) : (
          <div className="stack" style={{ gap: 30 }}>
            {resourceGroups.map((group) => (
              <div key={group.category}>
                <div className="section-head">
                  <h3>{titleCase(group.category === "discord" ? "In Discord" : group.category)}</h3>
                  <span className="more">{group.items.length}</span>
                </div>
                <p className="hint" style={{ marginTop: -8, marginBottom: 12 }}>
                  {RESOURCE_DESCRIPTIONS[group.category]}
                </p>
                <div className="rows">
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
                              <summary className="meta" style={{ cursor: "pointer" }}>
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

      <ExploreMore current="/workshop" />
    </div>
  );
}
