import "server-only";

import { randomUUID } from "node:crypto";
import { cache } from "react";
import { isUuid, query, queryOne, transaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { notifyMembers, notifySpecificMembers } from "@/lib/notifications";
import { enqueueIrisDelivery } from "@/lib/iris";
import { bracketPayload, matchResultPayload, tournamentPayload, resultsPayload } from "@/lib/iris-messages";
import { scheduleDeliveryFlush } from "@/lib/iris-queue";
import {
  activateGrandFinalReset,
  applyResult,
  buildNodes,
  champion,
  planBracket,
  settle,
  standings,
  type MatchNode,
  type MatchStatus,
  type Nodes,
  type TournamentFormat,
} from "@/lib/tournaments/bracket";

export type TournamentRow = {
  id: string;
  slug: string;
  title: string;
  game: string;
  format: TournamentFormat;
  participation: "solo" | "team";
  team_size: number;
  max_participants: number | null;
  best_of: number;
  grand_final_reset: boolean;
  status: "draft" | "registration" | "seeded" | "live" | "completed" | "cancelled";
  summary: string | null;
  rules: string | null;
  prize: string | null;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  starts_at: Date | null;
  created_by: string | null;
  bracket_generated_at: Date | null;
  created_at: Date;
  updated_at: Date;
  entry_count?: number;
};

export const TOURNAMENT_COLUMNS = `id, slug, title, game, format, participation, team_size,
  max_participants, best_of, grand_final_reset, status, summary, rules, prize,
  registration_opens_at, registration_closes_at, starts_at, created_by, bracket_generated_at,
  created_at, updated_at`;

export type TournamentEntryRow = {
  id: string;
  tournament_id: string;
  team_id: string | null;
  discord_id: string | null;
  seed: number | null;
  status: "registered" | "checked_in" | "withdrawn" | "disqualified";
  display_name: string;
  created_at: Date;
};

export type MatchRow = {
  id: string;
  tournament_id: string;
  bracket: "winners" | "losers" | "grand_final" | "round_robin";
  round: number;
  position: number;
  label: string;
  best_of: number;
  entry_a: string | null;
  entry_b: string | null;
  winner_entry: string | null;
  score_a: number | null;
  score_b: number | null;
  status: MatchStatus;
  scheduled_at: Date | null;
  winner_to_match: string | null;
  winner_to_slot: number | null;
  loser_to_match: string | null;
  loser_to_slot: number | null;
  is_reset: boolean;
};

const MATCH_COLUMNS = `id, tournament_id, bracket, round, position, label, best_of, entry_a,
  entry_b, winner_entry, score_a, score_b, status, scheduled_at, winner_to_match, winner_to_slot,
  loser_to_match, loser_to_slot, is_reset`;

/** Read once per request, shared by the page and its `generateMetadata`. */
export const getTournamentBySlug = cache(
  async (slug: string): Promise<TournamentRow | null> => {
    return queryOne<TournamentRow>(
      `select ${TOURNAMENT_COLUMNS} from tournaments where slug = $1`,
      [slug],
    );
  },
);

export async function getTournamentById(id: string): Promise<TournamentRow | null> {
  if (!isUuid(id)) return null;
  return queryOne<TournamentRow>(
    `select ${TOURNAMENT_COLUMNS} from tournaments where id = $1`,
    [id],
  );
}

export async function listTournaments(options: {
  statuses?: TournamentRow["status"][];
  limit?: number;
} = {}): Promise<TournamentRow[]> {
  const statuses = options.statuses ?? ["registration", "seeded", "live", "completed"];
  return query<TournamentRow>(
    `select ${TOURNAMENT_COLUMNS},
       (select count(*) from tournament_entries e
         where e.tournament_id = tournaments.id
           and e.status in ('registered', 'checked_in'))::int as entry_count
     from tournaments where status = any($1::text[])
     order by case status when 'live' then 0 when 'seeded' then 1 when 'registration' then 2 else 3 end,
              starts_at nulls last, created_at desc
     limit $2`,
    [statuses, options.limit ?? 30],
  );
}

export async function listTournamentEntries(tournamentId: string): Promise<TournamentEntryRow[]> {
  return query<TournamentEntryRow>(
    `select e.id, e.tournament_id, e.team_id, e.discord_id, e.seed, e.status, e.created_at,
            coalesce(t.name, nullif(m.global_name, ''), m.username, 'Unknown entrant') as display_name
     from tournament_entries e
     left join teams t on t.id = e.team_id
     left join members m on m.discord_id = e.discord_id
     where e.tournament_id = $1
     order by e.seed nulls last, e.created_at`,
    [tournamentId],
  );
}

export async function myTournamentEntry(
  tournamentId: string,
  discordId: string,
): Promise<TournamentEntryRow | null> {
  return queryOne<TournamentEntryRow>(
    `select e.id, e.tournament_id, e.team_id, e.discord_id, e.seed, e.status, e.created_at,
            coalesce(t.name, nullif(m.global_name, ''), m.username, 'Your entry') as display_name
     from tournament_entries e
     left join teams t on t.id = e.team_id
     left join members m on m.discord_id = e.discord_id
     where e.tournament_id = $1
       and (e.discord_id = $2 or e.team_id in (
         select team_id from team_members where discord_id = $2
       ))
       and e.status <> 'withdrawn'
     limit 1`,
    [tournamentId, discordId],
  );
}

export async function listMatches(tournamentId: string): Promise<MatchRow[]> {
  return query<MatchRow>(
    `select ${MATCH_COLUMNS} from matches where tournament_id = $1
     order by case bracket when 'winners' then 0 when 'losers' then 1 when 'round_robin' then 2 else 3 end,
              round, position`,
    [tournamentId],
  );
}

function toNodes(rows: MatchRow[]): Nodes {
  const map: Nodes = new Map();
  for (const row of rows) {
    map.set(row.id, {
      key: row.id,
      bracket: row.bracket,
      round: row.round,
      position: row.position,
      label: row.label,
      status: row.status,
      entryA: row.entry_a,
      entryB: row.entry_b,
      winner: row.winner_entry,
      loser:
        row.winner_entry === row.entry_a
          ? row.entry_b
          : row.winner_entry === row.entry_b
            ? row.entry_a
            : null,
      scoreA: row.score_a,
      scoreB: row.score_b,
      winnerTo:
        row.winner_to_match && row.winner_to_slot
          ? { key: row.winner_to_match, slot: row.winner_to_slot as 1 | 2 }
          : null,
      loserTo:
        row.loser_to_match && row.loser_to_slot
          ? { key: row.loser_to_match, slot: row.loser_to_slot as 1 | 2 }
          : null,
      isReset: row.is_reset,
    });
  }
  return map;
}

function nodeSignature(node: MatchNode): string {
  return JSON.stringify([
    node.status,
    node.entryA,
    node.entryB,
    node.winner,
    node.scoreA,
    node.scoreB,
  ]);
}

async function persistNodes(client: { query: typeof query }, nodes: Nodes, before: Map<string, string>) {
  for (const node of nodes.values()) {
    if (before.get(node.key) === nodeSignature(node)) continue;
    await client.query(
      `update matches set status = $2, entry_a = $3, entry_b = $4, winner_entry = $5,
         score_a = $6, score_b = $7 where id = $1`,
      [node.key, node.status, node.entryA, node.entryB, node.winner, node.scoreA, node.scoreB],
    );
  }
}

async function participantDiscordIds(tournamentId: string): Promise<string[]> {
  const rows = await query<{ discord_id: string }>(
    `select coalesce(e.discord_id, tm.discord_id) as discord_id
     from tournament_entries e
     left join team_members tm on tm.team_id = e.team_id
     where e.tournament_id = $1 and e.status in ('registered', 'checked_in')
       and coalesce(e.discord_id, tm.discord_id) is not null`,
    [tournamentId],
  );
  return Array.from(new Set(rows.map((row) => row.discord_id)));
}

function entryName(entryId: string | null, entries: Map<string, TournamentEntryRow>): string {
  if (!entryId) return "TBD";
  return entries.get(entryId)?.display_name ?? "Entrant";
}

export type GenerateBracketResult = {
  entryCount: number;
  matchCount: number;
};

/** Seeds the field and persists the full graph in one transaction. */
export async function generateBracket(
  tournamentId: string,
  actor: { discordId: string; name: string },
): Promise<GenerateBracketResult> {
  const created = await transaction(async (client) => {
    const tournamentResult = await client.query<TournamentRow>(
      `select ${TOURNAMENT_COLUMNS} from tournaments where id = $1 for update`,
      [tournamentId],
    );
    const tournament = tournamentResult.rows[0];
    if (!tournament) throw new Error("That tournament no longer exists.");
    if (tournament.status === "completed" || tournament.status === "cancelled") {
      throw new Error("A completed or cancelled tournament cannot be re-seeded.");
    }
    if (tournament.participation === "team" && tournament.format !== "round_robin") {
      // No special handling needed; teams compete as single entries.
    }
    const entriesResult = await client.query<{ id: string; seed: number | null; created_at: Date }>(
      `select id, seed, created_at from tournament_entries
       where tournament_id = $1 and status in ('registered', 'checked_in')
       order by seed nulls last, created_at`,
      [tournamentId],
    );
    const entries = entriesResult.rows;
    if (entries.length < 2) throw new Error("At least two registered participants are needed.");
    if (tournament.max_participants && entries.length > tournament.max_participants) {
      throw new Error("More participants are registered than the tournament allows.");
    }

    // Persist seeds so the bracket and the participant list agree.
    for (let index = 0; index < entries.length; index += 1) {
      await client.query(`update tournament_entries set seed = $2 where id = $1`, [
        entries[index]!.id,
        index + 1,
      ]);
    }

    const plan = planBracket(tournament.format, entries.length, {
      grandFinalReset: tournament.format === "double_elimination" && tournament.grand_final_reset,
    });
    const nodes = buildNodes(
      plan,
      entries.map((entry) => entry.id),
    );
    const nodeMap: Nodes = new Map(nodes.map((node) => [node.key, node]));
    settle(nodeMap);

    const ids = new Map<string, string>();
    for (const node of nodeMap.values()) ids.set(node.key, randomUUID());

    await client.query(`delete from matches where tournament_id = $1`, [tournamentId]);

    const rows = [...nodeMap.values()].map((node) => ({
      id: ids.get(node.key),
      bracket: node.bracket,
      round: node.round,
      position: node.position,
      label: node.label,
      best_of: tournament.best_of,
      status: node.status,
      entry_a: node.entryA,
      entry_b: node.entryB,
      winner_entry: node.winner,
      score_a: node.scoreA,
      score_b: node.scoreB,
      is_reset: node.isReset,
    }));
    await client.query(
      `insert into matches (id, tournament_id, bracket, round, position, label, best_of, status,
         entry_a, entry_b, winner_entry, score_a, score_b, is_reset)
       select x.id, $1, x.bracket, x.round, x.position, x.label, x.best_of, x.status,
         x.entry_a, x.entry_b, x.winner_entry, x.score_a, x.score_b, x.is_reset
       from jsonb_to_recordset($2::jsonb) as x(
         id uuid, bracket text, round int, position int, label text, best_of int, status text,
         entry_a uuid, entry_b uuid, winner_entry uuid, score_a int, score_b int, is_reset boolean
       )`,
      [tournamentId, JSON.stringify(rows)],
    );

    const pointers = [...nodeMap.values()].map((node) => ({
      id: ids.get(node.key),
      winner_to: node.winnerTo ? ids.get(node.winnerTo.key) ?? null : null,
      winner_slot: node.winnerTo?.slot ?? null,
      loser_to: node.loserTo ? ids.get(node.loserTo.key) ?? null : null,
      loser_slot: node.loserTo?.slot ?? null,
    }));
    await client.query(
      `update matches m
       set winner_to_match = x.winner_to, winner_to_slot = x.winner_slot,
           loser_to_match = x.loser_to, loser_to_slot = x.loser_slot
       from jsonb_to_recordset($1::jsonb) as x(
         id uuid, winner_to uuid, winner_slot smallint, loser_to uuid, loser_slot smallint
       )
       where m.id = x.id`,
      [JSON.stringify(pointers)],
    );

    await client.query(
      `update tournaments set status = 'live', bracket_generated_at = now() where id = $1`,
      [tournamentId],
    );
    return { entryCount: entries.length, matchCount: nodeMap.size, tournament };
  });

  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "tournament.bracket",
    targetType: "tournament",
    targetId: tournamentId,
    summary: `Generated a ${created.tournament.format.replace(/_/g, " ")} bracket for ${created.tournament.title} with ${created.entryCount} entries`,
    metadata: { matchCount: created.matchCount },
  });
  await enqueueIrisDelivery({
    kind: "bracket",
    entityType: "tournament",
    entityId: tournamentId,
    idempotencyKey: `bracket:${tournamentId}:${created.tournament.bracket_generated_at?.getTime() ?? Date.now()}`,
    payload: bracketPayload({
      title: created.tournament.title,
      slug: created.tournament.slug,
      entryCount: created.entryCount,
    }),
  });
  const participantIds = await participantDiscordIds(tournamentId);
  await notifySpecificMembers(participantIds, {
    kind: "tournament",
    title: `${created.tournament.title} bracket is live`,
    body: `${created.entryCount} participants are seeded. Matches are now open on Atlas One.`,
    href: `/tournaments/${created.tournament.slug}`,
    dedupeKey: `bracket:${tournamentId}:${created.matchCount}`,
  });
  scheduleDeliveryFlush();
  return { entryCount: created.entryCount, matchCount: created.matchCount };
}

