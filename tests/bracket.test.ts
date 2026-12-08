import { describe, expect, it } from "vitest";
import {
  activateGrandFinalReset,
  applyResult,
  buildNodes,
  champion,
  grandFinalReset,
  placements,
  planBracket,
  settle,
  standings,
  type Nodes,
  type TournamentFormat,
} from "../src/lib/tournaments/bracket";

function setup(format: TournamentFormat, entries: string[]) {
  const plan = planBracket(format, entries.length, { grandFinalReset: true });
  const nodes = buildNodes(plan, entries);
  const map: Nodes = new Map(nodes.map((node) => [node.key, node]));
  settle(map);
  return map;
}

/** Plays every ready match, always letting slot A win unless told otherwise. */
function playToEnd(map: Nodes, finalWinner?: "A" | "B") {
  for (let guard = 0; guard < 5000; guard += 1) {
    const final = [...map.values()].find(
      (node) => node.bracket === "grand_final" && !node.isReset,
    );
    const reset = grandFinalReset(map);
    const ready = [...map.values()].filter(
      (node) => node.status === "ready" && node.entryA && node.entryB,
    );
    if (ready.length === 0) break;
    const target =
      finalWinner && final?.status === "ready" ? final : ready[0]!;
    const winnerIsB = finalWinner === "B" && target.key === final?.key;
    applyResult(map, target.key, winnerIsB ? { scoreA: 0, scoreB: 1 } : { scoreA: 2, scoreB: 1 });
    if (reset) activateGrandFinalReset(map);
  }
}

describe("bracket planning", () => {
  it("builds a full single elimination bracket for eight entries", () => {
    const plan = planBracket("single_elimination", 8);
    expect(plan).toHaveLength(7);
    expect(plan.filter((match) => match.round === 1)).toHaveLength(4);
    expect(plan.filter((match) => match.round === 3)).toHaveLength(1);
  });

  it("gives top seeds byes when the field is smaller than the bracket", () => {
    const map = setup("single_elimination", ["a", "b", "c", "d", "e"]);
    const winners = [...map.values()].filter((node) => node.bracket === "winners");
    const roundOne = winners.filter((node) => node.round === 1);
    const completed = roundOne.filter((node) => node.status === "completed");
    // Three byes out of four first-round matches.
    expect(completed).toHaveLength(3);
    const roundTwo = winners.filter((node) => node.round === 2);
    expect(roundTwo.every((node) => node.entryA !== null || node.entryB !== null)).toBe(true);
  });

  it("builds winners, losers, final and reset for double elimination", () => {
    const plan = planBracket("double_elimination", 8, { grandFinalReset: true });
    expect(plan.filter((match) => match.bracket === "winners")).toHaveLength(7);
    expect(plan.filter((match) => match.bracket === "losers")).toHaveLength(6);
    expect(plan.filter((match) => match.bracket === "grand_final")).toHaveLength(2);
    const withoutReset = planBracket("double_elimination", 8, { grandFinalReset: false });
    expect(withoutReset.filter((match) => match.bracket === "grand_final")).toHaveLength(1);
  });

  it("pairs every entrant exactly once in a round robin", () => {
    const plan = planBracket("round_robin", 5);
    expect(plan).toHaveLength((5 * 4) / 2);
    const pairs = new Set(
      plan.map((match) =>
        match.sources
          .map((source) => (source && source.kind === "entry" ? source.index : -1))
          .sort((a, b) => a - b)
          .join("-"),
      ),
    );
    expect(pairs.size).toBe(10);
    for (const pair of pairs) expect(pair.startsWith("-1")).toBe(false);
  });

  it("rejects fields that cannot form a tournament", () => {
    expect(() => planBracket("single_elimination", 1)).toThrow();
    expect(() => planBracket("single_elimination", 513)).toThrow();
  });
});

