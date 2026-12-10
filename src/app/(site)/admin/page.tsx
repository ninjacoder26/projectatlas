import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { requireStaffPage } from "@/lib/auth/viewer";
import { query } from "@/lib/db";
import { can } from "@/lib/permissions";
import { listAudit } from "@/lib/audit";
import { listIrisDeliveries } from "@/lib/iris";
import { formatDateTime, relativeTime, titleCase } from "@/lib/format";
import { Notice } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { Skeleton } from "@/components/skeleton";

export const metadata: Metadata = { title: "Administration" };

type Metric = { label: string; value: number; href: string; icon: IconName };

export default async function AdminOverview({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const viewer = await requireStaffPage();
  const messages = await searchParams;
  const canSeeAudit = can(viewer.permissions, "audit.view");
  const canSeeIris = can(viewer.permissions, "iris.manage");

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Overview</h1>
          <p>What needs attention now. Every card opens the place you act on it.</p>
        </div>
        <div className="head-actions">
          {can(viewer.permissions, "events.manage") ? (
            <Link className="btn btn-sm" href="/admin/events">
              New event
            </Link>
          ) : null}
          {can(viewer.permissions, "dispatch.publish") ? (
            <Link className="btn btn-primary btn-sm" href="/admin/dispatch">
              Publish an update
            </Link>
          ) : null}
        </div>
      </div>

      <Notice notice={messages.notice} error={messages.error} />

      {/* Each block reads its own rows, so a slow panel never holds the page. */}
      <Suspense fallback={<CardsFallback />}>
        <OverviewCards />
      </Suspense>

      <div className="admin-grid">
        <Suspense fallback={<PanelFallback lines={4} />}>
          <NextEventsPanel />
        </Suspense>
        <Suspense fallback={<PanelFallback lines={5} />}>
          <RegistrationsPanel />
        </Suspense>
        <Suspense fallback={<PanelFallback lines={3} />}>
          <ProjectsPanel />
        </Suspense>
        <Suspense fallback={<PanelFallback lines={4} />}>
          <ActivityPanel canView={canSeeAudit} />
        </Suspense>
      </div>

      {canSeeIris ? (
        <Suspense fallback={<PanelFallback lines={4} />}>
          <IrisPanel />
        </Suspense>
      ) : null}
    </div>
  );
}

function CardsFallback() {
  return (
    <div className="summary-grid" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div className="summary-cell" key={index}>
          <Skeleton width={64} height={24} />
          <div style={{ marginTop: 10 }}>
            <Skeleton width={92} height={9} />
          </div>
        </div>
      ))}
    </div>
  );
}

function PanelFallback({ lines }: { lines: number }) {
  return (
    <section aria-hidden="true">
      <div className="section-head">
        <Skeleton width={140} height={13} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {Array.from({ length: lines }).map((_, row) => (
          <Skeleton key={row} height={11} width={`${88 - row * 11}%`} />
        ))}
      </div>
    </section>
  );
}

async function OverviewCards() {
  const rows = await query<{
    pending_projects: string;
    open_reports: string;
    open_tournaments: string;
    pending_submissions: string;
    upcoming_events: string;
    members: string;
  }>(
    `select
       (select count(*) from projects where status = 'submitted')::text as pending_projects,
       (select count(*) from reports where status in ('open', 'reviewing'))::text as open_reports,
       (select count(*) from tournaments where status in ('registration', 'seeded', 'live'))::text as open_tournaments,
       (select count(*) from hackathon_submissions where status in ('submitted', 'under_review'))::text as pending_submissions,
       (select count(*) from events where status <> 'cancelled' and starts_at >= now())::text as upcoming_events,
       (select count(*) from members where membership_state = 'member')::text as members`,
  );
  const row = rows[0];
  const metrics: Metric[] = [
    { label: "Projects to review", value: Number(row?.pending_projects ?? 0), href: "/admin/projects", icon: "layers" },
    { label: "Reports open", value: Number(row?.open_reports ?? 0), href: "/admin/reports", icon: "shield" },
    { label: "Hackathon entries", value: Number(row?.pending_submissions ?? 0), href: "/admin/hackathons", icon: "flag" },
    { label: "Upcoming events", value: Number(row?.upcoming_events ?? 0), href: "/admin/events", icon: "calendar" },
  ];
  const attention = metrics.reduce(
    (total, metric) => total + (metric.label === "Upcoming events" ? 0 : metric.value),
    0,
  );

  return (
    <>
      <div className="summary-grid">
        {metrics.map((metric) => (
          <Link className="summary-cell" href={metric.href} key={metric.label}>
            <span className="summary-icon">
              <Icon name={metric.icon} size={15} />
            </span>
            <span className="value">{metric.value}</span>
            <span className="label">{metric.label}</span>
            <span className="go" aria-hidden="true">
              <Icon name="arrow-right" size={13} />
            </span>
          </Link>
        ))}
      </div>

      <div className="admin-facts">
        <span>
          <strong>{attention === 0 ? "Nothing" : attention}</strong>{" "}
          {attention === 0 ? "is waiting for review" : attention === 1 ? "item needs attention" : "items need attention"}
        </span>
        <Link href="/admin/members">{Number(row?.members ?? 0)} members</Link>
        <Link href="/admin/tournaments">{Number(row?.open_tournaments ?? 0)} open tournaments</Link>
      </div>
    </>
  );
}