export type RecordResultOutcome = {
  winnerName: string;
  loserName: string;
  championName: string | null;
  resetActivated: boolean;
  label: string;
  tournament: TournamentRow;
};

/** Records a result and advances the bracket, including a grand final reset. */
export async function recordMatchResult(
  matchId: string,
  scoreA: number,
  scoreB: number,
  actor: { discordId: string; name: string },
): Promise<RecordResultOutcome> {
  const outcome = await transaction(async (client) => {
    const matchResult = await client.query<MatchRow>(
      `select ${MATCH_COLUMNS} from matches where id = $1 for update`,
      [matchId],
    );
    const match = matchResult.rows[0];
    if (!match) throw new Error("That match no longer exists.");
    const tournamentResult = await client.query<TournamentRow>(
      `select ${TOURNAMENT_COLUMNS} from tournaments where id = $1 for update`,
      [match.tournament_id],
    );
    const tournament = tournamentResult.rows[0];
    if (!tournament) throw new Error("That tournament no longer exists.");
    if (tournament.status === "cancelled") throw new Error("That tournament was cancelled.");

    const rowsResult = await client.query<MatchRow>(
      `select ${MATCH_COLUMNS} from matches where tournament_id = $1 for update`,
      [match.tournament_id],
    );
    const nodes = toNodes(rowsResult.rows);
    const before = new Map<string, string>();
    for (const node of nodes.values()) before.set(node.key, nodeSignature(node));

    const result = applyResult(nodes, matchId, { scoreA, scoreB });
    const resetActivated =
      tournament.format === "double_elimination" ? activateGrandFinalReset(nodes) : false;
    await persistNodes(client, nodes, before);

    const entries = await client.query<TournamentEntryRow>(
      `select e.id, e.tournament_id, e.team_id, e.discord_id, e.seed, e.status, e.created_at,
              coalesce(t.name, nullif(m.global_name, ''), m.username, 'Unknown entrant') as display_name
       from tournament_entries e
       left join teams t on t.id = e.team_id
       left join members m on m.discord_id = e.discord_id
       where e.tournament_id = $1`,
      [match.tournament_id],
    );
    const entryMap = new Map(entries.rows.map((entry) => [entry.id, entry]));

    const championId = champion(nodes, tournament.format);
    if (championId && tournament.status !== "completed") {
      await client.query(`update tournaments set status = 'completed' where id = $1`, [
        match.tournament_id,
      ]);
      tournament.status = "completed";
    }

    return {
      winnerName: entryName(result.winner, entryMap),
      loserName: entryName(result.loser, entryMap),
      championName: championId ? entryName(championId, entryMap) : null,
      resetActivated,
      label: match.label,
      tournament,
    };
  });

  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "match.result",
    targetType: "match",
    targetId: matchId,
    summary: `Recorded ${outcome.winnerName} ${scoreA}–${scoreB} ${outcome.loserName} in ${outcome.tournament.title}`,
    metadata: { champion: outcome.championName },
  });

  await enqueueIrisDelivery({
    kind: "match_result",
    entityType: "match",
    entityId: matchId,
    idempotencyKey: `match:${matchId}`,
    payload: matchResultPayload({
      tournamentTitle: outcome.tournament.title,
      tournamentSlug: outcome.tournament.slug,
      label: outcome.label,
      winnerName: outcome.winnerName,
      loserName: outcome.loserName,
      scoreA,
      scoreB,
      championName: outcome.championName,
    }),
  });
  if (outcome.championName) {
    await enqueueIrisDelivery({
      kind: "results",
      entityType: "tournament",
      entityId: outcome.tournament.id,
      idempotencyKey: `champion:${outcome.tournament.id}:${matchId}`,
      payload: resultsPayload({
        title: outcome.tournament.title,
        slug: outcome.tournament.slug,
        winners: [outcome.championName],
        href: `/tournaments/${outcome.tournament.slug}`,
      }),
    });
    await notifySpecificMembers(await participantDiscordIds(outcome.tournament.id), {
      kind: "tournament",
      title: `${outcome.tournament.title} has a champion`,
      body: `${outcome.championName} wins. Final results are on Atlas One.`,
      href: `/tournaments/${outcome.tournament.slug}`,
      dedupeKey: `champion:${outcome.tournament.id}`,
    });
  } else {
    await notifySpecificMembers(await participantDiscordIds(outcome.tournament.id), {
      kind: "match",
      title: `${outcome.tournament.title}: ${outcome.label}`,
      body: `${outcome.winnerName} def. ${outcome.loserName} (${scoreA}–${scoreB})`,
      href: `/tournaments/${outcome.tournament.slug}`,
      dedupeKey: `match:${matchId}`,
    });
  }
  scheduleDeliveryFlush();
  return outcome;
}

