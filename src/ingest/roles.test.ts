import { describe, expect, it } from "vitest";
import { inferRoles, majorityRoles, questRoles, resolveRoles, type PlayerSignals, type Role } from "./roles.ts";

function player(id: string, over: Partial<PlayerSignals> = {}): PlayerSignals {
  return { playerId: id, itemNames: [], minionKills: 0, neutralMinionKills: 0, earlyPositions: [], ...over };
}

// Synthetic team: farm and early positions typical of each role.
const team: PlayerSignals[] = [
  player("mid", { minionKills: 280, neutralMinionKills: 12, earlyPositions: [{ x: 7200, y: 7300 }] }),
  player("sup", { minionKills: 30, neutralMinionKills: 0, earlyPositions: [{ x: 11500, y: 2500 }] }),
  player("top", { minionKills: 250, neutralMinionKills: 8, earlyPositions: [{ x: 2000, y: 12500 }] }),
  player("jgl", { minionKills: 20, neutralMinionKills: 170, earlyPositions: [{ x: 7000, y: 5000 }] }),
  player("bot", { minionKills: 300, neutralMinionKills: 20, earlyPositions: [{ x: 12000, y: 2200 }] }),
];
const expected = { mid: "mid", sup: "support", top: "top", jgl: "jungle", bot: "bot" };

describe("inferRoles", () => {
  it("assigns the five roles from farm and early positions", () => {
    expect(Object.fromEntries(inferRoles(team)!)).toEqual(expected);
  });

  it("needs exactly five players", () => {
    expect(inferRoles(team.slice(0, 4))).toBeNull();
  });
});

describe("questRoles", () => {
  const withItems = team.map((p) => ({ ...p }));
  withItems[0]!.itemNames = ["Mid Lane Quest Reward"];
  withItems[1]!.itemNames = ["Boots", "Support Quest Reward"];
  withItems[2]!.itemNames = ["Unleashed Teleport (Top Lane Quest Reward)"];
  withItems[3]!.itemNames = ["Jungle Quest Reward"];

  it("reads the four quest items and makes the fifth player bot", () => {
    expect(Object.fromEntries(questRoles(withItems)!)).toEqual(expected);
  });

  it("returns null unless all four items are present", () => {
    expect(questRoles(team)).toBeNull();
    expect(questRoles(withItems.map((p, i) => (i === 3 ? { ...p, itemNames: [] } : p)))).toBeNull();
  });
});

describe("majorityRoles", () => {
  it("takes each player's most frequent role", () => {
    const games: Map<string, Role>[] = [
      new Map([["p", "top"]]),
      new Map([["p", "bot"]]),
      new Map([["p", "top"], ["q", "mid"]]),
    ];
    expect(Object.fromEntries(majorityRoles(games))).toEqual({ p: "top", q: "mid" });
  });
});

describe("resolveRoles", () => {
  const majority = new Map(Object.entries(expected)) as Map<string, Role>;
  // A lane swap: top and bot level up in each other's lanes.
  const swapped = team.map((p) =>
    p.playerId === "top"
      ? { ...p, earlyPositions: team[4]!.earlyPositions }
      : p.playerId === "bot"
        ? { ...p, earlyPositions: team[2]!.earlyPositions }
        : p,
  );

  it("prefers the players' majority roles over one game's positions", () => {
    const resolved = resolveRoles(swapped, majority)!;
    expect(resolved.source).toBe("majority");
    expect(resolved.roles.get("top")).toBe("top");
  });

  it("falls back to the game when the majority roles collide", () => {
    const colliding = new Map(majority).set("bot", "top");
    const resolved = resolveRoles(team, colliding)!;
    expect(resolved.source).toBe("game");
    expect(Object.fromEntries(resolved.roles)).toEqual(expected);
  });
});
