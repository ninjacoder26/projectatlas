import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { EVENT_KINDS, listEvents } from "@/lib/events";
import { createEventAction, setEventStatusAction } from "@/lib/actions/admin/program";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Events · Admin" };

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("events.manage");
  const messages = await searchParams;
  const events = await listEvents({ includeDrafts: true, includePast: true, limit: 60 });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Events</h1>
          <p>
            Create events, set registration windows and manage who is attending. Capacities produce a
            real waitlist.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>All events</h2>
            <span className="more">{events.length}</span>
          </div>
          {events.length === 0 ? (
            <p className="hint">No events yet. Create the first one.</p>
          ) : (
            <div className="rows" style={{ borderTop: 0 }}>
              {events.map((event) => (
                <div className="row-plain" key={event.id}>
                  <span style={{ minWidth: 0 }}>
                    <Link href={`/admin/events/${event.id}`}>{event.title}</Link>
                    <br />
                    <span className="hint">
                      {formatDateTime(event.starts_at)} UTC · {titleCase(event.status.replace(/_/g, " "))}
                      {event.status === "draft" ? " · hidden from the public" : ""} ·{" "}
                      {event.registered_count ?? 0}
                      {event.capacity ? `/${event.capacity}` : ""} registered
                    </span>
                  </span>
                  <span className="cluster" style={{ gap: 10, justifyContent: "flex-end" }}>
                    {event.status === "draft" ? (
                      <form action={setEventStatusAction} className="inline-form">
                        <input type="hidden" name="id" value={event.id} />
                        <input type="hidden" name="status" value="published" />
                        <SubmitButton className="btn btn-sm" pendingLabel="Publishing…">
                          Publish
                        </SubmitButton>
                      </form>
                    ) : null}
                    <Link className="row-action" href={`/admin/events/${event.id}`}>
                      Manage
                    </Link>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>New event</h2>
          </div>
          <form action={createEventAction} className="form">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" maxLength={140} required />
            </label>
            <label className="field">
              <span>Summary</span>
              <input className="input" name="summary" maxLength={300} />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea className="textarea" name="description" placeholder="Markdown supported" />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Type</span>
                <select className="select" name="kind" defaultValue="community">
                  {EVENT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {titleCase(kind)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue="draft">
                  <option value="draft">Draft — hidden from the public</option>
                  <option value="published">Published — visible now</option>
                  <option value="registration_open">Registration open</option>
                  <option value="registration_closed">Registration closed</option>
                </select>
              </label>
              <label className="field">
                <span>Starts (UTC)</span>
                <input className="input" type="datetime-local" name="starts_at" required />
              </label>
              <label className="field">
                <span>Ends (UTC)</span>
                <input className="input" type="datetime-local" name="ends_at" />
              </label>
              <label className="field">
                <span>Registration opens</span>
                <input className="input" type="datetime-local" name="registration_opens_at" />
              </label>
              <label className="field">
                <span>Registration closes</span>
                <input className="input" type="datetime-local" name="registration_closes_at" />
              </label>
              <label className="field">
                <span>Where</span>
                <input className="input" name="location" defaultValue="Discord" maxLength={120} />
              </label>
              <label className="field">
                <span>Capacity</span>
                <input className="input" type="number" name="capacity" min={1} placeholder="Unlimited" />
              </label>
            </div>
            <div className="form-foot">
              <SubmitButton pendingLabel="Creating…">Create event</SubmitButton>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Dates are entered and displayed in UTC. A draft stays off the Events page until you
              publish it. Publishing notifies members and posts to Discord when Iris is configured.
            </p>
          </form>
        </section>
      </div>

      <p className="hint" style={{ marginTop: 26 }}>
        Need to reschedule? Open the event, change the time and save. Registered members are notified,
        and Iris posts the schedule change.
      </p>
    </div>
  );
}