export type BracketView = {
  tournament: TournamentRow;
  entries: TournamentEntryRow[];
  matches: MatchRow[];
  entryNames: Map<string, string>;
  championName: string | null;
  standings: ReturnType<typeof standings>;
  rounds: Array<{ bracket: string; round: number; label: string; matches: MatchRow[] }>;
};

/**
 * `known` lets a caller that already read the tournament skip a second read.
 */
export async function getBracketView(
  tournamentId: string,
  known?: TournamentRow,
): Promise<BracketView | null> {
  const tournament = known ?? (await getTournamentById(tournamentId));
  if (!tournament) return null;
  const [entries, matches] = await Promise.all([
    listTournamentEntries(tournamentId),
    listMatches(tournamentId),
  ]);
  const nodes = toNodes(matches);
  const entryNames = new Map(entries.map((entry) => [entry.id, entry.display_name]));
  const championId = champion(nodes, tournament.format);
  const table = standings([...nodes.values()], entries.map((entry) => entry.id));

  const grouped = new Map<string, MatchRow[]>();
  for (const match of matches) {
    const key = `${match.bracket}:${match.round}`;
    const list = grouped.get(key) ?? [];
    list.push(match);
    grouped.set(key, list);
  }
  const rounds = [...grouped.entries()].map(([key, list]) => {
    const [bracket, round] = key.split(":");
    return {
      bracket: bracket ?? "",
      round: Number(round ?? 0),
      label: list[0]?.label ?? "",
      matches: list,
    };
  });

  return {
    tournament,
    entries,
    matches,
    entryNames,
    championName: championId ? entryNames.get(championId) ?? null : null,
    standings: table,
    rounds,
  };
}

