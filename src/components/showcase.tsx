import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { TimeLeft } from "@/components/time-left";
import { formatDayMonth, formatTime, pluralize, safeUrl, titleCase, truncate } from "@/lib/format";
import { registrationState, type EventRow } from "@/lib/events";
import type { TournamentRow } from "@/lib/tournaments/service";
import type { HackathonRow } from "@/lib/hackathons";
import type { ProjectRow } from "@/lib/projects";
import { Avatar } from "@/components/avatar";

function dateParts(date: Date): { day: string; month: string } {
  return {
    day: String(date.getUTCDate()).padStart(2, "0"),
    month: date.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }).toUpperCase(),
  };
}

function eventState(event: EventRow): { label: string; tone: "open" | "soon" | "closed" | "live" } {
  if (event.status === "cancelled") return { label: "Cancelled", tone: "closed" };
  if (event.status === "completed" || event.starts_at.getTime() < Date.now()) {
    return { label: "Finished", tone: "closed" };
  }
  if (event.status === "live") return { label: "Live now", tone: "live" };
  const state = registrationState(event);
  if (state === "full") return { label: "Waitlist", tone: "soon" };
  if (state === "open") return { label: "Registration open", tone: "open" };
  if (state === "closes_soon") return { label: "Closing soon", tone: "soon" };
  return { label: "Registration closed", tone: "closed" };
}

export function EventCard({ event }: { event: EventRow }) {
  const date = dateParts(event.starts_at);
  const state = eventState(event);
  const registered = event.registered_count ?? 0;
  const future = event.starts_at.getTime() > Date.now();

  return (
    <Link className="event-item" href={`/events/${event.slug}`}>
      <span className="event-date" aria-hidden="true">
        <strong>{date.day}</strong>
        <span>{date.month}</span>
      </span>
      <span className="event-main">
        <span className="event-name">{event.title}</span>
        {event.summary ? <span className="event-sub">{truncate(event.summary, 130)}</span> : null}
        <span className="event-meta">
          {formatDayMonth(event.starts_at)} · {formatTime(event.starts_at)} UTC · {event.location}
          {event.capacity
            ? ` · ${registered}/${event.capacity} places`
            : ` · ${pluralize(registered, "person", "people")} going`}
        </span>
      </span>
      <span className="event-side">
        <span className={`status status-${state.tone}`}>{state.label}</span>
        {future ? <TimeLeft to={event.starts_at.toISOString()} prefix="Starts in" /> : null}
      </span>
    </Link>
  );
}

export function TournamentCard({ tournament }: { tournament: TournamentRow }) {
  const entries = tournament.entry_count ?? 0;
  const closed = tournament.status === "completed" || tournament.status === "cancelled";
  const live = tournament.status === "live" || tournament.status === "seeded";
  const open = tournament.status === "registration";

  return (
    <Link className="event-item" href={`/tournaments/${tournament.slug}`}>
      <span className="item-icon item-icon-compete" aria-hidden="true">
        <Icon name="trophy" size={17} />
      </span>
      <span className="event-main">
        <span className="event-name">{tournament.title}</span>
        <span className="event-sub">
          {tournament.game} · {titleCase(tournament.format.replace(/_/g, " "))} ·{" "}
          {tournament.participation === "team" ? `Teams of ${tournament.team_size}` : "Solo"}
        </span>
        <span className="event-meta">
          {entries}
          {tournament.max_participants ? `/${tournament.max_participants}` : ""} entrants
          {tournament.registration_closes_at && !closed
            ? ` · Closes ${formatDayMonth(tournament.registration_closes_at)}`
            : tournament.starts_at
              ? ` · ${formatDayMonth(tournament.starts_at)}`
              : ""}
        </span>
      </span>
      <span className="event-side">
        <span className={`status ${closed ? "status-closed" : live ? "status-live" : open ? "status-open" : ""}`}>
          {closed ? "Completed" : live ? "In progress" : open ? "Registration open" : titleCase(tournament.status)}
        </span>
        {!closed && tournament.registration_closes_at ? (
          <TimeLeft to={tournament.registration_closes_at.toISOString()} prefix="Closes in" />
        ) : null}
      </span>
    </Link>
  );
}

export function HackathonCard({ hackathon }: { hackathon: HackathonRow }) {
  const deadline = hackathon.submission_deadline ?? hackathon.registration_closes_at;
  const closed = hackathon.status === "completed" || hackathon.status === "cancelled";
  const live = hackathon.status === "active" || hackathon.status === "judging";

  return (
    <Link className="event-item" href={`/hackathons/${hackathon.slug}`}>
      <span className="item-icon item-icon-hack" aria-hidden="true">
        <Icon name="spark" size={17} />
      </span>
      <span className="event-main">
        <span className="event-name">{hackathon.title}</span>
        <span className="event-sub">
          {hackathon.theme ?? "Open build"} · Teams up to {hackathon.max_team_size}
        </span>
        <span className="event-meta">
          {pluralize(hackathon.submission_count ?? 0, "submission")}
          {deadline ? ` · Deadline ${formatDayMonth(deadline)}` : ""}
        </span>
      </span>
      <span className="event-side">
        <span className={`status ${closed ? "status-closed" : live ? "status-live" : "status-open"}`}>
          {closed ? "Completed" : live ? "In progress" : titleCase(hackathon.status)}
        </span>
        {deadline && !closed ? <TimeLeft to={deadline.toISOString()} prefix="Deadline in" /> : null}
      </span>
    </Link>
  );
}

/**
 * A project is shown as a shelf card: cover, stage, name, line, stack, maker.
 * Featured projects carry a flag, so the list reads as a showcase and not a
 * table of rows.
 */
export function ProjectCard({ project }: { project: ProjectRow }) {
  const image = safeUrl(project.image_url);
  return (
    <Link className="project-card" href={`/workshop/${project.slug}`}>
      <span className="project-cover">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="project-cover-img"
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="project-cover-art" aria-hidden="true">
            <Icon name="layers" size={26} />
          </span>
        )}
        {project.featured ? <span className="project-flag">Featured</span> : null}
        <span className="project-stage">
          {titleCase(project.dev_status.replace(/_/g, " "))}
        </span>
      </span>
      <span className="project-body">
        <span className="project-kicker">{titleCase(project.category)}</span>
        <span className="project-name">{project.title}</span>
        <span className="project-line">{truncate(project.tagline, 110)}</span>
        {project.technologies.length > 0 ? (
          <span className="project-tech">
            {project.technologies.slice(0, 3).map((tech) => (
              <span className="tech" key={tech}>
                {tech}
              </span>
            ))}
          </span>
        ) : null}
        <span className="project-by">
          <Avatar
            discordId={project.creator_discord_id}
            hash={project.creator_avatar ?? null}
            name={project.creator_name ?? "Member"}
            size={20}
          />
          <span>{project.creator_name}</span>
        </span>
      </span>
    </Link>
  );
}

export function SectionIcon({ name, tone }: { name: IconName; tone: "events" | "compete" | "hack" | "workshop" }) {
  return (
    <span className={`item-icon item-icon-${tone}`} aria-hidden="true">
      <Icon name={name} size={17} />
    </span>
  );
}
