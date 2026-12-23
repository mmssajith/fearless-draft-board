import { describe, expect, it } from "vitest";
import { newPlan, setSlot, type DraftPlan } from "../draft/plan.ts";
import type { Role } from "../ingest/roles.ts";
import { banAdvice, expectedBans, pickAdvice, pickedEarlier } from "./advice.ts";
import type { Appearance, Filter, ScoutedGame, ScoutedPlayer, TeamScouting } from "./stats.ts";

const filter: Filter = { fromPatch: "16.1", toPatch: "16.9", side: "all", order: "all" };

type Draft = { picks?: string[]; bans?: string[]; theirPicks?: string[]; theirBans?: string[] };
let nextSeries = 0;
/** A game seen from the scouted team, which picks first. Each is its own series unless told otherwise. */
function game({ picks = [], bans = [], theirPicks = [], theirBans = [], ...over }: Draft & Partial<ScoutedGame> = {}): ScoutedGame {
  const actions = (ids: string[], type: "ban" | "pick", own: boolean, slots: number[]) =>
    ids.map((championId, i) => ({ slot: slots[i]!, type, own, championId }));
  return {
    seriesId: `s${nextSeries++}`, gameNumber: 1, patch: "16.1", date: "2026-01-10", side: "red", firstPick: true, opponentId: "x", won: true,
    actions: [
      ...actions(bans, "ban", true, [1, 3, 5, 14, 16]),
      ...actions(theirBans, "ban", false, [2, 4, 6, 13, 15]),
      ...actions(picks, "pick", true, [7, 10, 11, 18, 19]),
      ...actions(theirPicks, "pick", false, [8, 9, 12, 17, 20]),
    ],
    ...over,
  };
}
const times = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

/** A player who has played each champion the given number of times, and won all of those games. */
function player(name: string, role: Role, pool: Record<string, number>): ScoutedPlayer {
  const appearances = Object.entries(pool).flatMap(([championId, n]) =>
    times(n, (): Appearance => ({ championId, teamId: "t", patch: "16.1", date: "2026-01-10", gameNumber: 1, side: "red", firstPick: true, won: true })),
  );
  return { id: name, name, role, current: true, appearances };
}
const team = (games: ScoutedGame[], ...players: ScoutedPlayer[]): TeamScouting => ({ teamId: "t", games, players, opponentNames: {} });

// We are blue and pick first: our bans are slots 1, 3, 5, 14, 16 and our picks 7, 10, 11, 18, 19.
const plan = newPlan("Test", "t", 5);
const fill = (p: DraftPlan, gameIndex: number, slots: Record<number, string>): DraftPlan =>
  Object.entries(slots).reduce((acc, [slot, id]) => setSlot(acc, gameIndex, Number(slot), id), p);
const texts = (advice: ReturnType<typeof banAdvice>, championId: string) =>
  advice.find((a) => a.championId === championId)?.facts.map((f) => f.text);

describe("pickedEarlier", () => {
  it("collects both teams' picks from earlier games of the same series only", () => {
    const first = game({ seriesId: "a", gameNumber: 1, picks: ["Vi"], theirPicks: ["Lux"], bans: ["Zed"] });
    const second = game({ seriesId: "a", gameNumber: 2, picks: ["Jax"] });
    const other = game({ seriesId: "b", gameNumber: 2 });
    const earlier = pickedEarlier([second, other, first]);
    expect([...earlier.get(second)!]).toEqual(["Vi", "Lux"]);
    expect([earlier.get(first)!.size, earlier.get(other)!.size]).toEqual([0, 0]);
  });
});