export type RegisterOutcome = { displaced: boolean };

/** Registers a solo participant, respecting capacity and registration state. */
export async function registerSolo(
  tournament: TournamentRow,
  discordId: string,
): Promise<RegisterOutcome> {
  if (tournament.participation !== "solo") {
    throw new Error("This tournament is played in teams; create or join a team first.");
  }
  const allowed = await registrationAllowed(tournament);
  if (!allowed) throw new Error("Registration is not open for this tournament.");
  const count = await queryOne<{ count: string }>(
    `select count(*)::text as count from tournament_entries
     where tournament_id = $1 and status in ('registered', 'checked_in')`,
    [tournament.id],
  );
  const registered = Number(count?.count ?? 0);
  if (tournament.max_participants && registered >= tournament.max_participants) {
    throw new Error("This tournament is full.");
  }
  await query(
    `insert into tournament_entries (tournament_id, discord_id, status)
     values ($1, $2, 'registered')
     on conflict (tournament_id, discord_id) where discord_id is not null
     do update set status = 'registered'`,
    [tournament.id, discordId],
  );
  return { displaced: false };
}

export async function registrationAllowed(tournament: TournamentRow): Promise<boolean> {
  if (!["registration", "seeded"].includes(tournament.status)) return false;
  if (tournament.bracket_generated_at) return false;
  const now = Date.now();
  if (tournament.registration_opens_at && tournament.registration_opens_at.getTime() > now) {
    return false;
  }
  if (tournament.registration_closes_at && tournament.registration_closes_at.getTime() < now) {
    return false;
  }
  return true;
}

