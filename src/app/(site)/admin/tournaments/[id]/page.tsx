import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { getBracketView, getTournamentById } from "@/lib/tournaments/service";
import {
  generateBracketAction,
  recordMatchResultAction,
  scheduleMatchAction,
  setTournamentStatusAction,
  updateTournamentAction,
} from "@/lib/actions/admin/program";
import { withdrawTournamentEntryAdminAction } from "@/lib/actions/participation";
import { BracketBoard } from "@/components/bracket";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { datetimeLocal, formatDateTime, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Tournament · Admin" };

export default async function AdminTournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("tournaments.manage");
  const [{ id }, messages] = await Promise.all([params, searchParams]);
  const tournament = await getTournamentById(id);
  if (!tournament) notFound();
  const view = await getBracketView(id);
  if (!view) notFound();
  const seeded = Boolean(tournament.bracket_generated_at);
  const entries = view.entries.filter((entry) =>
    ["registered", "checked_in"].includes(entry.status),
  );

  return (
    <div>
      <BackLink href="/admin/tournaments" label="Tournaments" />
      <div className="admin-head" style={{ marginTop: 10 }}>
        <div>
          <h1>{tournament.title}</h1>
          <p>
            {tournament.game} · {titleCase(tournament.format.replace(/_/g, " "))} ·{" "}
            {titleCase(tournament.status)} · {entries.length} active entries
            {view.championName ? ` · champion ${view.championName}` : ""}
          </p>
        </div>
        <div className="head-actions">
          <Link className="btn btn-sm" href={`/tournaments/${tournament.slug}`}>
            Public page
          </Link>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      {!seeded ? (
        <div className="admin-grid">
          <form action={updateTournamentAction} className="form">
            <input type="hidden" name="id" value={tournament.id} />
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" defaultValue={tournament.title} required />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Game</span>
                <input className="input" name="game" defaultValue={tournament.game} required />
              </label>
              <label className="field">
                <span>Format</span>
                <select className="select" name="format" defaultValue={tournament.format}>
                  <option value="single_elimination">Single elimination</option>
                  <option value="double_elimination">Double elimination</option>
                  <option value="round_robin">Round robin</option>
                </select>
              </label>
              <label className="field">
                <span>Participation</span>
                <select className="select" name="participation" defaultValue={tournament.participation}>
                  <option value="solo">Solo</option>
                  <option value="team">Teams</option>
                </select>
              </label>
              <label className="field">
                <span>Team size</span>
                <input
                  className="input"
                  type="number"
                  name="team_size"
                  min={2}
                  max={10}
                  defaultValue={tournament.team_size}
                />
              </label>
              <label className="field">
                <span>Max participants</span>
                <input
                  className="input"
                  type="number"
                  name="max_participants"
                  min={2}
                  defaultValue={tournament.max_participants ?? ""}
                  placeholder="Unlimited"
                />
              </label>
              <label className="field">
                <span>Best of</span>
                <input className="input" type="number" name="best_of" min={1} max={9} defaultValue={tournament.best_of} />
              </label>
              <label className="field">
                <span>Registration opens</span>
                <input
                  className="input"
                  type="datetime-local"
                  name="registration_opens_at"
                  defaultValue={datetimeLocal(tournament.registration_opens_at)}
                />
              </label>
              <label className="field">
                <span>Registration closes</span>
                <input
                  className="input"
                  type="datetime-local"
                  name="registration_closes_at"
                  defaultValue={datetimeLocal(tournament.registration_closes_at)}
                />
              </label>
              <label className="field">
                <span>Starts</span>
                <input
                  className="input"
                  type="datetime-local"
                  name="starts_at"
                  defaultValue={datetimeLocal(tournament.starts_at)}
                />
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue={tournament.status}>
                  <option value="draft">Draft</option>
                  <option value="registration">Registration</option>
                  <option value="seeded">Seeded</option>
                  <option value="live">Live</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Summary</span>
              <input className="input" name="summary" defaultValue={tournament.summary ?? ""} maxLength={300} />
            </label>
            <label className="field">
              <span>Prize</span>
              <input className="input" name="prize" defaultValue={tournament.prize ?? ""} maxLength={300} />
            </label>
            <label className="field">
              <span>Rules</span>
              <textarea className="textarea" name="rules" defaultValue={tournament.rules ?? ""} />
            </label>
            <label className="check">
              <input type="checkbox" name="grand_final_reset" defaultChecked={tournament.grand_final_reset} />
              <span>Bracket reset in the grand final</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Saving…">Save tournament</SubmitButton>
            </div>
          </form>

          <aside className="stack stack-lg">
            <div className="panel">
              <div className="panel-head">
                <h3>Seed the bracket</h3>
              </div>
              <p className="hint" style={{ marginTop: 0 }}>
                {entries.length} entries will be seeded in registration order. Generating the bracket
                locks registration and creates every match and pointer.
              </p>
              <form action={generateBracketAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="id" value={tournament.id} />
                <SubmitButton
                  className="btn btn-primary btn-block"
                  pendingLabel="Generating…"
                >
                  Generate bracket
                </SubmitButton>
              </form>
            </div>
            <div className="panel">
              <div className="panel-head">
                <h3>Status</h3>
              </div>
              <form action={setTournamentStatusAction} className="inline-form">
                <input type="hidden" name="id" value={tournament.id} />
                <select className="select" name="status" defaultValue={tournament.status}>
                  <option value="draft">Draft</option>
                  <option value="registration">Registration</option>
                  <option value="seeded">Seeded</option>
                  <option value="live">Live</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <SubmitButton className="btn btn-sm" pendingLabel="…">Set</SubmitButton>
              </form>
            </div>
          </aside>
        </div>
      ) : (
        <div className="stack" style={{ gap: 36 }}>
          <section>
            <div className="section-head">
              <h2>Bracket</h2>
              <span className="more">Seeded {formatDateTime(tournament.bracket_generated_at!)} UTC</span>
            </div>
            <BracketBoard view={view} />
          </section>

          <section>
            <div className="section-head">
              <h2>Matches and results</h2>
              <span className="more">{view.matches.length}</span>
            </div>
            <div className="stack" style={{ gap: 10 }}>
              {view.matches
                .filter((match) => match.status !== "cancelled")
                .map((match) => {
                  const nameA = match.entry_a ? view.entryNames.get(match.entry_a) ?? "TBD" : "TBD";
                  const nameB = match.entry_b ? view.entryNames.get(match.entry_b) ?? "TBD" : "TBD";
                  const ready = match.status === "ready" || match.status === "live";
                  return (
                    <div className="panel" key={match.id} style={{ padding: "14px 16px" }}>
                      <div className="cluster" style={{ justifyContent: "space-between" }}>
                        <div>
                          <div className="mono faint" style={{ fontSize: "0.625rem", textTransform: "uppercase" }}>
                            {match.label} · {match.bracket.replace(/_/g, " ")}
                          </div>
                          <div style={{ marginTop: 4 }}>
                            {nameA} <span className="faint">vs</span> {nameB}
                          </div>
                        </div>
                        <div className="actions-cell" style={{ alignItems: "center" }}>
                          {ready ? (
                            <form action={recordMatchResultAction} className="inline-form">
                              <input type="hidden" name="tournament_id" value={tournament.id} />
                              <input type="hidden" name="match_id" value={match.id} />
                              <input
                                className="input"
                                type="number"
                                name="score_a"
                                min={0}
                                style={{ width: 62 }}
                                placeholder="0"
                                aria-label={`Score for ${nameA}`}
                                required
                              />
                              <input
                                className="input"
                                type="number"
                                name="score_b"
                                min={0}
                                style={{ width: 62 }}
                                placeholder="0"
                                aria-label={`Score for ${nameB}`}
                                required
                              />
                              <SubmitButton className="btn btn-sm btn-primary" pendingLabel="…">
                                Record
                              </SubmitButton>
                            </form>
                          ) : (
                            <span className="status">
                              {match.status} {match.winner_entry ? `· ${view.entryNames.get(match.winner_entry)}` : ""}
                            </span>
                          )}
                        </div>
                      </div>
                      <form action={scheduleMatchAction} className="inline-form" style={{ marginTop: 10 }}>
                        <input type="hidden" name="tournament_id" value={tournament.id} />
                        <input type="hidden" name="match_id" value={match.id} />
                        <input
                          className="input"
                          type="datetime-local"
                          name="scheduled_at"
                          defaultValue={datetimeLocal(match.scheduled_at)}
                          style={{ maxWidth: 220 }}
                        />
                        <SubmitButton className="btn btn-sm" pendingLabel="…">
                          {match.scheduled_at ? "Reschedule" : "Schedule"}
                        </SubmitButton>
                      </form>
                    </div>
                  );
                })}
            </div>
          </section>

          <section>
            <div className="section-head">
              <h2>Entries</h2>
              <span className="more">{view.entries.length}</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Seed</th>
                    <th>Participant</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {view.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="num">{entry.seed ?? "–"}</td>
                      <td>{entry.display_name}</td>
                      <td>{titleCase(entry.status)}</td>
                      <td className="actions-cell">
                        {entry.status !== "withdrawn" ? (
                          <form action={withdrawTournamentEntryAdminAction}>
                            <input type="hidden" name="tournament_id" value={tournament.id} />
                            <input type="hidden" name="entry_id" value={entry.id} />
                            <SubmitButton className="btn btn-sm btn-quiet" pendingLabel="…">
                              Withdraw
                            </SubmitButton>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
