import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  getHackathonBySlug,
  leaderboard,
  listHackathonTeams,
  listSubmissions,
  myHackathonTeam,
  mySubmission,
} from "@/lib/hackathons";
import { getViewer } from "@/lib/auth/viewer";
import { getSettings } from "@/lib/settings";
import {
  createHackathonTeamAction,
  joinHackathonTeamAction,
  leaveHackathonTeamAction,
  registerForHackathonAction,
} from "@/lib/actions/hackathons";
import { formatDateTime, titleCase, truncate } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { SubmitButton } from "@/components/submit-button";
import { DefinitionList, Notice, StatusText } from "@/components/ui";
import { BackLink } from "@/components/back-link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const hackathon = await getHackathonBySlug(slug);
  return { title: hackathon?.title ?? "Hackathon" };
}

export default async function HackathonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const [{ slug }, messages] = await Promise.all([params, searchParams]);
  // One wave for the hackathon and the viewer.
  const [hackathon, viewer] = await Promise.all([getHackathonBySlug(slug), getViewer()]);
  if (!hackathon) notFound();
  const [settings, teams, submissions, myTeam, submission] = await Promise.all([
    getSettings(),
    listHackathonTeams(hackathon.id),
    listSubmissions(hackathon.id),
    viewer ? myHackathonTeam(hackathon.id, viewer.member.discord_id) : Promise.resolve(null),
    viewer ? mySubmission(hackathon.id, viewer.member.discord_id) : Promise.resolve(null),
  ]);

  const open = ["registration", "active"].includes(hackathon.status);
  const canSubmit =
    open &&
    (!hackathon.submission_deadline || hackathon.submission_deadline.getTime() > Date.now());
  const showSubmissions = ["judging", "completed"].includes(hackathon.status);
  const board = hackathon.status === "completed" ? await leaderboard(hackathon.id) : [];

  return (
    <div className="shell page page-hackathons">
      <BackLink href="/compete#hackathons" label="Compete" />
      <div className="page-head" style={{ marginTop: 12 }}>
        <div>
          <div className="eyebrow">{hackathon.theme ?? "Build sprint"}</div>
          <h1 style={{ marginTop: 12 }}>{hackathon.title}</h1>
          {hackathon.summary ? <p className="lede">{hackathon.summary}</p> : null}
          <div className="cluster" style={{ marginTop: 16 }}>
            <StatusText tone={open ? "open" : "default"}>{titleCase(hackathon.status)}</StatusText>
            <span className="mono faint">{teams.length} teams</span>
            <span className="mono faint">{submissions.length} submissions</span>
          </div>
        </div>
        {viewer && canSubmit ? (
          <div className="head-actions">
            <Link className="btn btn-primary" href={`/hackathons/${hackathon.slug}/submit`}>
              {submission ? "Edit your submission" : "Submit a project"}
            </Link>
          </div>
        ) : null}
      </div>

      <Notice notice={messages.notice} error={messages.error} />

      <div className="split">
        <div>
          <DefinitionList
            items={[
              ...(hackathon.registration_closes_at
                ? [{ term: "Registration", value: `Closes ${formatDateTime(hackathon.registration_closes_at)} UTC` }]
                : []),
              ...(hackathon.submission_deadline
                ? [{ term: "Submissions", value: `Close ${formatDateTime(hackathon.submission_deadline)} UTC` }]
                : []),
              ...(hackathon.judging_starts_at
                ? [{ term: "Judging", value: `Starts ${formatDateTime(hackathon.judging_starts_at)} UTC` }]
                : []),
              ...(hackathon.results_at
                ? [{ term: "Results", value: `${formatDateTime(hackathon.results_at)} UTC` }]
                : []),
              { term: "Teams", value: `Up to ${hackathon.max_team_size} people` },
              ...(hackathon.prizes ? [{ term: "Prizes", value: hackathon.prizes }] : []),
            ]}
          />

          {hackathon.description ? (
            <div style={{ marginTop: 34 }}>
              <Markdown text={hackathon.description} />
            </div>
          ) : null}

          {hackathon.judging_criteria.length > 0 ? (
            <div style={{ marginTop: 38 }}>
              <div className="section-head">
                <h2>Judging criteria</h2>
              </div>
              <div className="rows" style={{ borderTop: 0 }}>
                {hackathon.judging_criteria.map((criterion) => (
                  <div className="row-plain" key={criterion.key} style={{ padding: "9px 0" }}>
                    <span>{criterion.label}</span>
                    <span className="mono faint">{criterion.max} pts</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {hackathon.rules ? (
            <div style={{ marginTop: 38 }}>
              <div className="section-head">
                <h2>Rules</h2>
              </div>
              <Markdown text={hackathon.rules} />
            </div>
          ) : null}

          <div style={{ marginTop: 44 }}>
            <div className="section-head">
              <h2>Teams</h2>
              <span className="more">{teams.length} formed</span>
            </div>
            {teams.length === 0 ? (
              <p className="hint">No teams have formed yet. You can start one.</p>
            ) : (
              <div className="rows" style={{ borderTop: 0 }}>
                {teams.map((team) => {
                  const full = team.members.length >= hackathon.max_team_size;
                  const mine = viewer
                    ? team.members.some((member) => member.discord_id === viewer.member.discord_id)
                    : false;
                  return (
                    <div className="row-plain" key={team.id} style={{ alignItems: "center" }}>
                      <div>
                        <div className="row-title" style={{ fontSize: "var(--text-sm)" }}>{team.name}</div>
                        <div className="row-sub" style={{ marginTop: 2 }}>
                          {team.members
                            .map((member) => member.global_name || member.username)
                            .join(", ")}
                        </div>
                      </div>
                      <div className="actions-cell">
                        <span className="mono faint">
                          {team.members.length}/{hackathon.max_team_size}
                        </span>
                        {viewer?.isMember && open && !mine && !full && !myTeam ? (
                          <form action={joinHackathonTeamAction} className="inline-form">
                            <input type="hidden" name="slug" value={hackathon.slug} />
                            <input type="hidden" name="team_id" value={team.id} />
                            <SubmitButton className="btn btn-sm" pendingLabel="Joining…">
                              Join
                            </SubmitButton>
                          </form>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {showSubmissions && submissions.length > 0 ? (
            <div style={{ marginTop: 44 }}>
              <div className="section-head">
                <h2>{hackathon.status === "completed" ? "Results" : "Submissions"}</h2>
              </div>
              <div className="rows" style={{ borderTop: 0 }}>
                {(board.length > 0 ? board : submissions).map((item) => (
                  <div className="row-plain" key={item.id} style={{ alignItems: "baseline" }}>
                    <div>
                      <div className="row-title" style={{ fontSize: "var(--text-sm)" }}>
                        {item.title}
                        {item.status === "winner" ? (
                          <span style={{ color: "var(--accent)" }}> · Winner</span>
                        ) : item.status === "finalist" ? (
                          <span className="faint"> · Finalist</span>
                        ) : null}
                      </div>
                      <div className="row-sub" style={{ marginTop: 2 }}>
                        {truncate(item.summary, 220)}
                      </div>
                      <div className="chips" style={{ marginTop: 8 }}>
                        {item.team_name ? <span className="chip">{item.team_name}</span> : null}
                        {item.repo_url ? (
                          <a className="chip" href={item.repo_url} target="_blank" rel="noreferrer noopener">
                            Repository ↗
                          </a>
                        ) : null}
                        {item.demo_url ? (
                          <a className="chip" href={item.demo_url} target="_blank" rel="noreferrer noopener">
                            Demo ↗
                          </a>
                        ) : null}
                      </div>
                    </div>
                    <span className="mono faint">
                      {item.average_score !== null && item.average_score !== undefined
                        ? `${item.average_score} pts`
                        : titleCase(item.status.replace(/_/g, " "))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <aside className="detail-aside">
          <div className="panel">
            <div className="panel-head">
              <h3>Your participation</h3>
              <StatusText>{myTeam ? "Registered" : "Not registered"}</StatusText>
            </div>

            {!viewer ? (
              <div className="stack stack-md">
                <p className="hint" style={{ margin: 0 }}>Sign in to take part.</p>
                <Link className="btn btn-primary btn-block" href={`/login?next=/hackathons/${hackathon.slug}`}>
                  Sign in
                </Link>
              </div>
            ) : !viewer.isMember ? (
              <div className="stack stack-md">
                <p className="hint" style={{ margin: 0 }}>
                  Hackathons are open to Atlas Discord members.
                </p>
                {settings.community_discord_url ? (
                  <a className="btn btn-primary btn-block" href={settings.community_discord_url} target="_blank" rel="noreferrer noopener">
                    Join the Discord
                  </a>
                ) : null}
              </div>
            ) : myTeam ? (
              <div className="stack stack-md">
                <p className="meta" style={{ margin: 0 }}>
                  Team <strong style={{ color: "var(--text)" }}>{myTeam.name}</strong> ·{" "}
                  {myTeam.size}/{hackathon.max_team_size} members · you are {myTeam.role}
                </p>
                {submission ? (
                  <p className="hint" style={{ margin: 0 }}>
                    Submission: {submission.title} ({titleCase(submission.status.replace(/_/g, " "))})
                  </p>
                ) : (
                  <p className="hint" style={{ margin: 0 }}>No submission from your team yet.</p>
                )}
                {canSubmit ? (
                  <Link className="btn btn-primary btn-block" href={`/hackathons/${hackathon.slug}/submit`}>
                    {submission ? "Edit submission" : "Create submission"}
                  </Link>
                ) : null}
                {open ? (
                  <form action={leaveHackathonTeamAction}>
                    <input type="hidden" name="slug" value={hackathon.slug} />
                    <SubmitButton className="btn btn-sm btn-block" pendingLabel="Leaving…">
                      Leave team
                    </SubmitButton>
                  </form>
                ) : null}
              </div>
            ) : (
              <div className="stack stack-md">
                <p className="hint" style={{ margin: 0 }}>
                  {open
                    ? "Register to join a team or build alone. A solo registration creates a one-person team."
                    : "Registration is closed for this hackathon."}
                </p>
                {open ? (
                  <>
                    <form action={registerForHackathonAction}>
                      <input type="hidden" name="slug" value={hackathon.slug} />
                      <SubmitButton className="btn btn-primary btn-block" pendingLabel="Registering…">
                        Register
                      </SubmitButton>
                    </form>
                    <form action={createHackathonTeamAction} className="stack stack-sm">
                      <input type="hidden" name="slug" value={hackathon.slug} />
                      <label className="field">
                        <span>Or start a team</span>
                        <input className="input" name="team_name" maxLength={60} placeholder="Team name" required />
                      </label>
                      <SubmitButton className="btn btn-block" pendingLabel="Creating…">
                        Create team
                      </SubmitButton>
                    </form>
                  </>
                ) : null}
              </div>
            )}
          </div>
          <p className="hint" style={{ marginTop: 14 }}>
            Judging uses the published criteria. Scores and reviews are visible to organisers only
            until results are published.
          </p>
        </aside>
      </div>
    </div>
  );
}
