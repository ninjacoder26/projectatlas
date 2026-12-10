import Link from "next/link";
import { listAnnouncements } from "@/lib/dispatch";
import { listEvents } from "@/lib/events";
import { listHackathons } from "@/lib/hackathons";
import { listProjects } from "@/lib/projects";
import { listTournaments } from "@/lib/tournaments/service";
import { getSettings } from "@/lib/settings";
import { formatDayMonth, formatTime, pluralize, titleCase, truncate } from "@/lib/format";
import { ActionLink, Section } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";

type AgendaItem = {
  key: string;
  href: string;
  title: string;
  meta: string;
  date: Date;
  side: string;
};

const PILLARS: Array<{
  href: string;
  icon: IconName;
  title: string;
  text: string;
  tone: "events" | "tournaments" | "workshop" | "dispatch";
}> = [
  {
    href: "/events",
    icon: "calendar",
    title: "Events",
    text: "Game nights and meetups.",
    tone: "events",
  },
  {
    href: "/compete",
    icon: "trophy",
    title: "Compete",
    text: "Brackets and hackathons.",
    tone: "tournaments",
  },
  {
    href: "/workshop",
    icon: "layers",
    title: "Workshop",
    text: "Projects from members.",
    tone: "workshop",
  },
  {
    href: "/dispatch",
    icon: "book",
    title: "Dispatch",
    text: "Updates from the team.",
    tone: "dispatch",
  },
];

