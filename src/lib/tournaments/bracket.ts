/**
 * Tournament bracket engine.
 *
 * Pure functions: no database, no framework. The service layer maps rows to
 * `MatchNode`s, runs these functions, and writes back what changed. Because
 * progression lives here, a recorded result and a generated bracket can never
 * disagree, and the whole thing is unit tested.
 */

export type TournamentFormat = "single_elimination" | "double_elimination" | "round_robin";
export const MAX_ENTRIES = 512;

export type BracketName = "winners" | "losers" | "grand_final" | "round_robin";
export type MatchStatus = "pending" | "ready" | "live" | "completed" | "cancelled";

export type SlotSource =
  | null
  | { kind: "entry"; index: number }
  | { kind: "winner"; key: string }
  | { kind: "loser"; key: string };

export type PlannedMatch = {
  key: string;
  bracket: BracketName;
  round: number;
  position: number;
  label: string;
  sources: [SlotSource, SlotSource];
  isReset?: boolean;
};

export type MatchNode = {
  key: string;
  bracket: BracketName;
  round: number;
  position: number;
  label: string;
  status: MatchStatus;
  entryA: string | null;
  entryB: string | null;
  winner: string | null;
  loser: string | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerTo: { key: string; slot: 1 | 2 } | null;
  loserTo: { key: string; slot: 1 | 2 } | null;
  isReset: boolean;
};

export type Nodes = Map<string, MatchNode>;

export function nextPowerOfTwo(value: number): number {
  let size = 1;
  while (size < value) size *= 2;
  return size;
}

/** Standard seeded slot order: 1 v 8, 4 v 5, 2 v 7, 3 v 6 for eight slots. */
export function bracketSeedOrder(size: number): number[] {
  const rounds = Math.round(Math.log2(size));
  let order = [1, 2];
  for (let round = 1; round < rounds; round += 1) {
    const total = order.length * 2 + 1;
    const next: number[] = [];
    for (const seed of order) next.push(seed, total - seed);
    order = next;
  }
  return order;
}

function singleEliminationPlan(entryCount: number): PlannedMatch[] {
  const size = nextPowerOfTwo(Math.max(2, entryCount));
  const rounds = Math.round(Math.log2(size));
  const order = bracketSeedOrder(size);
  const matches: PlannedMatch[] = [];
  for (let round = 1; round <= rounds; round += 1) {
    const count = size / 2 ** round;
    for (let position = 1; position <= count; position += 1) {
      const key = `w${round}-${position}`;
      let sources: [SlotSource, SlotSource];
      if (round === 1) {
        const seedA = order[(position - 1) * 2] ?? 0;
        const seedB = order[(position - 1) * 2 + 1] ?? 0;
        sources = [
          seedA > 0 && seedA <= entryCount ? { kind: "entry", index: seedA - 1 } : null,
          seedB > 0 && seedB <= entryCount ? { kind: "entry", index: seedB - 1 } : null,
        ];
      } else {
        sources = [
          { kind: "winner", key: `w${round - 1}-${position * 2 - 1}` },
          { kind: "winner", key: `w${round - 1}-${position * 2}` },
        ];
      }
      matches.push({
        key,
        bracket: "winners",
        round,
        position,
        label: round === rounds ? "Winners final" : `Winners round ${round}`,
        sources,
      });
    }
  }
  return matches;
}