async function NextEventsPanel() {
  const events = await query<{
    title: string;
    slug: string;
    starts_at: Date;
    status: string;
    registered: number;
  }>(
    `select e.title, e.slug, e.starts_at, e.status,
       (select count(*) from event_registrations r
         where r.event_id = e.id and r.status in ('registered', 'attended'))::int as registered
     from events e where e.starts_at >= now() and e.status <> 'cancelled'
     order by e.starts_at limit 5`,
  );

  return (
    <section>
      <div className="section-head">
        <h2>Next events</h2>
        <Link className="more" href="/admin/events">
          Manage
        </Link>
      </div>
      {events.length === 0 ? (
        <p className="hint">No events scheduled. Create one from Events.</p>
      ) : (
        <div className="rows" style={{ borderTop: 0 }}>
          {events.map((event) => (
            <div className="row-plain" key={event.slug}>
              <span>
                <Link href={`/events/${event.slug}`}>{event.title}</Link>
                <br />
                <span className="hint">
                  {formatDateTime(event.starts_at)} UTC · {event.registered} registered
                </span>
              </span>
              <span className="status">{titleCase(event.status.replace(/_/g, " "))}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function RegistrationsPanel() {
  const registrations = await query<{
    username: string;
    global_name: string | null;
    created_at: Date;
    event: string;
    status: string;
  }>(
    `select m.username, m.global_name, r.created_at, e.title as event, r.status
     from event_registrations r
     join events e on e.id = r.event_id
     join members m on m.discord_id = r.discord_id
     order by r.created_at desc limit 6`,
  );

  return (
    <section>
      <div className="section-head">
        <h2>Recent registrations</h2>
        <span className="more">{registrations.length}</span>
      </div>
      {registrations.length === 0 ? (
        <p className="hint">No event registrations yet.</p>
      ) : (
        <div className="rows" style={{ borderTop: 0 }}>
          {registrations.map((registration, index) => (
            <div className="row-plain" key={`${registration.username}-${index}`}>
              <span>
                {registration.global_name || registration.username}
                <br />
                <span className="hint">{registration.event}</span>
              </span>
              <span className="hint">{relativeTime(registration.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function ProjectsPanel() {
  const projects = await query<{ id: string; title: string; creator: string; created_at: Date }>(
    `select p.id, p.title,
       coalesce(nullif(m.global_name, ''), m.username, 'Unknown') as creator,
       coalesce(p.submitted_at, p.updated_at) as created_at
     from projects p left join members m on m.discord_id = p.creator_discord_id
     where p.status = 'submitted' order by coalesce(p.submitted_at, p.updated_at) limit 6`,
  );

  return (
    <section>
      <div className="section-head">
        <h2>Projects waiting</h2>
        <Link className="more" href="/admin/projects">
          Review
        </Link>
      </div>
      {projects.length === 0 ? (
        <p className="hint">Nothing waiting for review.</p>
      ) : (
        <div className="rows" style={{ borderTop: 0 }}>
          {projects.map((project) => (
            <div className="row-plain" key={project.id}>
              <span>
                {project.title}
                <br />
                <span className="hint">
                  {project.creator} · {relativeTime(project.created_at)}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function ActivityPanel({ canView }: { canView: boolean }) {
  const audit = await listAudit(8);

  return (
    <section>
      <div className="section-head">
        <h2>Recent activity</h2>
        {canView ? (
          <Link className="more" href="/admin/audit">
            Audit log
          </Link>
        ) : null}
      </div>
      {audit.length === 0 ? (
        <p className="hint">No administrative activity recorded yet.</p>
      ) : (
        <div className="rows" style={{ borderTop: 0 }}>
          {audit.map((entry) => (
            <div className="row-plain" key={entry.id}>
              <span>
                {entry.summary}
                <br />
                <span className="hint">
                  {entry.actor_name} · {relativeTime(entry.created_at)}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function IrisPanel() {
  const deliveries = await listIrisDeliveries(6);

  return (
    <section className="admin-section">
      <div className="section-head">
        <h2>Iris deliveries</h2>
        <Link className="more" href="/admin/settings">
          Settings
        </Link>
      </div>
      {deliveries.length === 0 ? (
        <p className="hint">
          No Discord posts yet. Announcements and tournaments create deliveries once a channel is
          configured.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Queued</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((delivery) => (
                <tr key={delivery.id}>
                  <td className="num">{relativeTime(delivery.created_at)}</td>
                  <td>{titleCase(delivery.kind)}</td>
                  <td>{titleCase(delivery.status)}</td>
                  <td>{delivery.last_error ?? delivery.payload.title ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
