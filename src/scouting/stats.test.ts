import { describe, expect, it } from "vitest";
import {
  applyFilter,
  championPool,
  championTable,
  comparePatches,
  firstRotation,
  isLateGame,
  latestSeason,
  moreOftenIn,
  opponentsFaced,
  sampleOf,
  sortRows,
  type Filter,
  type ScoutedGame,
} from "./stats.ts";

/** A game with bans in slots 1, 3... or 2, 4... and picks from the team's first pick slot on. */
function game(over: Partial<ScoutedGame> & { bans?: string[]; picks?: string[] } = {}): ScoutedGame {
  const { bans = [], picks = [], ...rest } = over;
  const firstPick = rest.firstPick ?? true;
  const pickSlots = firstPick ? [7, 10, 11, 18, 19] : [8, 9, 12, 17, 20];
  return {
    seriesId: "s",
    gameNumber: 1,
    patch: "16.1",
    date: "2026-01-10T00:00:00Z",
    side: "blue",
    firstPick,
    opponentId: "x",
    won: true,
    actions: [
      ...bans.map((championId, i) => ({ slot: i * 2 + (firstPick ? 1 : 2), type: "ban" as const, own: true, championId })),
      ...picks.map((championId, i) => ({ slot: pickSlots[i]!, type: "pick" as const, own: true, championId })),
      { slot: firstPick ? 8 : 7, type: "pick" as const, own: false, championId: "Theirs" },
    ],
    ...rest,
  };
}

const everything: Filter = { fromPatch: "1.0", toPatch: "99.0", side: "all", order: "all" };

describe("filters", () => {
  it("orders patches by number, not as text", () => {
    expect(["16.10", "15.18", "16.9", "16.1"].sort(comparePatches)).toEqual(["15.18", "16.1", "16.9", "16.10"]);
  });

  it("starts with the latest season", () => {
    const games = [game({ patch: "15.18" }), game({ patch: "16.9" }), game({ patch: "16.10" }), game({ patch: "16.2" })];
    expect(latestSeason(games)).toEqual({ fromPatch: "16.2", toPatch: "16.10", side: "all", order: "all" });
  });

  it("combines patch range, side and pick order, treating the last two as separate", () => {
    const redFirst = game({ side: "red", firstPick: true });
    const blueSecond = game({ side: "blue", firstPick: false, patch: "16.10" });
    const games = [redFirst, blueSecond];
    expect(applyFilter(games, { ...everything, side: "red", order: "first" })).toEqual([redFirst]);
    expect(applyFilter(games, { ...everything, side: "blue", order: "first" })).toEqual([]);
    expect(applyFilter(games, { ...everything, fromPatch: "16.9" })).toEqual([blueSecond]);
  });

  it("leaves games without a draft out when pick order matters", () => {
    const unknown = { ...game(), firstPick: null };
    expect(applyFilter([unknown], everything)).toHaveLength(1);
    expect(applyFilter([unknown], { ...everything, order: "second" })).toHaveLength(0);
  });
});

describe("sampleOf", () => {
  it("reports games, dates and patches, and null for none", () => {
    const games = [game({ date: "2026-03-01", patch: "16.10" }), game({ date: "2026-01-01", patch: "16.9" })];
    expect(sampleOf(games)).toEqual({
      games: 2,
      firstDate: "2026-01-01",
      lastDate: "2026-03-01",
      firstPatch: "16.9",
      lastPatch: "16.10",
    });
    expect(sampleOf([])).toBeNull();
  });
});

describe("championTable", () => {
  const games = [
    game({ picks: ["Vi", "Jinx"], bans: ["Lux"] }),
    game({ picks: ["Vi"], gameNumber: 2, won: false }),
    game({ picks: ["Jinx"], gameNumber: 3 }),
    game({ picks: ["Jinx"], gameNumber: 5, won: false }),
  ];

  it("counts own picks per game group, pooling Games 3 to 5", () => {
    const { totals, rows } = championTable(games, "pick");
    expect(totals).toEqual({ all: 4, g1: 1, g2: 1, g3: 2 });
    expect(rows).toEqual([
      { championId: "Jinx", games: { all: 3, g1: 1, g2: 0, g3: 2 }, wins: 2 },
      { championId: "Vi", games: { all: 2, g1: 1, g2: 1, g3: 0 }, wins: 1 },
    ]);
  });

  it("keeps bans and the opponent's picks apart, and sorts by any group", () => {
    expect(championTable(games, "ban").rows.map((r) => r.championId)).toEqual(["Lux"]);
    expect(sortRows(championTable(games, "pick").rows, "g2")[0]!.championId).toBe("Vi");
  });
});

describe("firstRotation", () => {
  it("takes slot 7 when picking first, slots 8 and 9 when picking second", () => {
    const { first, second } = firstRotation([
      game({ picks: ["Vi", "Jinx"] }),
      game({ picks: ["Ahri", "Rell", "Jinx"], firstPick: false }),
      game({ picks: ["Rell", "Ahri"], firstPick: false }),
    ]);
    expect(first.games).toHaveLength(1);
    expect(first.picks).toEqual([{ championId: "Vi", games: 1 }]);
    expect(second.games).toHaveLength(2);
    expect(second.picks).toEqual([
      { championId: "Ahri", games: 2 },
      { championId: "Rell", games: 2 },
    ]);
  });
});

describe("moreOftenIn", () => {
  it("finds bans made more often against one opponent than elsewhere", () => {
    const games = [
      game({ opponentId: "us", bans: ["Vi", "Lux", "Zed"] }),
      game({ opponentId: "us", bans: ["Vi", "Lux"] }),
      game({ opponentId: "x", bans: ["Lux"] }),
      game({ opponentId: "y", bans: ["Lux"] }),
    ];
    const { inside, outside, shifts } = moreOftenIn(games, "ban", (g) => g.opponentId === "us");
    expect([inside.length, outside.length]).toEqual([2, 2]);
    // Lux is banned everywhere and Zed only once, so only Vi is aimed at "us".
    expect(shifts).toEqual([{ championId: "Vi", inside: 2, outside: 0 }]);
    expect(opponentsFaced(games)[0]).toEqual({ teamId: "us", games: 2 });
  });

  it("compares shares, not counts, and works for picks in late games", () => {
    const games = [
      ...[1, 1, 1, 2, 2, 2].map((gameNumber) => game({ gameNumber, picks: ["Jinx"] })),
      ...[1, 2].map((gameNumber) => game({ gameNumber, picks: ["Sion"] })),
      ...[3, 5].map((gameNumber) => game({ gameNumber, picks: ["Sion", "Jinx"] })),
    ];
    const { shifts } = moreOftenIn(games, "pick", isLateGame);
    // Sion: 2 of 2 against 2 of 8. Jinx: 2 of 2 against 6 of 8.
    expect(shifts.map((s) => s.championId)).toEqual(["Sion", "Jinx"]);
  });
});

describe("championPool", () => {
  it("counts games and wins per champion", () => {
    const base = { teamId: "t", patch: "16.1", date: "", gameNumber: 1, side: "blue", firstPick: true } as const;
    expect(
      championPool([
        { ...base, championId: "Vi", won: true },
        { ...base, championId: "Jinx", won: true },
        { ...base, championId: "Vi", won: false },
      ]),
    ).toEqual([
      { championId: "Vi", games: 2, wins: 1 },
      { championId: "Jinx", games: 1, wins: 1 },
    ]);
  });
});
