import Link from "next/link";
import type { Metadata } from "next";
import { listTournaments } from "@/lib/tournaments/service";
import { listHackathons } from "@/lib/hackathons";
import { EmptyState, PageHeader, Section } from "@/components/ui";
import { formatDayMonth, formatDateTime, pluralize, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Compete" };

export default async function CompetePage() {
  const [tournaments, hackathons] = await Promise.all([
    listTournaments({ limit: 40 }),
    listHackathons({ limit: 30 }),
  ]);
  const active = tournaments.filter((item) => item.status !== "completed");
  const finished = tournaments.filter((item) => item.status === "completed");

  return (
    <div className="shell page page-compete">
      <PageHeader
        icon="trophy"
        eyebrow="Compete"
        title="Play. Build. Win."
        description="Tournaments with real brackets and hackathons with a deadline — on your own or with a team."
        actions={
          <Link className="btn" href="/events">
            Events
          </Link>
        }
      />

      <nav className="jump" aria-label="Competitions">
        <a className="chip" href="#tournaments">
          Tournaments
        </a>
        <a className="chip" href="#hackathons">
          Hackathons
        </a>
      </nav>

      <Section title="Tournaments" id="tournaments" linkLabel="Brackets" href="/compete#tournaments">
        {tournaments.length === 0 ? (
          <EmptyState title="Nothing running right now">
            The next tournament gets announced in <Link href="/dispatch">Dispatch</Link>.
          </EmptyState>
        ) : (
          <div className="stack" style={{ gap: 28 }}>
            {active.length > 0 ? (
              <div className="rows stagger">
                {active.map((tournament) => (
                  <Link className="row" href={`/tournaments/${tournament.slug}`} key={tournament.id}>
                    <div className="row-when">
                      {tournament.registration_closes_at
                        ? `Closes ${formatDayMonth(tournament.registration_closes_at)}`
                        : tournament.starts_at
                          ? formatDayMonth(tournament.starts_at)
                          : "Open"}
                      <br />
                      <span className="faint">{tournament.game}</span>
                    </div>
                    <div>
                      <div className="row-title">{tournament.title}</div>
                      <div className="row-sub">
                        {titleCase(tournament.format.replace(/_/g, " "))} ·{" "}
                        {tournament.participation === "team"
                          ? `Teams of ${tournament.team_size}`
                          : "Solo"}{" "}
                        · {tournament.entry_count ?? 0}
                        {tournament.max_participants ? `/${tournament.max_participants}` : ""}{" "}
                        entrants
                      </div>
                    </div>
                    <div className="row-side">
                      <span
                        className={`status ${
                          tournament.status === "registration"
                            ? "status-open"
                            : tournament.status === "live"
                              ? "status-live"
                              : ""
                        }`}
                      >
                        {tournament.status === "registration"
                          ? "Registration open"
                          : titleCase(tournament.status)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="hint">No open brackets.</p>
            )}

            {finished.length > 0 ? (
              <div>
                <div className="section-head">
                  <h2>Finished</h2>
                  <span className="more">{finished.length}</span>
                </div>
                <div className="rows stagger">
                  {finished.map((tournament) => (
                    <Link className="row" href={`/tournaments/${tournament.slug}`} key={tournament.id}>
                      <div className="row-when">
                        {formatDayMonth(tournament.updated_at)}
                        <br />
                        <span className="faint">{tournament.game}</span>
                      </div>
                      <div>
                        <div className="row-title">{tournament.title}</div>
                        <div className="row-sub">
                          {titleCase(tournament.format.replace(/_/g, " "))} ·{" "}
                          {tournament.entry_count ?? 0} entrants
                        </div>
                      </div>
                      <div className="row-side">
                        <span className="status status-closed">Completed</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Section>

      <Section title="Hackathons" id="hackathons" linkLabel="Deadlines" href="/compete#hackathons">
        {hackathons.length === 0 ? (
          <EmptyState title="No hackathons running">
            The next one gets announced in <Link href="/dispatch">Dispatch</Link>.
          </EmptyState>
        ) : (
          <div className="rows stagger">
            {hackathons.map((hackathon) => (
              <Link className="row" href={`/hackathons/${hackathon.slug}`} key={hackathon.id}>
                <div className="row-when">
                  {hackathon.submission_deadline
                    ? `Due ${formatDateTime(hackathon.submission_deadline)}`
                    : titleCase(hackathon.status)}
                  <br />
                  <span className="faint">{hackathon.theme ?? "Open build"}</span>
                </div>
                <div>
                  <div className="row-title">{hackathon.title}</div>
                  <div className="row-sub">
                    {hackathon.summary ??
                      "Submissions, teams and judging details are on the hackathon page."}
                  </div>
                </div>
                <div className="row-side">
                  <span
                    className={`status ${
                      hackathon.status === "registration"
                        ? "status-open"
                        : hackathon.status === "active"
                          ? "status-live"
                          : hackathon.status === "completed" || hackathon.status === "cancelled"
                            ? "status-closed"
                            : ""
                    }`}
                  >
                    {titleCase(hackathon.status)}
                  </span>
                  <br />
                  <span className="faint">
                    {pluralize(hackathon.submission_count ?? 0, "submission")}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
