import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  getEventBySlug,
  myEventRegistrationForSession,
  registrationState,
  type EventRow,
} from "@/lib/events";
import { sessionIdHash } from "@/lib/auth/session";
import { cancelEventRegistrationAction, registerForEventAction } from "@/lib/actions/participation";
import { getViewer } from "@/lib/auth/viewer";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { formatDateTime, titleCase } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { SubmitButton } from "@/components/submit-button";
import { DefinitionList, Notice, StatusText } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { TimeLeft } from "@/components/time-left";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  return { title: event?.title ?? "Event" };
}

function stateLabel(event: EventRow): { text: string; tone: "open" | "closed" | "default" } {
  const state = registrationState(event);
  if (state === "open") return { text: "Registration open", tone: "open" };
  if (state === "closes_soon") return { text: "Registration closes soon", tone: "open" };
  if (state === "full") return { text: "Event full — waitlist", tone: "default" };
  if (state === "ended") return { text: titleCase(event.status.replace(/_/g, " ")), tone: "closed" };
  return { text: "Registration closed", tone: "closed" };
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const [{ slug }, messages] = await Promise.all([params, searchParams]);
  // The cookie alone identifies this person, so the event, the viewer, the
  // settings and the registration all leave in one wave.
  const sessionHash = await sessionIdHash();
  const [event, viewer, settings, registration] = await Promise.all([
    getEventBySlug(slug),
    getViewer(),
    getSettings(),
    sessionHash ? myEventRegistrationForSession(slug, sessionHash) : Promise.resolve(null),
  ]);
  if (!event) notFound();
  // A draft stays private until an event manager publishes it.
  if (event.status === "draft" && !(viewer && can(viewer.permissions, "events.manage"))) {
    notFound();
  }
  const state = registrationState(event);
  const label = stateLabel(event);
  const registeredCount = event.registered_count ?? 0;

  return (
    <div className="shell page page-events">
      <BackLink href="/events" label="Events" />
      <div className="split">
        <div>
          <header className="detail-head detail-head-tight">
            <div className="eyebrow">{titleCase(event.kind)}</div>
            <h1 className="detail-title">{event.title}</h1>
            {event.summary ? <p className="detail-lede">{event.summary}</p> : null}
            <div className="detail-meta">
              <StatusText tone={label.tone}>{label.text}</StatusText>
              <span>{formatDateTime(event.starts_at)} UTC</span>
              <span>{event.location}</span>
              {event.starts_at.getTime() > Date.now() ? (
                <TimeLeft to={event.starts_at.toISOString()} prefix="Starts in" />
              ) : null}
            </div>
          </header>

          <div style={{ marginTop: 32 }}>
            <DefinitionList
              items={[
                { term: "Starts", value: formatDateTime(event.starts_at) + " UTC" },
                ...(event.ends_at
                  ? [{ term: "Ends", value: formatDateTime(event.ends_at) + " UTC" }]
                  : []),
                { term: "Where", value: event.location },
                {
                  term: "Attending",
                  value: event.capacity
                    ? `${registeredCount} of ${event.capacity} places taken`
                    : `${registeredCount} registered`,
                },
                ...(event.registration_closes_at
                  ? [
                      {
                        term: "Registration",
                        value: `Closes ${formatDateTime(event.registration_closes_at)} UTC`,
                      },
                    ]
                  : []),
              ]}
            />
          </div>

          {event.description ? (
            <div style={{ marginTop: 34 }}>
              <Markdown text={event.description} />
            </div>
          ) : null}
        </div>

        <aside className="detail-aside">
          <div className="panel">
            <div className="panel-head">
              <h3>Registration</h3>
              <StatusText tone={label.tone}>{label.text}</StatusText>
            </div>
            <Notice notice={messages.notice} error={messages.error} />

            {event.status === "cancelled" ? (
              <p className="hint">This event was cancelled.</p>
            ) : registration && registration.status !== "cancelled" ? (
              <div className="stack stack-md">
                <p className="meta" style={{ margin: 0 }}>
                  {registration.status === "waitlisted"
                    ? "You are on the waitlist. You will be notified if a place opens."
                    : registration.status === "attended"
                      ? "You attended this event."
                      : "You are registered for this event."}
                </p>
                <form action={cancelEventRegistrationAction}>
                  <input type="hidden" name="slug" value={event.slug} />
                  <SubmitButton className="btn btn-danger btn-block" pendingLabel="Cancelling…">
                    Cancel registration
                  </SubmitButton>
                </form>
              </div>
            ) : !viewer ? (
              <div className="stack stack-md">
                <p className="hint" style={{ margin: 0 }}>
                  Sign in with Discord to register.
                </p>
                <Link className="btn btn-primary btn-block" href={`/login?next=/events/${event.slug}`}>
                  Sign in
                </Link>
              </div>
            ) : !viewer.isMember ? (
              <div className="stack stack-md">
                <p className="hint" style={{ margin: 0 }}>
                  Registration is limited to members of the Atlas Discord server.
                </p>
                {settings.community_discord_url ? (
                  <a
                    className="btn btn-primary btn-block"
                    href={settings.community_discord_url}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Join the Discord
                  </a>
                ) : null}
              </div>
            ) : state === "ended" || state === "closed" ? (
              <p className="hint" style={{ margin: 0 }}>
                Registration is closed. If you have a question about this event, ask in the Atlas
                Discord server.
              </p>
            ) : (
              <form action={registerForEventAction} className="stack stack-md">
                <input type="hidden" name="slug" value={event.slug} />
                <label className="field">
                  <span>Note for the organisers (optional)</span>
                  <input className="input" name="note" maxLength={300} placeholder="Anything we should know" />
                </label>
                <SubmitButton pendingLabel="Registering…">
                  {state === "full" ? "Join the waitlist" : "Register"}
                </SubmitButton>
              </form>
            )}
          </div>

          {event.registration_closes_at ? (
            <p className="hint" style={{ marginTop: 14 }}>
              Times are shown in UTC. Your local time may differ.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
