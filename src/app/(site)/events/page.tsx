import Link from "next/link";
import type { Metadata } from "next";
import { listEvents } from "@/lib/events";
import { EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage() {
  const events = await listEvents({ limit: 50 });
  return (
    <div className="shell page page-events">
      <PageHeader
        icon="calendar"
        eyebrow="Events"
        title="What's coming up."
        description="Game nights, workshops and meetups. Registration and capacity are handled here. Conversation stays in Discord."
        actions={<Link className="btn" href="/compete">Compete</Link>}
      />
      {events.length === 0 ? (
        <EmptyState title="Nothing scheduled">
          New events land in <Link href="/dispatch">Dispatch</Link> first.
        </EmptyState>
      ) : (
        <div className="rows stagger">
          {events.map((event) => {
            const registrationOpen =
              event.status !== "cancelled" &&
              event.status !== "completed" &&
              !(event.registration_closes_at && event.registration_closes_at < new Date());
            return (
              <Link className="row" href={`/events/${event.slug}`} key={event.id}>
                <div className="row-when">
                  {formatDateTime(event.starts_at)}
                  <br />
                  <span className="faint">{titleCase(event.kind)}</span>
                </div>
                <div>
                  <div className="row-title">{event.title}</div>
                  <div className="row-sub">
                    {event.summary ?? `${event.location} · ${titleCase(event.kind)}`}
                  </div>
                </div>
                <div className="row-side">
                  <span
                    className={`status ${
                      event.status === "cancelled" || event.status === "completed"
                        ? "status-closed"
                        : event.status === "live"
                          ? "status-live"
                          : registrationOpen
                            ? "status-open"
                            : ""
                    }`}
                  >
                    {event.status === "cancelled"
                      ? "Cancelled"
                      : registrationOpen
                        ? "Registration open"
                        : titleCase(event.status.replace(/_/g, " "))}
                  </span>
                  <br />
                  <span className="faint">
                    {event.capacity
                      ? `${event.registered_count ?? 0}/${event.capacity} registered`
                      : `${event.registered_count ?? 0} going`}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