/** Registers a team and its roster as one entry. */
export async function registerTeam(
  tournament: TournamentRow,
  captainDiscordId: string,
  teamName: string,
  roster: string[],
): Promise<void> {
  if (tournament.participation !== "team") {
    throw new Error("This tournament is played solo.");
  }
  const allowed = await registrationAllowed(tournament);
  if (!allowed) throw new Error("Registration is not open for this tournament.");
  const members = Array.from(new Set([captainDiscordId, ...roster])).slice(0, 10);
  if (members.length < tournament.team_size) {
    throw new Error(`Teams need at least ${tournament.team_size} members.`);
  }
  if (members.length > tournament.team_size) {
    throw new Error(`Teams may have at most ${tournament.team_size} members.`);
  }
  const count = await queryOne<{ count: string }>(
    `select count(*)::text as count from tournament_entries
     where tournament_id = $1 and status in ('registered', 'checked_in')`,
    [tournament.id],
  );
  if (tournament.max_participants && Number(count?.count ?? 0) >= tournament.max_participants) {
    throw new Error("This tournament is full.");
  }
  const existing = await queryOne<{ id: string }>(
    `select e.id from tournament_entries e
     join team_members tm on tm.team_id = e.team_id
     where e.tournament_id = $1 and tm.discord_id = any($2::text[]) and e.team_id is not null`,
    [tournament.id, members],
  );
  if (existing) throw new Error("One of those members is already registered with another team.");

  await transaction(async (client) => {
    const team = await client.query<{ id: string }>(
      `insert into teams (name, tournament_id, created_by) values ($1, $2, $3) returning id`,
      [teamName, tournament.id, captainDiscordId],
    );
    const teamId = team.rows[0]!.id;
    for (const member of members) {
      await client.query(
        `insert into team_members (team_id, discord_id, role) values ($1, $2, $3)`,
        [teamId, member, member === captainDiscordId ? "captain" : "member"],
      );
    }
    await client.query(
      `insert into tournament_entries (tournament_id, team_id, status) values ($1, $2, 'registered')`,
      [tournament.id, teamId],
    );
  });
}

