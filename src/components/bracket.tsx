import type { BracketView } from "@/lib/tournaments/service";
import type { MatchRow } from "@/lib/tournaments/service";
import { formatDateTime } from "@/lib/format";

function nameOf(view: BracketView, id: string | null): string {
  if (!id) return "TBD";
  return view.entryNames.get(id) ?? "Entrant";
}

function Match({ view, match }: { view: BracketView; match: MatchRow }) {
  const scoreA = match.score_a;
  const scoreB = match.score_b;
  const wonA = match.winner_entry && match.winner_entry === match.entry_a;
  const wonB = match.winner_entry && match.winner_entry === match.entry_b;
  return (
    <div className="match">
      <div className="match-head">
        <span>{match.label}</span>
        <span>{match.best_of > 1 ? `Bo${match.best_of}` : "Bo1"}</span>
      </div>
      <div
        className={`match-row ${wonA ? "won" : match.status === "completed" ? "lost" : ""}`}
      >
        <span>{nameOf(view, match.entry_a)}</span>
        <span className="match-score">{scoreA ?? "–"}</span>
      </div>
      <div
        className={`match-row ${wonB ? "won" : match.status === "completed" ? "lost" : ""}`}
      >
        <span>{nameOf(view, match.entry_b)}</span>
        <span className="match-score">{scoreB ?? "–"}</span>
      </div>
      <div className="match-state">
        {match.status === "completed"
          ? "Final"
          : match.status === "cancelled"
            ? "No match"
            : match.scheduled_at
              ? formatDateTime(match.scheduled_at)
              : match.status === "ready"
                ? "Ready"
                : "Waiting"}
      </div>
    </div>
  );
}

function Columns({
  view,
  matches,
}: {
  view: BracketView;
  matches: MatchRow[];
}) {
  const byRound = new Map<number, MatchRow[]>();
  for (const match of matches) {
    const list = byRound.get(match.round) ?? [];
    list.push(match);
    byRound.set(match.round, list);
  }
  return (
    <div className="bracket">
      {[...byRound.entries()]
        .sort(([a], [b]) => a - b)
        .map(([round, list]) => (
          <div className="bracket-col" key={round}>
            <div className="bracket-col-head">{list[0]?.label ?? `Round ${round}`}</div>
            {list.map((match) => (
              <Match key={match.id} view={view} match={match} />
            ))}
          </div>
        ))}
    </div>
  );
}

export function BracketBoard({ view }: { view: BracketView }) {
  const winners = view.matches.filter((match) => match.bracket === "winners");
  const losers = view.matches.filter((match) => match.bracket === "losers");
  const finals = view.matches.filter((match) => match.bracket === "grand_final");
  const roundRobin = view.matches.filter((match) => match.bracket === "round_robin");

  if (view.matches.length === 0) {
    return (
      <p className="hint">
        The bracket has not been generated yet. It appears here as soon as an event manager seeds
        the participants.
      </p>
    );
  }

  return (
    <div className="stack" style={{ gap: 34 }}>
      {winners.length > 0 ? (
        <div>
          <div className="eyebrow" style={{ marginBottom: 14 }}>
            Winners bracket
          </div>
          <Columns view={view} matches={winners} />
        </div>
      ) : null}
      {losers.length > 0 ? (
        <div>
          <div className="eyebrow" style={{ marginBottom: 14 }}>
            Losers bracket
          </div>
          <Columns view={view} matches={losers} />
        </div>
      ) : null}
      {roundRobin.length > 0 ? (
        <div>
          <div className="eyebrow" style={{ marginBottom: 14 }}>
            Match schedule
          </div>
          <Columns view={view} matches={roundRobin} />
        </div>
      ) : null}
      {finals.length > 0 ? (
        <div>
          <div className="eyebrow" style={{ marginBottom: 14 }}>
            Final
          </div>
          <Columns view={view} matches={finals} />
        </div>
      ) : null}
    </div>
  );
}
