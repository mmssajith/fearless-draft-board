import { describe, expect, it } from "vitest";
import {
  blockedChampions,
  gameConflicts,
  newPlan,
  nextEmptySlot,
  parsePlan,
  resumeSlot,
  setSlot,
  slotsOf,
  updateGame,
  type DraftPlan,
} from "./plan.ts";

const empty = newPlan("Test", "opponent", 5);

/** Fills slots of one game: { slot: champion }. */
const fill = (plan: DraftPlan, gameIndex: number, slots: Record<number, string>): DraftPlan =>
  Object.entries(slots).reduce((p, [slot, champion]) => setSlot(p, gameIndex, Number(slot), champion), plan);

const at = (plan: DraftPlan, gameIndex: number, slot: number) => slotsOf(plan.games[gameIndex]!)[slot - 1]!;

describe("slots", () => {
  it("gives the first pick team slot 7 and the other team slots 8 and 9", () => {
    expect([7, 8, 9].map((slot) => at(empty, 0, slot).seat)).toEqual(["us", "them", "them"]);
    const theirs = updateGame(empty, 0, { firstPick: "them" });
    expect([7, 8, 9].map((slot) => at(theirs, 0, slot).seat)).toEqual(["them", "us", "us"]);
  });

  it("does not tie first pick to the blue side", () => {
    const red = updateGame(empty, 0, { blueSide: "them" });
    expect(at(red, 0, 7).seat).toBe("us");
  });

  it("round-trips a champion through every slot", () => {
    const all = fill(empty, 0, Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, `c${i + 1}`])));
    expect(slotsOf(all.games[0]!).map((s) => s.championId)).toEqual(Array.from({ length: 20 }, (_, i) => `c${i + 1}`));
    expect(slotsOf(all.games[1]!).every((s) => s.championId === null)).toBe(true);
  });

  it("keeps champions with their team when first pick changes hands", () => {
    const plan = updateGame(fill(empty, 0, { 7: "Ahri", 8: "Vi" }), 0, { firstPick: "them" });
    expect(plan.games[0]!.pick.us[0]).toBe("Ahri");
    expect(at(plan, 0, 7).championId).toBe("Vi");
    expect(at(plan, 0, 8).championId).toBe("Ahri");
  });

  it("continues after the last filled slot and leaves earlier gaps alone", () => {
    const plan = fill(empty, 0, { 1: "Ahri", 3: "Vi" });
    expect(resumeSlot(empty.games[0]!)).toBe(1);
    expect(resumeSlot(plan.games[0]!)).toBe(4);
    expect(nextEmptySlot(plan.games[0]!, 1)).toBe(2);
    expect(nextEmptySlot(plan.games[0]!, 20)).toBeNull();
  });
});

describe("blockedChampions", () => {
  // Game 1: we pick Ahri (slot 7), they pick Vi (slot 8), we ban Lux (slot 1).
  const played = fill(empty, 0, { 1: "Lux", 7: "Ahri", 8: "Vi" });

  it("blocks champions used in the same game but not the slot's own", () => {
    expect(blockedChampions(played, 0, 10).get("Lux")).toEqual({ reason: "ban", gameIndex: 0, seat: "us" });
    expect(blockedChampions(played, 0, 10).get("Vi")).toEqual({ reason: "pick", gameIndex: 0, seat: "them" });
    expect(blockedChampions(played, 0, 7).has("Ahri")).toBe(false);
  });

  it("locks both teams' earlier picks for picks and bans under full Fearless, never bans", () => {
    for (const slot of [1, 2, 7, 8]) {
      const blocked = blockedChampions(played, 2, slot);
      expect(blocked.get("Ahri")).toEqual({ reason: "fearless", gameIndex: 0, seat: "us" });
      expect(blocked.get("Vi")).toEqual({ reason: "fearless", gameIndex: 0, seat: "them" });
      expect(blocked.has("Lux")).toBe(false);
    }
  });

  it("under per-team Fearless blocks own repeats, and bans the opponent could not use", () => {
    const plan: DraftPlan = { ...played, fearless: "team" };
    expect([...blockedChampions(plan, 1, 7).keys()]).toEqual(["Ahri"]); // our pick
    expect([...blockedChampions(plan, 1, 8).keys()]).toEqual(["Vi"]); // their pick
    expect([...blockedChampions(plan, 1, 1).keys()]).toEqual(["Vi"]); // our ban, aimed at them
  });

  it("carries nothing over without Fearless, and later games never lock earlier ones", () => {
    expect(blockedChampions({ ...played, fearless: "none" }, 1, 7).size).toBe(0);
    expect(blockedChampions(fill(empty, 3, { 7: "Ahri" }), 0, 7).size).toBe(0);
  });
});

describe("gameConflicts", () => {
  it("flags a later pick once an earlier game uses the champion", () => {
    const later = fill(empty, 1, { 7: "Ahri" });
    expect(gameConflicts(later, 1).size).toBe(0);
    const both = fill(later, 0, { 8: "Ahri" });
    expect(gameConflicts(both, 0).size).toBe(0);
    expect([...gameConflicts(both, 1)]).toEqual([[7, { reason: "fearless", gameIndex: 0, seat: "them" }]]);
    expect(gameConflicts({ ...both, fearless: "none" }, 1).size).toBe(0);
  });
});

describe("parsePlan", () => {
  it("accepts a plan that went through JSON and drops unknown keys", () => {
    const plan = fill(empty, 4, { 20: "Vi" });
    expect(parsePlan(JSON.parse(JSON.stringify({ ...plan, extra: 1 })))).toEqual(plan);
  });

  it.each([
    ["null", null],
    ["an empty name", { ...empty, name: "  " }],
    ["a long name", { ...empty, name: "x".repeat(81) }],
    ["a best of 2", { ...empty, bestOf: 2 }],
    ["an unknown rule", { ...empty, fearless: "half" }],
    ["missing games", { ...empty, games: empty.games.slice(1) }],
    ["six bans", updateGame(empty, 0, { ban: { us: [null, null, null, null, null, null], them: empty.games[0]!.ban.them } })],
    ["a numeric champion", updateGame(empty, 0, { pick: { us: [1, null, null, null, null] as never, them: empty.games[0]!.pick.them } })],
  ])("rejects %s", (_, value) => {
    expect(() => parsePlan(value)).toThrow("Invalid draft plan");
  });
});