function doubleEliminationPlan(entryCount: number, grandFinalReset: boolean): PlannedMatch[] {
  const matches = singleEliminationPlan(entryCount);
  const size = nextPowerOfTwo(Math.max(2, entryCount));
  const rounds = Math.round(Math.log2(size));
  const losers: PlannedMatch[] = [];
  let losersRound = 1;
  let previous: string[] = [];

  for (let round = 1; round <= rounds; round += 1) {
    const winnersRound = matches
      .filter((match) => match.round === round)
      .sort((a, b) => a.position - b.position)
      .map((match) => match.key);

    if (round === 1) {
      const keys: string[] = [];
      for (let index = 0; index < winnersRound.length / 2; index += 1) {
        const key = `l${losersRound}-${index + 1}`;
        losers.push({
          key,
          bracket: "losers",
          round: losersRound,
          position: index + 1,
          label: `Losers round ${losersRound}`,
          sources: [
            { kind: "loser", key: winnersRound[index * 2] ?? "" },
            { kind: "loser", key: winnersRound[index * 2 + 1] ?? "" },
          ],
        });
        keys.push(key);
      }
      previous = keys;
      losersRound += 1;
      continue;
    }

    // Merge rounds pair the survivors until they match the dropping round.
    while (previous.length > winnersRound.length) {
      const keys: string[] = [];
      for (let index = 0; index < previous.length / 2; index += 1) {
        const key = `l${losersRound}-${index + 1}`;
        losers.push({
          key,
          bracket: "losers",
          round: losersRound,
          position: index + 1,
          label: `Losers round ${losersRound}`,
          sources: [
            { kind: "winner", key: previous[index * 2] ?? "" },
            { kind: "winner", key: previous[index * 2 + 1] ?? "" },
          ],
        });
        keys.push(key);
      }
      previous = keys;
      losersRound += 1;
    }

    const keys: string[] = [];
    for (let index = 0; index < winnersRound.length; index += 1) {
      const key = `l${losersRound}-${index + 1}`;
      const survivor = previous[index];
      losers.push({
        key,
        bracket: "losers",
        round: losersRound,
        position: index + 1,
        label: `Losers round ${losersRound}`,
        sources: survivor
          ? [
              { kind: "winner", key: survivor },
              { kind: "loser", key: winnersRound[index] ?? "" },
            ]
          : [{ kind: "loser", key: winnersRound[index] ?? "" }, null],
      });
      keys.push(key);
    }
    previous = keys;
    losersRound += 1;
  }

  const winnersFinal = `w${rounds}-1`;
  const losersFinal = previous[0] ?? "";
  const grandFinal: PlannedMatch = {
    key: "gf",
    bracket: "grand_final",
    round: rounds + 1,
    position: 1,
    label: "Grand final",
    sources: [
      { kind: "winner", key: winnersFinal },
      { kind: "winner", key: losersFinal },
    ],
  };
  const plan = [...matches, ...losers, grandFinal];
  if (grandFinalReset) {
    plan.push({
      key: "gfr",
      bracket: "grand_final",
      round: rounds + 2,
      position: 2,
      label: "Grand final reset",
      sources: [null, null],
      isReset: true,
    });
  }
  return plan;
}

function roundRobinPlan(entryCount: number): PlannedMatch[] {
  const size = entryCount % 2 === 0 ? entryCount : entryCount + 1;
  const seats: (number | null)[] = Array.from({ length: size }, (_, index) =>
    index < entryCount ? index : null,
  );
  const rounds = size - 1;
  const half = size / 2;
  const matches: PlannedMatch[] = [];
  let rotation = seats.slice();

  for (let round = 1; round <= rounds; round += 1) {
    let position = 1;
    for (let index = 0; index < half; index += 1) {
      const a = rotation[index];
      const b = rotation[size - 1 - index];
      if (a === null || a === undefined || b === null || b === undefined) continue;
      matches.push({
        key: `rr${round}-${position}`,
        bracket: "round_robin",
        round,
        position,
        label: `Round ${round}`,
        sources: [
          { kind: "entry", index: a },
          { kind: "entry", index: b },
        ],
      });
      position += 1;
    }
    rotation = [rotation[0]!, rotation[size - 1]!, ...rotation.slice(1, size - 1)];
  }
  return matches;
}

export function planBracket(
  format: TournamentFormat,
  entryCount: number,
  options: { grandFinalReset?: boolean } = {},
): PlannedMatch[] {
  if (!Number.isInteger(entryCount) || entryCount < 2) {
    throw new Error("A tournament needs at least two participants.");
  }
  if (entryCount > MAX_ENTRIES) {
    throw new Error(`A tournament supports at most ${MAX_ENTRIES} participants.`);
  }
  if (format === "round_robin") return roundRobinPlan(entryCount);
  if (format === "double_elimination") {
    return doubleEliminationPlan(entryCount, options.grandFinalReset ?? true);
  }
  return singleEliminationPlan(entryCount);
}

function assign(node: MatchNode, slot: 1 | 2, entry: string | null): void {
  if (slot === 1) node.entryA = entry;
  else node.entryB = entry;
}

/** Builds mutable nodes from a plan and the entry ids in seeding order. */
export function buildNodes(plan: PlannedMatch[], entries: string[]): MatchNode[] {
  const nodes: MatchNode[] = plan.map((match) => ({
    key: match.key,
    bracket: match.bracket,
    round: match.round,
    position: match.position,
    label: match.label,
    status: "pending",
    entryA: null,
    entryB: null,
    winner: null,
    loser: null,
    scoreA: null,
    scoreB: null,
    winnerTo: null,
    loserTo: null,
    isReset: match.isReset ?? false,
  }));
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  plan.forEach((match, index) => {
    const node = nodes[index]!;
    match.sources.forEach((source, offset) => {
      const slot = (offset + 1) as 1 | 2;
      if (!source) return;
      if (source.kind === "entry") {
        assign(node, slot, entries[source.index] ?? null);
      } else if (source.kind === "winner") {
        const provider = byKey.get(source.key);
        if (provider) provider.winnerTo = { key: node.key, slot };
      } else {
        const provider = byKey.get(source.key);
        if (provider) provider.loserTo = { key: node.key, slot };
      }
    });
  });
  return nodes;
}