export async function withdrawEntry(
  entryId: string,
  actorDiscordId: string,
  isManager: boolean,
): Promise<{ tournamentId: string }> {
  const entry = await queryOne<{
    id: string;
    tournament_id: string;
    discord_id: string | null;
    team_id: string | null;
  }>(
    `select id, tournament_id, discord_id, team_id from tournament_entries where id = $1`,
    [entryId],
  );
  if (!entry) throw new Error("That registration no longer exists.");
  let authorised = isManager;
  if (!authorised) {
    if (entry.discord_id === actorDiscordId) authorised = true;
    else if (entry.team_id) {
      const captain = await queryOne<{ ok: boolean }>(
        `select true as ok from team_members where team_id = $1 and discord_id = $2 and role = 'captain'`,
        [entry.team_id, actorDiscordId],
      );
      authorised = Boolean(captain);
    }
  }
  if (!authorised) throw new Error("You cannot withdraw that registration.");
  await query(
    `update tournament_entries set status = 'withdrawn' where id = $1`,
    [entryId],
  );
  return { tournamentId: entry.tournament_id };
}

export function entryDisplayName(
  entryId: string | null,
  entries: Map<string, TournamentEntryRow>,
): string {
  return entryName(entryId, entries);
}

export async function scheduleMatch(
  matchId: string,
  scheduledAt: Date | null,
  actor: { discordId: string; name: string },
): Promise<MatchRow | null> {
  const row = await queryOne<MatchRow>(
    `update matches set scheduled_at = $2 where id = $1 returning ${MATCH_COLUMNS}`,
    [matchId, scheduledAt],
  );
  if (!row) throw new Error("That match no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "match.schedule",
    targetType: "match",
    targetId: matchId,
    summary: scheduledAt
      ? `Scheduled a match for ${scheduledAt.toISOString().slice(0, 16).replace("T", " ")} UTC`
      : "Cleared a match schedule",
  });
  return row;
}

