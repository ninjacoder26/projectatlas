import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listTournaments } from "@/lib/tournaments/service";
import { createTournamentAction } from "@/lib/actions/admin/program";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Tournaments · Admin" };

export default async function AdminTournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("tournaments.manage");
  const messages = await searchParams;
  const tournaments = await listTournaments({
    statuses: ["draft", "registration", "seeded", "live", "completed", "cancelled"],
    limit: 60,
  });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Tournaments</h1>
          <p>
            Configure the format, seed the bracket from registered entries, then record results. The
            bracket, standings and match data stay in sync because they are the same data.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>All tournaments</h2>
            <span className="more">{tournaments.length}</span>
          </div>
          {tournaments.length === 0 ? (
            <p className="hint">No tournaments yet.</p>
          ) : (
            <div className="rows" style={{ borderTop: 0 }}>
              {tournaments.map((tournament) => (
                <div className="row-plain" key={tournament.id}>
                  <span style={{ minWidth: 0 }}>
                    <Link href={`/admin/tournaments/${tournament.id}`}>{tournament.title}</Link>
                    <br />
                    <span className="hint">
                      {tournament.game} · {titleCase(tournament.format.replace(/_/g, " "))} ·{" "}
                      {titleCase(tournament.status)} · {tournament.entry_count ?? 0} entries
                      {tournament.bracket_generated_at ? " · bracket ready" : ""}
                    </span>
                  </span>
                  <Link className="row-action" href={`/admin/tournaments/${tournament.id}`}>
                    Manage
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>New tournament</h2>
          </div>
          <form action={createTournamentAction} className="form">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" maxLength={140} required />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Game</span>
                <input className="input" name="game" maxLength={80} required />
              </label>
              <label className="field">
                <span>Format</span>
                <select className="select" name="format" defaultValue="single_elimination">
                  <option value="single_elimination">Single elimination</option>
                  <option value="double_elimination">Double elimination</option>
                  <option value="round_robin">Round robin</option>
                </select>
              </label>
              <label className="field">
                <span>Participation</span>
                <select className="select" name="participation" defaultValue="solo">
                  <option value="solo">Solo</option>
                  <option value="team">Teams</option>
                </select>
              </label>
              <label className="field">
                <span>Team size</span>
                <input className="input" type="number" name="team_size" min={2} max={10} defaultValue={2} />
              </label>
              <label className="field">
                <span>Max participants</span>
                <input className="input" type="number" name="max_participants" min={2} placeholder="Unlimited" />
              </label>
              <label className="field">
                <span>Best of</span>
                <input className="input" type="number" name="best_of" min={1} max={9} defaultValue={1} />
              </label>
              <label className="field">
                <span>Registration opens (UTC)</span>
                <input className="input" type="datetime-local" name="registration_opens_at" />
              </label>
              <label className="field">
                <span>Registration closes (UTC)</span>
                <input className="input" type="datetime-local" name="registration_closes_at" />
              </label>
              <label className="field">
                <span>Starts (UTC)</span>
                <input className="input" type="datetime-local" name="starts_at" />
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue="registration">
                  <option value="draft">Draft</option>
                  <option value="registration">Registration</option>
                  <option value="seeded">Seeded</option>
                  <option value="live">Live</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Summary</span>
              <input className="input" name="summary" maxLength={300} />
            </label>
            <label className="field">
              <span>Prize</span>
              <input className="input" name="prize" maxLength={300} />
            </label>
            <label className="field">
              <span>Rules</span>
              <textarea className="textarea" name="rules" placeholder="Markdown supported" />
            </label>
            <label className="check">
              <input type="checkbox" name="grand_final_reset" defaultChecked />
              <span>Use a bracket reset in the grand final (double elimination)</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Creating…">Create tournament</SubmitButton>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