describe("bracket progression", () => {
  it("crowns a champion when a single elimination bracket is played out", () => {
    const entries = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const map = setup("single_elimination", entries);
    playToEnd(map);
    const winner = champion(map, "single_elimination");
    expect(winner).toBeTruthy();
    expect(entries).toContain(winner);
    const remaining = [...map.values()].filter((node) => node.status !== "completed");
    expect(remaining).toHaveLength(0);
  });

  it("advances the winner into the next round and the loser into the losers bracket", () => {
    const map = setup("double_elimination", ["a", "b", "c", "d"]);
    const first = map.get("w1-1")!;
    expect(first.status).toBe("ready");
    expect(first.entryA).toBe("a");
    expect(first.entryB).toBe("d");
    const winnerTarget = map.get(first.winnerTo!.key)!;
    const losersTarget = map.get(first.loserTo!.key)!;
    const result = applyResult(map, "w1-1", { scoreA: 3, scoreB: 1 });
    expect(result.winner).toBe("a");
    expect(result.loser).toBe("d");
    expect(winnerTarget.entryA ?? winnerTarget.entryB).toBe("a");
    expect(losersTarget.entryA === "d" || losersTarget.entryB === "d").toBe(true);
  });

  it("rejects ties, negative scores and repeat results", () => {
    const map = setup("single_elimination", ["a", "b", "c", "d"]);
    expect(() => applyResult(map, "w1-1", { scoreA: 1, scoreB: 1 })).toThrow();
    expect(() => applyResult(map, "w1-1", { scoreA: -1, scoreB: 0 })).toThrow();
    applyResult(map, "w1-1", { scoreA: 2, scoreB: 0 });
    expect(() => applyResult(map, "w1-1", { scoreA: 2, scoreB: 1 })).toThrow();
  });

  it("awards the title to the winners-bracket champion without a reset", () => {
    const entries = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const map = setup("double_elimination", entries);
    playToEnd(map, "A");
    const reset = grandFinalReset(map);
    const final = [...map.values()].find(
      (node) => node.bracket === "grand_final" && !node.isReset,
    )!;
    expect(final.status).toBe("completed");
    expect(reset?.status).toBe("cancelled");
    expect(champion(map, "double_elimination")).toBe(final.winner);
  });

  it("activates the grand final reset when the losers champion wins", () => {
    const entries = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const map = setup("double_elimination", entries);
    const final = [...map.values()].find(
      (node) => node.bracket === "grand_final" && !node.isReset,
    )!;
    // Play everything up to the grand final, keeping both sides alive.
    for (let guard = 0; guard < 5000; guard += 1) {
      const ready = [...map.values()].filter(
        (node) =>
          node.status === "ready" && node.entryA && node.entryB && node.key !== final.key && !node.isReset,
      );
      const next = ready[0];
      if (!next) break;
      applyResult(map, next.key, { scoreA: 2, scoreB: 1 });
    }
    expect(final.status).toBe("ready");
    // Losers-bracket champion is slot B by plan construction.
    applyResult(map, final.key, { scoreA: 0, scoreB: 1 });
    expect(activateGrandFinalReset(map)).toBe(true);
    const reset = grandFinalReset(map)!;
    expect(reset.status).toBe("ready");
    expect(reset.entryA).toBe(final.entryA);
    expect(reset.entryB).toBe(final.entryB);
    applyResult(map, reset.key, { scoreA: 1, scoreB: 2 });
    expect(champion(map, "double_elimination")).toBe(reset.winner);
  });

  it("completes a round robin and ranks the table by wins", () => {
    const entries = ["a", "b", "c", "d"];
    const map = setup("round_robin", entries);
    playToEnd(map);
    expect([...map.values()].every((node) => node.status === "completed")).toBe(true);
    const table = standings([...map.values()], entries);
    expect(table).toHaveLength(4);
    expect(table[0]!.wins).toBeGreaterThanOrEqual(table[3]!.wins);
    expect(champion(map, "round_robin")).toBe(table[0]!.entry);
    for (const row of table) {
      expect(row.played).toBe(3);
      expect(row.wins + row.losses).toBe(3);
    }
  });

  it("produces placement rows for single elimination", () => {
    const map = setup("single_elimination", ["a", "b", "c", "d", "e", "f", "g", "h"]);
    playToEnd(map);
    const rows = placements([...map.values()], "single_elimination");
    expect(rows.length).toBeGreaterThan(0);
  });
});