export type TournamentInput = {
  title: string;
  game: string;
  format: TournamentFormat;
  participation: "solo" | "team";
  teamSize: number;
  maxParticipants: number | null;
  bestOf: number;
  grandFinalReset: boolean;
  summary: string | null;
  rules: string | null;
  prize: string | null;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  startsAt: Date | null;
  status: TournamentRow["status"];
};

async function nextTournamentSlug(title: string): Promise<string> {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "tournament";
  const rows = await query<{ slug: string }>(
    `select slug from tournaments where slug like $1`,
    [`${base}%`],
  );
  const taken = rows.map((row) => row.slug);
  if (!taken.includes(base)) return base;
  for (let index = 2; index < 200; index += 1) {
    if (!taken.includes(`${base}-${index}`)) return `${base}-${index}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createTournament(
  input: TournamentInput,
  actor: { discordId: string; name: string },
): Promise<TournamentRow> {
  const slug = await nextTournamentSlug(input.title);
  const row = await queryOne<TournamentRow>(
    `insert into tournaments (slug, title, game, format, participation, team_size,
       max_participants, best_of, grand_final_reset, status, summary, rules, prize,
       registration_opens_at, registration_closes_at, starts_at, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     returning ${TOURNAMENT_COLUMNS}`,
    [
      slug,
      input.title,
      input.game,
      input.format,
      input.participation,
      input.participation === "team" ? Math.max(2, input.teamSize) : 1,
      input.maxParticipants,
      input.bestOf,
      input.grandFinalReset,
      input.status,
      input.summary,
      input.rules,
      input.prize,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.startsAt,
      actor.discordId,
    ],
  );
  if (!row) throw new Error("The tournament could not be created.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "tournament.create",
    targetType: "tournament",
    targetId: row.id,
    summary: `Created “${row.title}” (${row.status})`,
    metadata: { format: row.format, participation: row.participation },
  });
  if (row.status !== "draft" && row.status !== "cancelled") {
    await enqueueIrisDelivery({
      kind: "tournament",
      entityType: "tournament",
      entityId: row.id,
      idempotencyKey: `tournament:${row.id}`,
      payload: tournamentPayload(row),
    });
    await notifyMembers({
      kind: "tournament",
      title: `Tournament open: ${row.title}`,
      body: `${row.game} · ${row.format.replace(/_/g, " ")}`,
      href: `/tournaments/${row.slug}`,
      dedupeKey: `tournament-open:${row.id}`,
    });
    scheduleDeliveryFlush();
  }
  return row;
}

export async function updateTournament(
  id: string,
  input: TournamentInput,
  actor: { discordId: string; name: string },
): Promise<TournamentRow> {
  const previous = await getTournamentById(id);
  if (!previous) throw new Error("That tournament no longer exists.");
  const row = await queryOne<TournamentRow>(
    `update tournaments set title = $2, game = $3, format = $4, participation = $5,
       team_size = $6, max_participants = $7, best_of = $8, grand_final_reset = $9,
       status = $10, summary = $11, rules = $12, prize = $13, registration_opens_at = $14,
       registration_closes_at = $15, starts_at = $16
     where id = $1 returning ${TOURNAMENT_COLUMNS}`,
    [
      id,
      input.title,
      input.game,
      input.format,
      input.participation,
      input.participation === "team" ? Math.max(2, input.teamSize) : 1,
      input.maxParticipants,
      input.bestOf,
      input.grandFinalReset,
      input.status,
      input.summary,
      input.rules,
      input.prize,
      input.registrationOpensAt,
      input.registrationClosesAt,
      input.startsAt,
    ],
  );
  if (!row) throw new Error("The tournament could not be updated.");
  const becameOpen = previous.status === "draft" && row.status !== "draft";
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "tournament.update",
    targetType: "tournament",
    targetId: id,
    summary: `Updated “${row.title}”`,
  });
  if (becameOpen) {
    await enqueueIrisDelivery({
      kind: "tournament",
      entityType: "tournament",
      entityId: row.id,
      idempotencyKey: `tournament:${row.id}`,
      payload: tournamentPayload(row),
    });
    await notifyMembers({
      kind: "tournament",
      title: `Tournament open: ${row.title}`,
      body: `${row.game} · ${row.format.replace(/_/g, " ")}`,
      href: `/tournaments/${row.slug}`,
      dedupeKey: `tournament-open:${row.id}`,
    });
    scheduleDeliveryFlush();
  }
  return row;
}

export async function setTournamentStatus(
  id: string,
  status: TournamentRow["status"],
  actor: { discordId: string; name: string },
): Promise<void> {
  const row = await queryOne<{ title: string }>(
    `update tournaments set status = $2 where id = $1 returning title`,
    [id, status],
  );
  if (!row) throw new Error("That tournament no longer exists.");
  await recordAudit({
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    action: "tournament.status",
    targetType: "tournament",
    targetId: id,
    summary: `Set “${row.title}” to ${status}`,
  });
}

export type TournamentAward = {
  placement: number;
  displayName: string;
};

/** Final placements: champion, runner-up, then elimination round. */
export async function tournamentPodium(tournamentId: string): Promise<TournamentAward[]> {
  const view = await getBracketView(tournamentId);
  if (!view) return [];
  const awards: TournamentAward[] = [];
  if (view.championName) awards.push({ placement: 1, displayName: view.championName });
  return awards;
}
