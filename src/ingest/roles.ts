// Role inference. The feed's `roles` field is always empty, so roles are derived from the
// 2026 role quest items, or from farm and early positions (docs/data-notes.md, "Roles").

export const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type Role = (typeof ROLES)[number];
export type RoleSource = "quest" | "majority" | "game";

export interface PlayerSignals {
  playerId: string;
  itemNames: ReadonlyArray<string>;
  minionKills: number;
  neutralMinionKills: number;
  /** Positions of the player's first level-ups in the game. */
  earlyPositions: ReadonlyArray<{ x: number; y: number }>;
}

// "Unleashed Teleport (Top Lane Quest Reward)" also contains the top lane text.
const QUEST_ITEMS: ReadonlyArray<[string, Role]> = [
  ["Top Lane Quest Reward", "top"],
  ["Jungle Quest Reward", "jungle"],
  ["Mid Lane Quest Reward", "mid"],
  ["Support Quest Reward", "support"],
];

/** Roles from quest items: all four must be present on four different players; the fifth is bot. */
export function questRoles(team: ReadonlyArray<PlayerSignals>): Map<string, Role> | null {
  if (team.length !== 5) return null;
  const roles = new Map<string, Role>();
  const found = new Set<Role>();
  for (const player of team) {
    const matches = QUEST_ITEMS.filter(([text]) => player.itemNames.some((n) => n.includes(text)));
    if (matches.length > 1) return null;
    const role = matches[0]?.[1];
    if (role === undefined) continue;
    if (found.has(role)) return null;
    found.add(role);
    roles.set(player.playerId, role);
  }
  if (found.size !== 4) return null;
  for (const player of team) if (!roles.has(player.playerId)) roles.set(player.playerId, "bot");
  return roles;
}

/**
 * Roles from one game's statistics: jungle has the most neutral minion kills, support the lowest
 * farm of the rest, and the three laners are ordered by where they levelled up early
 * (y - x is positive in top lane, near zero in mid, negative in bot lane).
 */
export function inferRoles(team: ReadonlyArray<PlayerSignals>): Map<string, Role> | null {
  if (team.length !== 5) return null;
  const rest = [...team];
  const take = (score: (p: PlayerSignals) => number): PlayerSignals => {
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (score(rest[i]!) > score(rest[best]!)) best = i;
    return rest.splice(best, 1)[0]!;
  };
  const lane = (p: PlayerSignals): number =>
    p.earlyPositions.length === 0
      ? 0
      : p.earlyPositions.reduce((sum, pos) => sum + (pos.y - pos.x), 0) / p.earlyPositions.length;

  const jungle = take((p) => p.neutralMinionKills);
  const support = take((p) => -(p.minionKills + p.neutralMinionKills));
  const top = take(lane);
  const bot = take((p) => -lane(p));
  const mid = rest[0]!;
  return new Map<string, Role>([
    [jungle.playerId, "jungle"],
    [support.playerId, "support"],
    [top.playerId, "top"],
    [bot.playerId, "bot"],
    [mid.playerId, "mid"],
  ]);
}

/** Each player's most frequent role over their per-game results. */
export function majorityRoles(perGame: Iterable<ReadonlyMap<string, Role>>): Map<string, Role> {
  const counts = new Map<string, Map<Role, number>>();
  for (const game of perGame) {
    for (const [playerId, role] of game) {
      let byRole = counts.get(playerId);
      if (!byRole) counts.set(playerId, (byRole = new Map()));
      byRole.set(role, (byRole.get(role) ?? 0) + 1);
    }
  }
  const result = new Map<string, Role>();
  for (const [playerId, byRole] of counts) {
    let best: Role | undefined;
    for (const role of ROLES) {
      if ((byRole.get(role) ?? 0) > (best === undefined ? 0 : byRole.get(best)!)) best = role;
    }
    result.set(playerId, best!);
  }
  return result;
}

/**
 * The role stored for each player of one team in one game: quest items when present, else the
 * players' majority roles when those are five different roles, else the per-game inference.
 */
export function resolveRoles(
  team: ReadonlyArray<PlayerSignals>,
  majority: ReadonlyMap<string, Role>,
): { roles: Map<string, Role>; source: RoleSource } | null {
  const quest = questRoles(team);
  if (quest) return { roles: quest, source: "quest" };
  if (team.length !== 5) return null;

  const fromMajority = new Map<string, Role>();
  for (const player of team) {
    const role = majority.get(player.playerId);
    if (role !== undefined) fromMajority.set(player.playerId, role);
  }
  if (new Set(fromMajority.values()).size === 5) return { roles: fromMajority, source: "majority" };

  const inferred = inferRoles(team);
  return inferred ? { roles: inferred, source: "game" } : null;
}