export default async function HomePage() {
  const [settings, announcements, events, tournaments, projectRows, hackathons] = await Promise.all([
    getSettings(),
    listAnnouncements({ limit: 2 }),
    listEvents({ limit: 4 }),
    listTournaments({ limit: 3 }),
    // One read for both the featured and the newest projects: featured sorts first.
    listProjects({ statuses: ["approved"], limit: 6 }),
    listHackathons({ limit: 2 }),
  ]);

  const featured = projectRows.filter((project) => project.featured).slice(0, 3);
  const projects = featured.length > 0 ? featured : projectRows.slice(0, 3);
  const openHackathons = hackathons.filter((item) =>
    ["registration", "active", "judging"].includes(item.status),
  );

  const agenda: AgendaItem[] = [
    ...events.map((event) => ({
      key: `event-${event.id}`,
      href: `/events/${event.slug}`,
      title: event.title,
      meta: `${titleCase(event.kind)} · ${event.location}`,
      date: event.starts_at,
      side:
        event.status === "registration_open"
          ? "Registration open"
          : titleCase(event.status.replace(/_/g, " ")),
    })),
    ...tournaments.map((tournament) => ({
      key: `tournament-${tournament.id}`,
      href: `/tournaments/${tournament.slug}`,
      title: tournament.title,
      meta: `${tournament.game} · ${tournament.entry_count ?? 0}/${
        tournament.max_participants ?? "∞"
      } entrants`,
      date: tournament.registration_closes_at ?? tournament.starts_at,
      side:
        tournament.status === "registration"
          ? "Registration open"
          : tournament.status === "completed"
            ? "Completed"
            : "In progress",
    })),
    ...openHackathons.map((hackathon) => ({
      key: `hackathon-${hackathon.id}`,
      href: `/hackathons/${hackathon.slug}`,
      title: hackathon.title,
      meta: `Hackathon · ${pluralize(hackathon.submission_count ?? 0, "submission")}`,
      date: hackathon.submission_deadline ?? hackathon.registration_closes_at ?? null,
      side: hackathon.submission_deadline ? "Entries close" : titleCase(hackathon.status),
    })),
  ]
    .filter((item): item is AgendaItem => item.date instanceof Date)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 5);

  const panelRows = agenda.slice(0, 3);
  const showAgenda = agenda.length > 0;
  const showDispatch = announcements.length > 0;
  const showWorkshop = projects.length > 0;
  const hasContent = showAgenda || showDispatch || showWorkshop;
  const columnCount = Number(showAgenda) + Number(showDispatch);

  return (
    <div className="page home">
      <section className="hero">
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-inner shell">
          <div className="hero-copy">
            <div className="eyebrow">Project Atlas</div>
            <h1 className="hero-title">
              The Atlas community, <em>outside chat</em>.
            </h1>
            <p className="hero-lede">
              Events with sign-ups, tournaments with brackets, hackathons with deadlines, and the
              workshop where members post what they are building.
            </p>
            <div className="hero-actions">
              {settings.community_discord_url ? (
                <a
                  className="btn btn-primary"
                  href={settings.community_discord_url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Join the Discord
                  <Icon name="arrow-up-right" size={15} />
                </a>
              ) : null}
              <ActionLink
                href={showAgenda ? "#whats-on" : "/events"}
                variant={settings.community_discord_url ? "secondary" : "primary"}
              >
                {showAgenda ? "See what's on" : "Browse events"}
              </ActionLink>
            </div>
            <div className="hero-meta">
              <span>
                <Icon name="check" size={13} /> Verified through Discord
              </span>
              <span>
                <Icon name="clock" size={13} /> All times in UTC
              </span>
            </div>

          </div>

          <aside className="hero-panel" aria-label="What is happening in Atlas">
            <div className="hp-head">
              <span className="hp-label">
                <span className="live-dot" />
                {showAgenda ? "Next up" : "Atlas One"}
              </span>
              <span className="hp-title">This week</span>
            </div>
            <div className="hp-list">
              {panelRows.length > 0 ? (
                panelRows.map((row) => (
                  <Link className="hp-row" href={row.href} key={row.key}>
                    <span className="hp-when">
                      {formatDayMonth(row.date)}
                      <br />
                      {formatTime(row.date)}
                    </span>
                    <span className="hp-main">
                      <span className="hp-name">{row.title}</span>
                      <span className="hp-meta">{row.meta}</span>
                    </span>
                  </Link>
                ))
              ) : (
                <div className="hp-empty">
                  Nothing is scheduled yet. New events are announced in Dispatch first.
                </div>
              )}
            </div>
            <div className="hp-foot">
              <span>{showAgenda ? pluralize(agenda.length, "item") : "Atlas One"}</span>
              <Link href="/events">
                Full calendar <Icon name="arrow-right" size={12} />
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <div className="shell">
        <div className="pillars">
          {PILLARS.map((pillar) => (
            <Link className={`pillar pillar-${pillar.tone}`} href={pillar.href} key={pillar.href}>
              <span className="pillar-icon">
                <Icon name={pillar.icon} size={15} />
              </span>
              <span className="pillar-title">{pillar.title}</span>
              <span className="pillar-text">{pillar.text}</span>
            </Link>
          ))}
        </div>

        {hasContent ? (
          <div className={`home-body${columnCount < 2 ? " single" : ""}`}>
            {showAgenda ? (
              <div className="home-col">
                <Section
                  title="What's on"
                  href="/events"
                  linkLabel="All events"
                  id="whats-on"
                  className="reveal"
                >
                  <div className="rows stagger">
                    {agenda.map((item) => (
                      <Link className="row" href={item.href} key={item.key}>
                        <div className="row-when">
                          {formatDayMonth(item.date)}
                          <br />
                          {formatTime(item.date)} UTC
                        </div>
                        <div>
                          <div className="row-title">{item.title}</div>
                          <div className="row-sub">{item.meta}</div>
                        </div>
                        <div className="row-side">{item.side}</div>
                      </Link>
                    ))}
                  </div>
                </Section>
              </div>
            ) : null}

            {showDispatch ? (
              <div className="home-col">
                <Section
                  title="Latest from Dispatch"
                  href="/dispatch"
                  linkLabel="All posts"
                  className="reveal"
                >
                  <div className="rows stagger">
                    {announcements.map((item) => (
                      <Link className="row" href={`/dispatch/${item.slug}`} key={item.id}>
                        <div className="row-when">
                          {item.published_at ? formatDayMonth(item.published_at) : "Draft"}
                          <br />
                          <span className="faint">{titleCase(item.category)}</span>
                        </div>
                        <div>
                          <div className="row-title">{item.title}</div>
                          {item.summary ? (
                            <div className="row-sub">{truncate(item.summary, 120)}</div>
                          ) : null}
                        </div>
                        <div className="row-side">{item.author_name}</div>
                      </Link>
                    ))}
                  </div>
                </Section>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="home-quiet">
            <div>
              <strong>Nothing published yet.</strong>
              <p className="hint" style={{ marginTop: 4 }}>
                The first event, tournament or project will show up here.
              </p>
            </div>
            <div className="cluster">
              <Link className="btn btn-sm" href="/events">
                Events
              </Link>
              <Link className="btn btn-sm" href="/dispatch">
                Dispatch
              </Link>
              <Link className="btn btn-sm" href="/workshop">
                Workshop
              </Link>
            </div>
          </div>
        )}

        {showWorkshop ? (
          <Section
            title="New in the Workshop"
            href="/workshop"
            linkLabel="All projects"
            className="reveal"
          >
            <div className="rows stagger">
              {projects.map((project) => (
                <Link className="row row-2col" href={`/workshop/${project.slug}`} key={project.id}>
                  <div>
                    <div className="row-title">{project.title}</div>
                    <div className="row-sub">{project.tagline}</div>
                    {project.technologies.length > 0 ? (
                      <div className="chips" style={{ marginTop: 9 }}>
                        {project.technologies.slice(0, 4).map((tech) => (
                          <span className="chip" key={tech}>
                            {tech}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="row-side">{project.creator_name}</div>
                </Link>
              ))}
            </div>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