function providers(nodes: Nodes): Map<string, Array<{ kind: "winner" | "loser"; key: string } | null>> {
  const map = new Map<string, Array<{ kind: "winner" | "loser"; key: string } | null>>();
  for (const node of nodes.values()) map.set(node.key, [null, null]);
  for (const node of nodes.values()) {
    if (node.winnerTo) {
      const slots = map.get(node.winnerTo.key);
      if (slots) slots[node.winnerTo.slot - 1] = { kind: "winner", key: node.key };
    }
    if (node.loserTo) {
      const slots = map.get(node.loserTo.key);
      if (slots) slots[node.loserTo.slot - 1] = { kind: "loser", key: node.key };
    }
  }
  return map;
}

function providerTerminal(
  provider: { kind: "winner" | "loser"; key: string } | null,
  nodes: Nodes,
): boolean {
  if (!provider) return true;
  const node = nodes.get(provider.key);
  if (!node) return true;
  return node.status === "completed" || node.status === "cancelled";
}

function completeWalkover(node: MatchNode, nodes: Nodes): void {
  const winner = node.entryA ?? node.entryB;
  node.status = winner ? "completed" : "cancelled";
  node.winner = winner;
  node.loser = null;
  node.scoreA = null;
  node.scoreB = null;
  if (winner && node.winnerTo) {
    const target = nodes.get(node.winnerTo.key);
    if (target) assign(target, node.winnerTo.slot, winner);
  }
  const loserTo = nodes.get(node.loserTo?.key ?? "");
  if (loserTo && node.loserTo) assign(loserTo, node.loserTo.slot, null);
}

/**
 * Fills slots from finished matches, resolves byes and walkovers, and marks
 * matches ready. Runs until nothing changes, so one result can cascade.
 */
export function settle(nodes: Nodes): Set<string> {
  const changed = new Set<string>();
  let progressed = true;
  while (progressed) {
    progressed = false;
    const slotProviders = providers(nodes);
    for (const node of nodes.values()) {
      if (node.status === "completed" || node.status === "cancelled") continue;
      // A grand final reset is activated deliberately once the final is decided.
      if (node.isReset && !node.entryA && !node.entryB) continue;

      if (node.entryA && node.entryB) {
        if (node.status === "pending") {
          node.status = "ready";
          changed.add(node.key);
          progressed = true;
        }
        continue;
      }

      const slotProvidersForNode = slotProviders.get(node.key) ?? [null, null];
      if (!node.entryA && !node.entryB) {
        const bothTerminal =
          providerTerminal(slotProvidersForNode[0] ?? null, nodes) &&
          providerTerminal(slotProvidersForNode[1] ?? null, nodes);
        if (bothTerminal) {
          node.status = "cancelled";
          changed.add(node.key);
          progressed = true;
        }
        continue;
      }

      const missingSlot: 1 | 2 = node.entryA ? 2 : 1;
      const missingProvider = slotProvidersForNode[missingSlot - 1] ?? null;
      if (!providerTerminal(missingProvider, nodes)) continue;
      // A reset only becomes ready after the final has been played.
      if (node.isReset) continue;
      completeWalkover(node, nodes);
      changed.add(node.key);
      progressed = true;
    }
  }
  return changed;
}

export type ResultInput = {
  scoreA: number;
  scoreB: number;
};

/** Records a result and pushes the winner (and loser) through the bracket. */
export function applyResult(
  nodes: Nodes,
  key: string,
  result: ResultInput,
): { winner: string; loser: string; changed: Set<string> } {
  const node = nodes.get(key);
  if (!node) throw new Error("That match does not exist.");
  if (node.status === "completed") throw new Error("That match already has a result.");
  if (node.status === "cancelled") throw new Error("That match was cancelled.");
  if (!node.entryA || !node.entryB) throw new Error("Both participants are required first.");
  if (!Number.isInteger(result.scoreA) || !Number.isInteger(result.scoreB)) {
    throw new Error("Scores must be whole numbers.");
  }
  if (result.scoreA < 0 || result.scoreB < 0) throw new Error("Scores cannot be negative.");
  if (result.scoreA === result.scoreB) throw new Error("A match needs a winner.");

  const winner = result.scoreA > result.scoreB ? node.entryA : node.entryB;
  const loser = result.scoreA > result.scoreB ? node.entryB : node.entryA;
  node.status = "completed";
  node.scoreA = result.scoreA;
  node.scoreB = result.scoreB;
  node.winner = winner;
  node.loser = loser;

  const changed = new Set<string>([node.key]);
  if (node.winnerTo) {
    const target = nodes.get(node.winnerTo.key);
    if (target && target.status !== "completed" && target.status !== "cancelled") {
      assign(target, node.winnerTo.slot, winner);
      changed.add(target.key);
    }
  }
  if (node.loserTo) {
    const target = nodes.get(node.loserTo.key);
    if (target && target.status !== "completed" && target.status !== "cancelled") {
      assign(target, node.loserTo.slot, loser);
      changed.add(target.key);
    }
  }
  for (const changedKey of settle(nodes)) changed.add(changedKey);
  return { winner, loser, changed };
}

