import { describe, expect, it } from "vitest";
import { newPlan, setSlot, type DraftPlan } from "../draft/plan.ts";
import { firstToRunOut, poolPressure, suggestBans } from "./pressure.ts";
import type { Appearance, ScoutedPlayer } from "./stats.ts";

/** A player who has played each champion the given number of times. */
function player(id: string, pool: Record<string, number>) {
  const appearances = Object.entries(pool).flatMap(([championId, games]) =>
    Array.from({ length: games }, (): Appearance => ({
      championId, teamId: "t", patch: "16.1", date: "", gameNumber: 1, side: "blue", firstPick: true, won: true,
    })),
  );
  const scouted: ScoutedPlayer = { id, name: id, role: "top", current: true, appearances };
  return { player: scouted, appearances };
}

// We pick first, so our picks are slots 7, 10, 11, 18, 19 and theirs 8, 9, 12, 17, 20.
const empty = newPlan("Test", "t", 5);
const fill = (plan: DraftPlan, gameIndex: number, slots: Record<number, string>): DraftPlan =>
  Object.entries(slots).reduce((p, [slot, id]) => setSlot(p, gameIndex, Number(slot), id), plan);

const top = player("top", { Rumble: 6, Gnar: 4, Sion: 3, Gwen: 2 }); // Gwen is not a comfort pick
const left = (plan: DraftPlan, who = top) => poolPressure(plan, [who])[0]!.left;

describe("poolPressure", () => {
  it("counts champions with three games, and assumes one is used per unplanned game", () => {
    expect(left(empty)).toEqual([3, 2, 1, 0, 0]);
  });

  it("removes a ban for that game only", () => {
    expect(left(fill(empty, 1, { 1: "Rumble" }))).toEqual([3, 1, 1, 0, 0]);
  });

  it("removes our pick from that game on", () => {
    expect(left(fill(empty, 0, { 7: "Rumble" }))).toEqual([2, 1, 0, 0, 0]);
  });

  it("counts their planned pick from the next game on, in place of the assumed one", () => {
    expect(left(fill(empty, 0, { 8: "Rumble" }))).toEqual([3, 2, 1, 0, 0]);
  });

  it("assumes nothing once all five of their picks are planned", () => {
    const planned = fill(empty, 0, { 8: "A", 9: "B", 12: "C", 17: "D", 20: "E" });
    expect(left(planned)).toEqual([3, 3, 2, 1, 0]);
  });

  it("follows the Fearless rule and the series format", () => {
    const ours = fill(empty, 0, { 7: "Rumble" });
    expect(left({ ...ours, fearless: "team" })).toEqual([2, 2, 1, 0, 0]);
    expect(left({ ...ours, fearless: "none" })).toEqual([2, 3, 3, 3, 3]);
    expect(left({ ...empty, bestOf: 3 })).toEqual([3, 2, 1]);
  });
});

describe("firstToRunOut", () => {
  const deep = player("deep", { A: 3, B: 3, C: 3, D: 3, E: 3, F: 3, G: 3 });

  it("names the player who runs out in the earliest game", () => {
    const result = firstToRunOut(poolPressure(empty, [deep, top]))!;
    expect([result.players.map((r) => r.player.id), result.gameIndex, result.left]).toEqual([["top"], 3, 0]);
  });

  it("names the tightest player in the last game when nobody runs out", () => {
    const result = firstToRunOut(poolPressure({ ...empty, bestOf: 3 }, [deep, top]))!;
    expect([result.players.map((r) => r.player.id), result.gameIndex, result.left]).toEqual([["top"], 2, 1]);
  });

  it("never names a player with too few games", () => {
    const substitute = player("substitute", { A: 1, B: 2 });
    expect(firstToRunOut(poolPressure(empty, [substitute, deep]))!.players.map((r) => r.player.id)).toEqual(["deep"]);
    expect(firstToRunOut(poolPressure(empty, [substitute]))).toBeNull();
  });
});

describe("suggestBans", () => {
  it("ranks by the share of available comfort games taken away, adding up shared champions", () => {
    const jungle = player("jungle", { Sion: 5, Vi: 5 });
    const rows = poolPressure(empty, [top, jungle]);
    const bans = suggestBans(rows, 0);
    // Sion: 3 of 13 + 5 of 10. Vi: 5 of 10. Rumble: 6 of 13. Gnar: 4 of 13.
    expect(bans.map((b) => b.championId)).toEqual(["Sion", "Vi", "Rumble", "Gnar"]);
    expect(bans[0]!.effects.map((e) => [e.player.id, e.games, e.ofGames, e.before, e.after])).toEqual([
      ["top", 3, 13, 3, 2],
      ["jungle", 5, 10, 2, 1],
    ]);
  });

  it("weighs a champion more once the others are gone, and never suggests one that is gone", () => {
    const later = poolPressure(fill(empty, 0, { 7: "Rumble" }), [top]);
    const bans = suggestBans(later, 1);
    expect(bans.map((b) => b.championId)).toEqual(["Gnar", "Sion"]);
    expect(bans[0]!.pressure).toBeCloseTo(4 / 7);
  });
});
