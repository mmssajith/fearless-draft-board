import { describe, expect, it } from "vitest";
import { detectFearlessRule, lockedChampions, type GamePicks } from "./fearless.ts";

const game = (blue: string[], red: string[]): GamePicks => new Map([["blue", blue], ["red", red]]);

describe("lockedChampions", () => {
  const earlier = [game(["Ahri", "Jinx"], ["Vi"]), game(["Lux"], ["Zed"])];

  it("locks every earlier pick for both teams under full Fearless", () => {
    expect([...lockedChampions("full", earlier, "red").keys()].sort()).toEqual(["Ahri", "Jinx", "Lux", "Vi", "Zed"]);
  });

  it("locks only a team's own picks under per-team Fearless", () => {
    expect([...lockedChampions("team", earlier, "red").keys()].sort()).toEqual(["Vi", "Zed"]);
  });

  it("reports the game and team that locked a champion", () => {
    expect(lockedChampions("full", earlier, "red").get("Lux")).toEqual({ gameIndex: 1, teamId: "blue" });
  });

  it("locks nothing without Fearless or in game one", () => {
    expect(lockedChampions("none", earlier, "red").size).toBe(0);
    expect(lockedChampions("full", [], "red").size).toBe(0);
  });
});

describe("detectFearlessRule", () => {
  it("cannot tell from a single game", () => {
    expect(detectFearlessRule([game(["Ahri"], ["Vi"])])).toBeNull();
  });

  it("reports full Fearless when no champion is picked twice", () => {
    expect(detectFearlessRule([game(["Ahri"], ["Vi"]), game(["Lux"], ["Zed"])])).toBe("full");
  });

  it("reports per-team Fearless when a team takes a champion the opponent used", () => {
    expect(detectFearlessRule([game(["Ahri"], ["Vi"]), game(["Vi"], ["Zed"])])).toBe("team");
  });

  it("reports no Fearless when a team repeats its own pick", () => {
    expect(detectFearlessRule([game(["Ahri"], ["Vi"]), game(["Vi"], ["Zed"]), game(["Ahri"], ["Lux"])])).toBe("none");
  });
});
