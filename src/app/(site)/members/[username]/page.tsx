import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getMemberByUsername } from "@/lib/members";
import { projectsForMember } from "@/lib/projects";
import { query } from "@/lib/db";
import { getViewer } from "@/lib/auth/viewer";
import { displayName, formatFullDate, pluralize, safeUrl, titleCase, truncate } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { Avatar, EmptyState, StatLine } from "@/components/ui";
import { BackLink } from "@/components/back-link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const member = await getMemberByUsername(decodeURIComponent(username));
  return { title: member ? displayName(member) : "Member" };
}

export default async function MemberPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  // One wave for the profile owner, the viewer and the settings.
  const [member, viewer, settings] = await Promise.all([
    getMemberByUsername(decodeURIComponent(username)),
    getViewer(),
    getSettings(),
  ]);
  if (!member) notFound();
  const [projects, tournaments, hackathons, events] = await Promise.all([
    projectsForMember(member.discord_id),
    query<{ title: string; slug: string; status: string; game: string }>(
      `select t.title, t.slug, e.status, t.game
       from tournament_entries e join tournaments t on t.id = e.tournament_id
       where e.discord_id = $1 and e.status in ('registered', 'checked_in')
       order by t.created_at desc limit 8`,
      [member.discord_id],
    ),
    query<{ title: string; hackathon: string; hackathon_slug: string; status: string }>(
      `select s.title, h.title as hackathon, h.slug as hackathon_slug, s.status
       from hackathon_submissions s join hackathons h on h.id = s.hackathon_id
       where s.discord_id = $1 and s.status not in ('draft')
       order by s.created_at desc limit 8`,
      [member.discord_id],
    ),
    query<{ count: string }>(
      `select count(*)::text as count from event_registrations r join events e on e.id = r.event_id
       where r.discord_id = $1 and r.status in ('registered', 'attended')`,
      [member.discord_id],
    ),
  ]);
  const isSelf = viewer?.member.discord_id === member.discord_id;
  const website = safeUrl(member.website_url);

  return (
    <div className="shell page page-profile">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <BackLink href="/" label="Atlas One" />
        <div className="profile-head" style={{ marginTop: 14 }}>
          <div className="profile-avatar">
            <Avatar
              discordId={member.discord_id}
              hash={member.avatar_hash}
              name={displayName(member)}
              size={68}
            />
          </div>
          <div className="profile-identity">
            <h1>{displayName(member)}</h1>
            <div className="profile-meta">
              <span>@{member.username}</span>
              <span>{member.membership_state === "member" ? "Atlas member" : "Guest"}</span>
              <span>Joined {formatFullDate(member.created_at)}</span>
            </div>
            {member.headline ? (
              <p className="dim" style={{ marginTop: 12, maxWidth: "52ch" }}>
                {member.headline}
              </p>
            ) : null}
          </div>
          {isSelf ? (
            <div className="profile-actions">
              <Link className="btn btn-sm" href="/account">
                Edit profile
              </Link>
            </div>
          ) : null}
        </div>

        {member.bio ? (
          <p className="dim" style={{ marginTop: 26, maxWidth: "62ch", whiteSpace: "pre-wrap" }}>
            {member.bio}
          </p>
        ) : null}

        {member.skills.length > 0 || member.interests.length > 0 ? (
          <div className="profile-tags">
            {member.skills.length > 0 ? (
              <div>
                <span className="label">Skills</span>
                <div className="chips">
                  {member.skills.map((skill) => (
                    <span className="chip" key={`skill-${skill}`}>
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {member.interests.length > 0 ? (
              <div>
                <span className="label">Interests</span>
                <div className="chips">
                  {member.interests.map((interest) => (
                    <span className="chip" key={`interest-${interest}`}>
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="section" style={{ marginTop: 26 }}>
          <StatLine
            items={[
              { label: "Projects", value: projects.length },
              { label: "Tournaments", value: tournaments.length },
              { label: "Hackathons", value: hackathons.length },
              { label: "Events", value: Number(events[0]?.count ?? 0) },
            ]}
          />
        </div>

        <div className="cluster" style={{ marginTop: 20 }}>
          {website ? (
            <a
              className="btn btn-sm"
              href={website}
              target="_blank"
              rel="noreferrer noopener"
            >
              {website.replace(/^https?:\/\//, "")} ↗
            </a>
          ) : null}
          {member.location ? <span className="meta">{member.location}</span> : null}
        </div>

        <section className="section" style={{ marginTop: 24 }}>
          <div className="section-head">
            <h2>Projects</h2>
            <span className="more">{projects.length}</span>
          </div>
          {projects.length === 0 ? (
            <EmptyState title="No published projects">
              {isSelf
                ? "Submit something from the Workshop and it will appear on your profile."
                : "This member has not published a project yet."}
            </EmptyState>
          ) : (
            <div className="rows">
              {projects.map((project) => (
                <Link className="row row-2col" href={`/workshop/${project.slug}`} key={project.id}>
                  <div>
                    <div className="row-title">{project.title}</div>
                    <div className="row-sub">{truncate(project.tagline, 140)}</div>
                  </div>
                  <div className="row-side">{titleCase(project.dev_status.replace(/_/g, " "))}</div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="section">
          <div className="section-head">
            <h2>Participation</h2>
            <span className="more">
              {pluralize(Number(events[0]?.count ?? 0), "event registration")}
            </span>
          </div>
          <div className="rows" style={{ borderTop: 0 }}>
            {tournaments.map((entry) => (
              <Link className="row-plain" href={`/tournaments/${entry.slug}`} key={`${entry.slug}-${entry.title}`}>
                <span>
                  {entry.title} <span className="faint">· {entry.game}</span>
                </span>
                <span className="status">{titleCase(entry.status)}</span>
              </Link>
            ))}
            {hackathons.map((submission) => (
              <Link
                className="row-plain"
                href={`/hackathons/${submission.hackathon_slug}`}
                key={`${submission.hackathon_slug}-${submission.title}`}
              >
                <span>
                  {submission.title} <span className="faint">· {submission.hackathon}</span>
                </span>
                <span className="status">{titleCase(submission.status.replace(/_/g, " "))}</span>
              </Link>
            ))}
            {tournaments.length === 0 && hackathons.length === 0 ? (
              <p className="hint" style={{ paddingTop: 14 }}>
                No tournament or hackathon participation yet.
              </p>
            ) : null}
          </div>
        </section>

        {isSelf && member.membership_state === "member" ? null : settings.community_discord_url ? (
          <div className="cluster" style={{ marginTop: 24 }}>
            <a
              className="btn btn-sm"
              href={settings.community_discord_url}
              target="_blank"
              rel="noreferrer noopener"
            >
              Join the Atlas Discord ↗
            </a>
            <span className="hint">Take part in events and tournaments.</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
