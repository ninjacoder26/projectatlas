import Link from "next/link";
import type { Metadata } from "next";
import { requireViewerPage } from "@/lib/auth/viewer";
import { getSettings } from "@/lib/settings";
import { query } from "@/lib/db";
import {
  listNotificationPreferences,
  listNotifications,
  NOTIFICATION_KIND_LABELS,
  type NotificationKind,
} from "@/lib/notifications";
import { memberProjectsForReview, projectsForMember } from "@/lib/projects";
import { getMemberRolesLabel } from "@/lib/account";
import {
  readAllNotifications,
  readNotification,
  updateNotifications,
  updateProfile,
} from "@/lib/actions/account";
import { signOut } from "@/lib/actions/auth";
import { displayName, formatDate, formatDateTime, titleCase } from "@/lib/format";
import { SubmitButton } from "@/components/submit-button";
import { Avatar, Notice, PageHeader, StatusText } from "@/components/ui";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const viewer = await requireViewerPage("/account");
  const messages = await searchParams;
  const member = viewer.member;
  const [settings, notifications, preferences, myProjects, drafts, events, tournaments, roleLabel] =
    await Promise.all([
      getSettings(),
      listNotifications(member.discord_id, 30),
      listNotificationPreferences(member.discord_id),
      projectsForMember(member.discord_id),
      memberProjectsForReview(member.discord_id),
      query<{ title: string; slug: string; starts_at: Date; status: string }>(
        `select e.title, e.slug, e.starts_at, r.status
         from event_registrations r join events e on e.id = r.event_id
         where r.discord_id = $1 and r.status in ('registered', 'waitlisted')
           and e.starts_at >= now() - interval '1 day'
         order by e.starts_at limit 8`,
        [member.discord_id],
      ),
      query<{ title: string; slug: string; status: string }>(
        `select t.title, t.slug, e.status
         from tournament_entries e join tournaments t on t.id = e.tournament_id
         where e.discord_id = $1 and e.status in ('registered', 'checked_in')
         order by t.created_at desc limit 8`,
        [member.discord_id],
      ),
      getMemberRolesLabel(member.discord_id),
    ]);

  return (
    <div className="shell page page-account">
      <PageHeader
        icon="users"
        eyebrow="Account"
        title={displayName(member)}
        description="Your profile, notifications and sign-ups."
        actions={
          <form action={signOut}>
            <SubmitButton className="btn" pendingLabel="Signing out…">
              Sign out
            </SubmitButton>
          </form>
        }
      />
      <Notice notice={messages.notice} error={messages.error} />

      <div className="cluster" style={{ marginBottom: 30 }}>
        <Avatar discordId={member.discord_id} hash={member.avatar_hash} name={displayName(member)} size={44} />
        <div>
          <p style={{ margin: 0 }}>@{member.username}</p>
          <p className="hint" style={{ margin: 0 }}>
            {viewer.isMember ? "Verified Atlas member" : "Not a member of the Atlas server"}
            {roleLabel ? ` · ${roleLabel}` : ""}
          </p>
        </div>
        <div className="grow" />
        {member.membership_state === "member" ? (
          <Link className="btn btn-sm" href={`/members/${member.username}`}>
            View public profile
          </Link>
        ) : null}
      </div>

      {!viewer.isMember ? (
        <div className="panel" style={{ marginBottom: 32 }}>
          <div className="panel-head">
            <h3>Membership</h3>
            <StatusText>Not verified</StatusText>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            Signing in with Discord does not make you an Atlas member. Join the Discord server, then
            reload this page to verify. Member-only actions unlock automatically.
          </p>
          {settings.community_discord_url ? (
            <a
              className="btn btn-primary"
              style={{ marginTop: 14 }}
              href={settings.community_discord_url}
              target="_blank"
              rel="noreferrer noopener"
            >
              Join the Discord
            </a>
          ) : null}
        </div>
      ) : null}

      <div className="split">
        <div>
          <section>
            <div className="section-head">
              <h2>Profile</h2>
              <span className="more">Visible to members</span>
            </div>
            <form action={updateProfile} className="form">
              <label className="field">
                <span>Headline</span>
                <input
                  className="input"
                  name="headline"
                  maxLength={120}
                  defaultValue={member.headline ?? ""}
                  placeholder="Game developer, level designer, toolmaker…"
                />
              </label>
              <label className="field">
                <span>About</span>
                <textarea
                  className="textarea"
                  name="bio"
                  maxLength={2000}
                  defaultValue={member.bio ?? ""}
                  placeholder="What you work on and what you are into."
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Location</span>
                  <input className="input" name="location" maxLength={80} defaultValue={member.location ?? ""} />
                </label>
                <label className="field">
                  <span>Website</span>
                  <input
                    className="input"
                    name="website_url"
                    type="url"
                    defaultValue={member.website_url ?? ""}
                    placeholder="https://"
                  />
                </label>
                <label className="field">
                  <span>Skills</span>
                  <input
                    className="input"
                    name="skills"
                    defaultValue={member.skills.join(", ")}
                    placeholder="Godot, Rust, sound design"
                  />
                </label>
                <label className="field">
                  <span>Interests</span>
                  <input
                    className="input"
                    name="interests"
                    defaultValue={member.interests.join(", ")}
                    placeholder="Tactical shooters, roguelikes, tooling"
                  />
                </label>
              </div>
              <label className="check">
                <input type="checkbox" name="show_discord" defaultChecked={member.show_discord} />
                <span>Show my Discord name on my public profile</span>
              </label>
              <div className="form-foot">
                <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
              </div>
            </form>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>Upcoming</h2>
              <span className="more">{events.length + tournaments.length}</span>
            </div>
            {events.length === 0 && tournaments.length === 0 ? (
              <p className="hint">
                You have not registered for anything. <Link href="/events">Browse events</Link>.
              </p>
            ) : (
              <div className="rows">
                {events.map((event) => (
                  <Link className="row-plain" href={`/events/${event.slug}`} key={event.slug}>
                    <span>
                      {event.title} <span className="faint">· {formatDateTime(event.starts_at)} UTC</span>
                    </span>
                    <span className="status">{titleCase(event.status)}</span>
                  </Link>
                ))}
                {tournaments.map((tournament) => (
                  <Link className="row-plain" href={`/tournaments/${tournament.slug}`} key={tournament.slug}>
                    <span>{tournament.title}</span>
                    <span className="status">{titleCase(tournament.status)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="section">
            <div className="section-head">
              <h2>Your projects</h2>
              <Link className="more" href="/workshop/new">
                New project →
              </Link>
            </div>
            {myProjects.length === 0 && drafts.length === 0 ? (
              <p className="hint">Nothing published yet. The Workshop is open to your work in progress.</p>
            ) : (
              <div className="rows">
                {[...drafts, ...myProjects].map((project) => (
                  <div className="row-plain" key={project.id}>
                    <Link href={`/workshop/${project.slug}`}>
                      {project.title} <span className="faint">· {titleCase(project.status)}</span>
                    </Link>
                    <Link className="status" href={`/workshop/${project.slug}/edit`}>
                      Edit
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="stack stack-lg">
          <section>
            <div className="section-head">
              <h2>Notifications</h2>
              <form action={readAllNotifications}>
                <SubmitButton className="btn btn-sm btn-quiet" pendingLabel="…">
                  Mark all read
                </SubmitButton>
              </form>
            </div>
            {notifications.length === 0 ? (
              <p className="hint">Nothing yet. Registrations, results and announcements appear here.</p>
            ) : (
              <div className="rows" style={{ borderTop: 0 }}>
                {notifications.map((notification) => (
                  <div
                    className="row-plain"
                    key={notification.id}
                    style={{ alignItems: "flex-start", padding: "12px 0" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ color: notification.read_at ? "var(--text-muted)" : "var(--text)" }}>
                        {notification.href ? (
                          <Link href={notification.href}>{notification.title}</Link>
                        ) : (
                          notification.title
                        )}
                      </div>
                      {notification.body ? (
                        <div className="row-sub" style={{ marginTop: 2 }}>{notification.body}</div>
                      ) : null}
                      <div className="hint" style={{ marginTop: 4 }}>
                        {NOTIFICATION_KIND_LABELS[notification.kind]} · {formatDate(notification.created_at)}
                      </div>
                    </div>
                    {!notification.read_at ? (
                      <form action={readNotification}>
                        <input type="hidden" name="id" value={notification.id} />
                        <SubmitButton className="btn btn-sm btn-quiet" pendingLabel="…">
                          Read
                        </SubmitButton>
                      </form>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="section-head">
              <h2>What reaches you</h2>
            </div>
            <form action={updateNotifications} className="form" style={{ gap: 10 }}>
              {preferences.map((preference) => (
                <label className="check" key={preference.kind}>
                  <input
                    type="checkbox"
                    name={`kind_${preference.kind}`}
                    defaultChecked={preference.in_app}
                  />
                  <span>{NOTIFICATION_KIND_LABELS[preference.kind as NotificationKind]}</span>
                </label>
              ))}
              <div className="form-foot">
                <SubmitButton className="btn btn-sm" pendingLabel="Saving…">
                  Save preferences
                </SubmitButton>
              </div>
            </form>
            <p className="hint" style={{ marginTop: 10 }}>
              Important announcements and results are also posted in Discord by Iris.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
