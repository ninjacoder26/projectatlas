import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import {
  EVENT_KINDS,
  getEventById,
  listEventRegistrations,
} from "@/lib/events";
import { setEventStatusAction, updateEventAction } from "@/lib/actions/admin/program";
import { setEventRegistrationStatusAction } from "@/lib/actions/participation";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { datetimeLocal, formatDateTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Event · Admin" };

const STATUSES = [
  "draft",
  "published",
  "registration_open",
  "registration_closed",
  "live",
  "completed",
  "cancelled",
];

export default async function AdminEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("events.manage");
  const [{ id }, messages] = await Promise.all([params, searchParams]);
  const event = await getEventById(id);
  if (!event) notFound();
  const registrations = await listEventRegistrations(event.id);

  return (
    <div>
      <BackLink href="/admin/events" label="Events" />
      <div className="admin-head" style={{ marginTop: 10 }}>
        <div>
          <h1>{event.title}</h1>
          <p>
            {formatDateTime(event.starts_at)} UTC · {titleCase(event.status.replace(/_/g, " "))} ·{" "}
            {registrations.filter((r) => ["registered", "attended"].includes(r.status)).length} attending
          </p>
        </div>
        <div className="head-actions">
          <Link className="btn btn-sm" href={`/events/${event.slug}`}>
            Public page
          </Link>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <form action={updateEventAction} className="form">
          <input type="hidden" name="id" value={event.id} />
          <label className="field">
            <span>Title</span>
            <input className="input" name="title" defaultValue={event.title} maxLength={140} required />
          </label>
          <label className="field">
            <span>Summary</span>
            <input className="input" name="summary" defaultValue={event.summary ?? ""} maxLength={300} />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea className="textarea" name="description" defaultValue={event.description ?? ""} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Type</span>
              <select className="select" name="kind" defaultValue={event.kind}>
                {EVENT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {titleCase(kind)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Status</span>
              <select className="select" name="status" defaultValue={event.status}>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status.replace(/_/g, " "))}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Starts (UTC)</span>
              <input
                className="input"
                type="datetime-local"
                name="starts_at"
                defaultValue={datetimeLocal(event.starts_at)}
                required
              />
            </label>
            <label className="field">
              <span>Ends (UTC)</span>
              <input
                className="input"
                type="datetime-local"
                name="ends_at"
                defaultValue={datetimeLocal(event.ends_at)}
              />
            </label>
            <label className="field">
              <span>Registration opens</span>
              <input
                className="input"
                type="datetime-local"
                name="registration_opens_at"
                defaultValue={datetimeLocal(event.registration_opens_at)}
              />
            </label>
            <label className="field">
              <span>Registration closes</span>
              <input
                className="input"
                type="datetime-local"
                name="registration_closes_at"
                defaultValue={datetimeLocal(event.registration_closes_at)}
              />
            </label>
            <label className="field">
              <span>Where</span>
              <input className="input" name="location" defaultValue={event.location} maxLength={120} />
            </label>
            <label className="field">
              <span>Capacity</span>
              <input
                className="input"
                type="number"
                name="capacity"
                min={1}
                defaultValue={event.capacity ?? ""}
                placeholder="Unlimited"
              />
            </label>
          </div>
          <div className="form-foot">
            <SubmitButton pendingLabel="Saving…">Save event</SubmitButton>
          </div>
        </form>

        <aside className="stack stack-lg">
          <div className="panel">
            <div className="panel-head">
              <h3>Quick status</h3>
            </div>
            <form action={setEventStatusAction} className="inline-form">
              <input type="hidden" name="id" value={event.id} />
              <select className="select" name="status" defaultValue={event.status}>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status.replace(/_/g, " "))}
                  </option>
                ))}
              </select>
              <SubmitButton className="btn btn-sm" pendingLabel="…">
                Set
              </SubmitButton>
            </form>
          </div>

          <div>
            <div className="section-head">
              <h2>Registrations</h2>
              <span className="more">{registrations.length}</span>
            </div>
            {registrations.length === 0 ? (
              <p className="hint">No registrations yet.</p>
            ) : (
              <div className="rows" style={{ borderTop: 0 }}>
                {registrations.map((registration) => (
                  <div className="row-plain" key={registration.id} style={{ flexWrap: "wrap", gap: 8 }}>
                    <span>
                      {registration.global_name || registration.username}
                      <br />
                      <span className="hint">
                        {titleCase(registration.status)} · {formatDateTime(registration.created_at)}
                      </span>
                    </span>
                    <form action={setEventRegistrationStatusAction} className="inline-form">
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="registration_id" value={registration.id} />
                      <select className="select" name="status" defaultValue={registration.status} style={{ width: 130 }}>
                        <option value="registered">Registered</option>
                        <option value="waitlisted">Waitlisted</option>
                        <option value="attended">Attended</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <SubmitButton className="btn btn-sm" pendingLabel="…">
                        Save
                      </SubmitButton>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