describe("banAdvice", () => {
  const top = player("Top", "top", { Rumble: 7, Gnar: 3 });

  it("counts only games where the champion was open, in the closest situation", () => {
    const games = [
      ...times(7, () => game({ picks: ["Rumble"] })),
      ...times(3, () => game()),
      ...times(4, () => game({ theirBans: ["Rumble"] })), // not open
      ...times(2, () => game({ theirPicks: ["Rumble"] })), // not open
      ...times(5, () => game({ side: "blue" })), // open, but another situation
    ];
    const advice = banAdvice({ plan, gameIndex: 0, filter, them: team(games, top) });
    expect(advice[0]!.championId).toBe("Rumble");
    expect(texts(advice, "Rumble")).toEqual([
      "Picked in 7 of 10 Game 1s on red side where it was open, won 7 of 7.",
      "Takes away 7 of the 10 comfort games Top (top) has left: 2 → 1 comfort pick.",
    ]);
    expect(advice[0]!.facts[0]!.games).toHaveLength(10);
    expect(advice[0]!.score).toBeCloseTo(0.7 + 0.7);
  });

  it("widens the situation until the champion was open in ten games", () => {
    const games = [
      ...times(6, () => game({ picks: ["Rumble"] })),
      ...times(4, () => game({ side: "blue" })),
      ...times(9, () => game({ gameNumber: 4 })),
    ];
    const them = team(games, top);
    expect(texts(banAdvice({ plan, gameIndex: 0, filter, them }), "Rumble")![0]).toBe(
      "Picked in 6 of 10 Game 1s where it was open, won 6 of 6.",
    );
    expect(texts(banAdvice({ plan, gameIndex: 2, filter, them }), "Rumble")![0]).toBe(
      "Picked in 6 of 19 games where it was open, won 6 of 6.",
    );
  });

  it("does not count a game after the champion was used earlier in the series", () => {
    const games = times(10, () => game({ picks: ["Rumble"] })).flatMap((g) => [g, game({ seriesId: g.seriesId, gameNumber: 2 })]);
    expect(texts(banAdvice({ plan, gameIndex: 1, filter, them: team(games, top) }), "Rumble")![0]).toBe(
      "Picked in 10 of 10 games where it was open, won 10 of 10 (100%).",
    );
  });

  it("does not let a tiny sample win", () => {
    const them = team(
      [...times(3, () => game({ picks: ["Zed"] })), ...times(9, () => game({ theirBans: ["Zed"], picks: ["Azir"] })), game()],
      player("Mid", "mid", { Zed: 3, Azir: 9 }),
    );
    // Zed 3 of 4 games counts as 3 of 10; Azir 9 of 13.
    expect(banAdvice({ plan, gameIndex: 0, filter, them }).map((a) => a.championId)).toEqual(["Azir", "Zed"]);
  });

  it("leaves out used champions, filled roles and champions of former players", () => {
    const former = { ...player("Former", "mid", { Zed: 9 }), current: false };
    const games = times(10, () => game({ picks: ["Rumble", "Gnar", "Zed", "Vi"] }));
    const them = team(games, top, player("Jungle", "jungle", { Vi: 10 }), former);
    const ids = (p: DraftPlan, gameIndex = 0) => banAdvice({ plan: p, gameIndex, filter, them }).map((a) => a.championId).sort();
    expect(ids(plan)).toEqual(["Gnar", "Rumble", "Vi"]);
    expect(ids(fill(plan, 0, { 1: "Vi" }))).toEqual(["Gnar", "Rumble"]);
    expect(ids(fill(plan, 0, { 8: "Rumble" }))).toEqual(["Vi"]); // top has a pick
    expect(ids(fill(plan, 0, { 8: "Rumble" }), 1)).toEqual(["Gnar", "Vi"]); // locked in Game 2
  });

  it("mentions the opening pick only when they pick first", () => {
    const them = team(times(10, () => game({ picks: ["Rumble"] })), top);
    const theyOpen: DraftPlan = { ...plan, games: plan.games.map((g) => ({ ...g, firstPick: "them" })) };
    const opening = "Their opening pick in 10 of 10 games with first pick where it was open.";
    expect(texts(banAdvice({ plan, gameIndex: 0, filter, them }), "Rumble")).not.toContain(opening);
    expect(texts(banAdvice({ plan: theyOpen, gameIndex: 0, filter, them }), "Rumble")).toContain(opening);
  });

  it("says nothing without at least three picks or a comfort pick", () => {
    const them = team(times(2, () => game({ picks: ["Vi"] })), player("Jungle", "jungle", { Vi: 2 }));
    expect(banAdvice({ plan, gameIndex: 0, filter, them })).toEqual([]);
  });
});

