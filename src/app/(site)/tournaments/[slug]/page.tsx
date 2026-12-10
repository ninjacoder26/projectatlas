import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  getBracketView,
  getTournamentBySlug,
  myTournamentEntry,
  registrationAllowed,
} from "@/lib/tournaments/service";
import { getViewer } from "@/lib/auth/viewer";
import { getSettings } from "@/lib/settings";
import { can } from "@/lib/permissions";
import {
  registerForTournamentAction,
  withdrawTournamentEntryAction,
} from "@/lib/actions/participation";
import { formatDateTime, titleCase } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { BracketBoard } from "@/components/bracket";
import { SubmitButton } from "@/components/submit-button";
import { DefinitionList, Notice, StatusText } from "@/components/ui";
import { BackLink } from "@/components/back-link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tournament = await getTournamentBySlug(slug);
  return { title: tournament?.title ?? "Tournament" };
}

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const [{ slug }, messages] = await Promise.all([params, searchParams]);
  // One wave for the tournament, the viewer and the settings.
  const [tournament, viewer, settings] = await Promise.all([
    getTournamentBySlug(slug),
    getViewer(),
    getSettings(),
  ]);
  if (!tournament) notFound();
  // A second wave reads the bracket and this person's entry together.
  const [view, myEntry] = await Promise.all([
    getBracketView(tournament.id, tournament),
    viewer ? myTournamentEntry(tournament.id, viewer.member.discord_id) : Promise.resolve(null),
  ]);
  if (!view) notFound();
  const open = await registrationAllowed(tournament);
  const isManager = viewer ? can(viewer.permissions, "tournaments.manage") : false;
  const entryCount = view.entries.filter((entry) =>
    ["registered", "checked_in"].includes(entry.status),
  ).length;

  return (
    <div className="shell page page-tournaments">
      <BackLink href="/compete#tournaments" label="Compete" />
      <div className="page-head" style={{ marginTop: 12 }}>
        <div>
          <div className="eyebrow">
            {tournament.game} · {titleCase(tournament.format.replace(/_/g, " "))}
          </div>
          <h1 style={{ marginTop: 12 }}>{tournament.title}</h1>
          {tournament.summary ? (
            <p className="lede">{tournament.summary}</p>
          ) : null}
          <div className="cluster" style={{ marginTop: 16 }}>
            <StatusText tone={open ? "open" : tournament.status === "live" ? "live" : "default"}>
              {open
                ? "Registration open"
                : tournament.status === "registration"
                  ? "Registration closed"
                  : titleCase(tournament.status)}
            </StatusText>
            <span className="faint mono">{entryCount} entrants</span>
            {view.championName ? (
              <span className="status status-live">Champion: {view.championName}</span>
            ) : null}
          </div>
        </div>
        {isManager ? (
          <div className="head-actions">
            <Link className="btn" href={`/admin/tournaments/${tournament.id}`}>
              Manage tournament
            </Link>
          </div>
        ) : null}
      </div>

      <Notice notice={messages.notice} error={messages.error} />

      <div className="split" style={{ marginTop: 12 }}>
        <div>
          <div className="section" style={{ paddingTop: 12 }}>
            <div className="section-head">
              <h2>{tournament.format === "round_robin" ? "Schedule and standings" : "Bracket"}</h2>
              {tournament.best_of > 1 ? (
                <span className="more">Best of {tournament.best_of}</span>
              ) : null}
            </div>
            <BracketBoard view={view} />

            {tournament.format === "round_robin" && view.standings.length > 0 ? (
              <div style={{ marginTop: 34 }}>
                <div className="section-head">
                  <h2>Standings</h2>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Participant</th>
                        <th>P</th>
                        <th>W</th>
                        <th>L</th>
                        <th>Diff</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.standings.map((row, index) => (
                        <tr key={row.entry}>
                          <td className="num">{index + 1}</td>
                          <td>{view.entryNames.get(row.entry) ?? "Entrant"}</td>
                          <td className="num">{row.played}</td>
                          <td className="num">{row.wins}</td>
                          <td className="num">{row.losses}</td>
                          <td className="num">{row.difference > 0 ? `+${row.difference}` : row.difference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div style={{ marginTop: 40 }}>
              <div className="section-head">
                <h2>Participants</h2>
                <span className="more">{entryCount} of {tournament.max_participants ?? "—"} places</span>
              </div>
              {view.entries.length === 0 ? (
                <p className="hint">No one has registered yet.</p>
              ) : (
                <div className="rows" style={{ borderTop: 0 }}>
                  {view.entries.map((entry) => (
                    <div className="row-plain" key={entry.id} style={{ padding: "10px 0" }}>
                      <span>
                        {entry.seed ? (
                          <span className="mono faint" style={{ marginRight: 12 }}>
                            {String(entry.seed).padStart(2, "0")}
                          </span>
                        ) : null}
                        {entry.display_name}
                        {entry.team_id ? <span className="chip" style={{ marginLeft: 10 }}>team</span> : null}
                      </span>
                      <span className="status">{titleCase(entry.status)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {tournament.rules ? (
              <div style={{ marginTop: 44 }}>
                <div className="section-head">
                  <h2>Rules</h2>
                </div>
                <Markdown text={tournament.rules} />
              </div>
            ) : null}
          </div>
        </div>

        <aside className="detail-aside">
          <div className="panel">
            <div className="panel-head">
              <h3>Entry</h3>
              <StatusText>{tournament.participation === "team" ? `Teams of ${tournament.team_size}` : "Solo"}</StatusText>
            </div>
            <DefinitionList
              items={[
                ...(tournament.starts_at
                  ? [{ term: "Starts", value: `${formatDateTime(tournament.starts_at)} UTC` }]
                  : []),
                ...(tournament.registration_closes_at
                  ? [
                      {
                        term: "Closes",
                        value: `${formatDateTime(tournament.registration_closes_at)} UTC`,
                      },
                    ]
                  : []),
                ...(tournament.prize ? [{ term: "Prize", value: tournament.prize }] : []),
              ]}
            />

            {myEntry && myEntry.status !== "withdrawn" ? (
              <div className="stack stack-md" style={{ marginTop: 12 }}>
                <p className="meta" style={{ margin: 0 }}>
                  You are registered as <strong style={{ color: "var(--text)" }}>{myEntry.display_name}</strong>.
                </p>
                {!tournament.bracket_generated_at ? (
                  <form action={withdrawTournamentEntryAction}>
                    <input type="hidden" name="slug" value={tournament.slug} />
                    <input type="hidden" name="entry_id" value={myEntry.id} />
                    <SubmitButton className="btn btn-danger btn-block" pendingLabel="Withdrawing…">
                      Withdraw
                    </SubmitButton>
                  </form>
                ) : (
                  <p className="hint" style={{ margin: 0 }}>
                    The bracket is seeded. Contact an event manager to withdraw.
                  </p>
                )}
              </div>
            ) : !viewer ? (
              <div className="stack stack-md" style={{ marginTop: 12 }}>
                <p className="hint" style={{ margin: 0 }}>Sign in with Discord to enter.</p>
                <Link className="btn btn-primary btn-block" href={`/login?next=/tournaments/${tournament.slug}`}>
                  Sign in
                </Link>
              </div>
            ) : !viewer.isMember ? (
              <div className="stack stack-md" style={{ marginTop: 12 }}>
                <p className="hint" style={{ margin: 0 }}>
                  Entries are limited to Atlas Discord members.
                </p>
                {settings.community_discord_url ? (
                  <a className="btn btn-primary btn-block" href={settings.community_discord_url} target="_blank" rel="noreferrer noopener">
                    Join the Discord
                  </a>
                ) : null}
              </div>
            ) : !open ? (
              <p className="hint" style={{ marginTop: 12 }}>
                Registration is closed for this tournament.
              </p>
            ) : tournament.participation === "team" ? (
              <form action={registerForTournamentAction} className="stack stack-md" style={{ marginTop: 12 }}>
                <input type="hidden" name="slug" value={tournament.slug} />
                <label className="field">
                  <span>Team name</span>
                  <input className="input" name="team_name" maxLength={60} required />
                </label>
                <label className="field">
                  <span>Teammate Discord IDs</span>
                  <textarea
                    className="textarea"
                    name="roster"
                    style={{ minHeight: 84 }}
                    placeholder={"One ID per line.\nYou are added automatically as captain."}
                  />
                  <span className="hint">
                    This team needs {tournament.team_size} members in total, including you.
                  </span>
                </label>
                <SubmitButton pendingLabel="Registering…">Register team</SubmitButton>
              </form>
            ) : (
              <form action={registerForTournamentAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="slug" value={tournament.slug} />
                <SubmitButton pendingLabel="Registering…">Register</SubmitButton>
              </form>
            )}
          </div>
          <p className="hint" style={{ marginTop: 14 }}>
            Match times and results are published on this page and mirrored to Discord by Iris.
          </p>
        </aside>
      </div>
    </div>
  );
}
