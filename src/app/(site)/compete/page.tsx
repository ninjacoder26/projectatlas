import Link from "next/link";
import type { Metadata } from "next";
import { listTournaments } from "@/lib/tournaments/service";
import { listHackathons } from "@/lib/hackathons";
import { HackathonCard, TournamentCard } from "@/components/showcase";
import { EmptyState, ExploreMore, PageHeader, Section } from "@/components/ui";

export const metadata: Metadata = { title: "Compete" };

export default async function CompetePage() {
  const [tournaments, hackathons] = await Promise.all([
    listTournaments({ limit: 40 }),
    listHackathons({ limit: 30 }),
  ]);
  const active = tournaments.filter((item) => item.status !== "completed");
  const finished = tournaments.filter((item) => item.status === "completed");
  const running = hackathons.filter((item) => item.status !== "completed");
  const past = hackathons.filter((item) => item.status === "completed");

  return (
    <div className="shell page page-compete">
      <PageHeader
        icon="trophy"
        eyebrow="Compete"
        title="Tournaments and hackathons"
        description="Brackets that run themselves, and hackathons with a deadline. Enter alone or with a team."
        actions={
          <Link className="btn" href="/events">
            Events
          </Link>
        }
      />

      <nav className="jump" aria-label="Jump to a section">
        <a className="chip" href="#tournaments">
          Tournaments
        </a>
        <a className="chip" href="#hackathons">
          Hackathons
        </a>
      </nav>

      <Section title="Tournaments" id="tournaments">
        {active.length === 0 ? (
          <EmptyState
            title="No tournament is running"
            icon="trophy"
            action={
              <Link className="btn btn-primary" href="/dispatch">
                Read Dispatch
              </Link>
            }
          >
            The next bracket is announced in Dispatch. Entries, the format and the deadline appear
            here when it opens.
          </EmptyState>
        ) : (
          <div className="event-list">
            {active.map((tournament) => (
              <TournamentCard tournament={tournament} key={tournament.id} />
            ))}
          </div>
        )}

        {finished.length > 0 ? (
          <div className="subsection">
            <div className="section-head">
              <h3>Finished</h3>
              <span className="more">{finished.length}</span>
            </div>
            <div className="event-list">
              {finished.map((tournament) => (
                <TournamentCard tournament={tournament} key={tournament.id} />
              ))}
            </div>
          </div>
        ) : null}
      </Section>

      <Section title="Hackathons" id="hackathons">
        {running.length === 0 ? (
          <EmptyState
            title="No hackathon is open"
            icon="spark"
            action={
              <Link className="btn btn-primary" href="/dispatch">
                Read Dispatch
              </Link>
            }
          >
            A hackathon page lists the theme, deadline, rules and judging criteria. Nothing is open
            right now. New ones are announced in Dispatch.
          </EmptyState>
        ) : (
          <div className="event-list">
            {running.map((hackathon) => (
              <HackathonCard hackathon={hackathon} key={hackathon.id} />
            ))}
          </div>
        )}

        {past.length > 0 ? (
          <div className="subsection">
            <div className="section-head">
              <h3>Past hackathons</h3>
              <span className="more">{past.length}</span>
            </div>
            <div className="event-list">
              {past.map((hackathon) => (
                <HackathonCard hackathon={hackathon} key={hackathon.id} />
              ))}
            </div>
          </div>
        ) : null}
      </Section>

      <ExploreMore current="/compete" />
    </div>
  );
}
