import Link from "next/link";
import type { Metadata } from "next";
import { listEvents } from "@/lib/events";
import { EventCard } from "@/components/showcase";
import { EmptyState, ExploreMore, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage() {
  const events = await listEvents({ limit: 50 });

  return (
    <div className="shell page page-events">
      <PageHeader
        icon="calendar"
        eyebrow="Events"
        title="Events"
        description="Game nights, workshops and meetups. Sign up here; talk in Discord."
        actions={
          <Link className="btn" href="/compete">
            Compete
          </Link>
        }
      />

      {events.length === 0 ? (
        <EmptyState
          title="No events scheduled"
          icon="calendar"
          action={
            <Link className="btn btn-primary" href="/dispatch">
              Read Dispatch
            </Link>
          }
        >
          New events are announced in Dispatch first. Each event page shows the time, place and
          sign-up.
        </EmptyState>
      ) : (
        <div className="event-list">
          {events.map((event) => (
            <EventCard event={event} key={event.id} />
          ))}
        </div>
      )}

      <ExploreMore current="/events" />
    </div>
  );
}