describe("pickAdvice", () => {
  const us = team([], player("OurTop", "top", { Rumble: 5, Jax: 5 }), player("OurMid", "mid", { Azir: 10 }));
  const them = team([], player("Top", "top", { Rumble: 6, Gnar: 6 }));

  it("prefers our comfort picks that also cost the opponent one for the series", () => {
    const advice = pickAdvice({ plan, gameIndex: 0, filter, them, us });
    expect(advice.map((a) => [a.championId, a.score])).toEqual([["Azir", 1], ["Rumble", 1], ["Jax", 0.5]]);
    expect(texts(advice, "Rumble")).toEqual([
      "OurTop (top) played it in 5 of 10 games, won 5 of 5.",
      "Locks it for the rest of the series: 6 of the 12 comfort games Top (top) has left for Game 2.",
    ]);
  });

  it("speaks of this game only when the pick locks nothing later", () => {
    const inThisGame = "Keeps it from them in this game: 6 of the 12 comfort games Top (top) has left.";
    for (const p of [{ ...plan, fearless: "team" as const }, { ...plan, bestOf: 1 as const }]) {
      expect(texts(pickAdvice({ plan: p, gameIndex: 0, filter, them, us }), "Rumble")).toContain(inThisGame);
    }
  });

  it("judges our players on our own season unless a patch range is chosen", () => {
    const recent = player("OurTop", "top", { Jax: 10 });
    const ours = team([game({ patch: "16.2" }), game({ patch: "16.9" })], {
      ...recent,
      appearances: recent.appearances.map((a) => ({ ...a, patch: "16.9" })),
    });
    const stoppedEarly = team([game({ patch: "16.2" }), game({ patch: "16.5" })]);
    const picks = (toPatch: string) =>
      pickAdvice({ plan, gameIndex: 0, filter: { ...filter, fromPatch: "16.2", toPatch }, them: stoppedEarly, us: ours });
    expect(picks("16.5").map((a) => a.championId)).toEqual(["Jax"]);
    expect(picks("16.4")).toEqual([]);
  });

  it("leaves out our players who already have a pick", () => {
    const planned = fill(plan, 0, { 7: "Jax" });
    expect(pickAdvice({ plan: planned, gameIndex: 0, filter, them, us }).map((a) => a.championId)).toEqual(["Azir"]);
  });
});

describe("expectedBans", () => {
  const input = { plan, gameIndex: 0, filter, ourTeamId: "us", ourName: "Us" };
  const mid = player("OurMid", "mid", { Azir: 10 });

  it("uses games against us, compares with other teams and names the player it would hit", () => {
    const them = team([
      ...times(6, () => game({ opponentId: "us", bans: ["Azir"] })),
      ...times(4, () => game({ opponentId: "us" })),
      ...times(2, () => game({ opponentId: "us", theirBans: ["Azir"] })), // we banned it: not open
      ...times(5, () => game({ bans: ["Azir"] })),
      ...times(5, () => game({ theirPicks: ["Azir"] })), // open: they could have banned it
    ]);
    const advice = expectedBans({ ...input, them, us: team([], mid) });
    expect(texts(advice, "Azir")).toEqual([
      "Banned in 6 of 10 games against Us where it was open.",
      "Against other teams: 5 of 10.",
      "Would cost OurMid (mid) a comfort pick: 10 of 10 games, won 10 of 10 (100%).",
    ]);
  });

  it("falls back to all games when they rarely played us, and works without our data", () => {
    const them = team([...times(3, () => game({ opponentId: "us", bans: ["Azir"] })), ...times(9, () => game({ bans: ["Vi"] }))]);
    const advice = expectedBans({ ...input, them, us: null });
    expect(advice.map((a) => [a.championId, a.facts.map((f) => f.text)])).toEqual([
      ["Vi", ["Banned in 9 of 12 games where it was open."]],
      ["Azir", ["Banned in 3 of 12 games where it was open."]],
    ]);
  });
});