export function grandFinalReset(nodes: Nodes): MatchNode | null {
  for (const node of nodes.values()) if (node.isReset) return node;
  return null;
}

/**
 * Activates the reset when the losers-bracket champion wins the first final.
 * Returns true when the reset is now live.
 */
export function activateGrandFinalReset(nodes: Nodes): boolean {
  const reset = grandFinalReset(nodes);
  if (!reset) return false;
  const final = [...nodes.values()].find((node) => node.bracket === "grand_final" && !node.isReset);
  if (!final || final.status !== "completed") return false;
  const needsReset = final.winner !== null && final.winner === final.entryB;
  if (!needsReset) {
    reset.status = "cancelled";
    return false;
  }
  reset.entryA = final.entryA;
  reset.entryB = final.entryB;
  reset.scoreA = null;
  reset.scoreB = null;
  reset.status = "ready";
  return true;
}

export function champion(nodes: Nodes, format: TournamentFormat): string | null {
  if (format === "round_robin") {
    const all = [...nodes.values()];
    if (all.length === 0) return null;
    if (!all.every((node) => node.status === "completed" || node.status === "cancelled")) {
      return null;
    }
    const ranked = standings(all, []);
    return ranked[0]?.entry ?? null;
  }
  const reset = grandFinalReset(nodes);
  if (reset) {
    if (reset.status === "completed") return reset.winner;
    if (reset.status === "cancelled") {
      const final = [...nodes.values()].find(
        (node) => node.bracket === "grand_final" && !node.isReset,
      );
      return final?.status === "completed" ? final.winner : null;
    }
    return null;
  }
  const grandFinal = [...nodes.values()].find((node) => node.bracket === "grand_final");
  if (grandFinal) {
    return grandFinal.status === "completed" ? grandFinal.winner : null;
  }
  const winners = [...nodes.values()].filter((node) => node.bracket === "winners");
  if (winners.length === 0) return null;
  const finalRound = Math.max(...winners.map((node) => node.round));
  const final = winners.find((node) => node.round === finalRound);
  return final?.status === "completed" ? final.winner : null;
}

export type Standing = {
  entry: string;
  played: number;
  wins: number;
  losses: number;
  scoreFor: number;
  scoreAgainst: number;
  difference: number;
};

export function standings(nodes: MatchNode[], entryIds: string[]): Standing[] {
  const table = new Map<string, Standing>();
  const ensure = (entry: string): Standing => {
    let row = table.get(entry);
    if (!row) {
      row = {
        entry,
        played: 0,
        wins: 0,
        losses: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        difference: 0,
      };
      table.set(entry, row);
    }
    return row;
  };
  for (const entry of entryIds) ensure(entry);
  for (const node of nodes) {
    if (node.status !== "completed" || !node.winner) continue;
    const loser = node.winner === node.entryA ? node.entryB : node.entryA;
    if (!loser) continue;
    const winnerRow = ensure(node.winner);
    const loserRow = ensure(loser);
    winnerRow.played += 1;
    loserRow.played += 1;
    winnerRow.wins += 1;
    loserRow.losses += 1;
    const winnerScore = node.winner === node.entryA ? node.scoreA : node.scoreB;
    const loserScore = node.winner === node.entryA ? node.scoreB : node.scoreA;
    winnerRow.scoreFor += winnerScore ?? 0;
    winnerRow.scoreAgainst += loserScore ?? 0;
    loserRow.scoreFor += loserScore ?? 0;
    loserRow.scoreAgainst += winnerScore ?? 0;
  }
  for (const row of table.values()) row.difference = row.scoreFor - row.scoreAgainst;
  return [...table.values()].sort(
    (a, b) =>
      b.wins - a.wins ||
      b.difference - a.difference ||
      b.scoreFor - a.scoreFor ||
      a.entry.localeCompare(b.entry),
  );
}

/** Elimination placement for single elimination brackets (1 = champion). */
export function placements(nodes: MatchNode[], format: TournamentFormat): Standing[] {
  if (format !== "single_elimination") return [];
  return standings(nodes, []);
}
