// Draft tendencies of one team, computed from its games. Pure functions: the scouting panel
// filters and counts in the browser, so every change of filter is immediate.

import type { ActionType } from "../draft/order.ts";
import type { Role } from "../ingest/roles.ts";

export type Side = "blue" | "red";

/** What a game must have for the filters to apply to it. */
interface Filterable {
  patch: string;
  /** Start of the series, ISO 8601. */
  date: string;
  gameNumber: number;
  side: Side;
  /** Null when the game has no recorded draft. */
  firstPick: boolean | null;
}

/** A counted game with a draft, seen from the scouted team. */
export interface ScoutedGame extends Filterable {
  seriesId: string;
  opponentId: string;
  won: boolean;
  actions: ReadonlyArray<{ slot: number; type: ActionType; own: boolean; championId: string }>;
}

/** One game of a player, for whichever team they played it. */
export interface Appearance extends Filterable {
  teamId: string;
  championId: string;
  won: boolean;
}

export interface ScoutedPlayer {
  id: string;
  name: string;
  /** Role in their latest game for the team. */
  role: Role | null;
  /** Played in the team's latest game. */
  current: boolean;
  appearances: ReadonlyArray<Appearance>;
}

/** For example "Dhokla (top)". */
export const playerLabel = ({ name, role }: ScoutedPlayer): string => (role ? `${name} (${role})` : name);

export interface TeamScouting {
  teamId: string;
  games: ReadonlyArray<ScoutedGame>;
  /** The current lineup first, by role, then everyone else who played for the team, latest first. */
  players: ReadonlyArray<ScoutedPlayer>;
  /** Names of the teams faced, by ID. */
  opponentNames: Readonly<Record<string, string>>;
}

export interface Filter {
  fromPatch: string;
  toPatch: string;
  side: Side | "all";
  order: "all" | "first" | "second";
}

/** Below this many games a percentage says little; the panel flags it. */
export const LOW_SAMPLE = 10;

/** Orders patches by number: 16.10 comes after 16.9. */
export function comparePatches(a: string, b: string): number {
  const [majorA = 0, minorA = 0] = a.split(".").map(Number);
  const [majorB = 0, minorB = 0] = b.split(".").map(Number);
  return majorA - majorB || minorA - minorB;
}

export const patchesOf = (games: ReadonlyArray<Filterable>): string[] =>
  [...new Set(games.map((g) => g.patch))].sort(comparePatches);

/** The team's latest season: rosters and the champions in favour change between seasons. */
export function latestSeason(games: ReadonlyArray<Filterable>): Filter {
  const patches = patchesOf(games);
  const toPatch = patches.at(-1) ?? "";
  const season = toPatch.split(".")[0];
  const fromPatch = patches.find((p) => p.split(".")[0] === season) ?? "";
  return { fromPatch, toPatch, side: "all", order: "all" };
}

export const applyFilter = <T extends Filterable>(games: ReadonlyArray<T>, filter: Filter): T[] =>
  games.filter(
    (g) =>
      comparePatches(g.patch, filter.fromPatch) >= 0 &&
      comparePatches(g.patch, filter.toPatch) <= 0 &&
      (filter.side === "all" || g.side === filter.side) &&
      (filter.order === "all" || g.firstPick === (filter.order === "first")),
  );

/** The evidence behind a statistic: how many games, from when and on which patches. */
export interface Sample {
  games: number;
  firstDate: string;
  lastDate: string;
  firstPatch: string;
  lastPatch: string;
}

/** Null when there are no games. */
export function sampleOf(games: ReadonlyArray<Filterable>): Sample | null {
  if (games.length === 0) return null;
  const dates = games.map((g) => g.date).sort();
  const patches = patchesOf(games);
  return {
    games: games.length,
    firstDate: dates[0]!,
    lastDate: dates.at(-1)!,
    firstPatch: patches[0]!,
    lastPatch: patches.at(-1)!,
  };
}

/** Games 3 to 5 are pooled: one team rarely has more than a handful of Games 4 and 5. */
export const GAME_GROUPS = [
  { key: "all", label: "All", includes: () => true },
  { key: "g1", label: "G1", includes: (gameNumber: number) => gameNumber === 1 },
  { key: "g2", label: "G2", includes: (gameNumber: number) => gameNumber === 2 },
  { key: "g3", label: "G3–5", includes: (gameNumber: number) => isLateGame({ gameNumber }) },
] as const;
export type GameGroup = (typeof GAME_GROUPS)[number]["key"];
export type PerGroup = Record<GameGroup, number>;

const perGroup = (games: ReadonlyArray<ScoutedGame>): PerGroup =>
  Object.fromEntries(
    GAME_GROUPS.map((group) => [group.key, games.filter((g) => group.includes(g.gameNumber)).length]),
  ) as PerGroup;

export interface ChampionRow {
  championId: string;
  /** Games in which the team picked (or banned) the champion. */
  games: PerGroup;
  /** Wins in those games. */
  wins: number;
}

/** The team's own picks or bans, with the number of games each count is out of. Most frequent first. */
export function championTable(
  games: ReadonlyArray<ScoutedGame>,
  type: ActionType,
): { totals: PerGroup; rows: ChampionRow[] } {
  const byChampion = new Map<string, ScoutedGame[]>();
  for (const game of games) {
    for (const action of game.actions) {
      if (!action.own || action.type !== type) continue;
      const list = byChampion.get(action.championId);
      if (list) list.push(game);
      else byChampion.set(action.championId, [game]);
    }
  }
  const rows = [...byChampion].map(([championId, played]) => ({
    championId,
    games: perGroup(played),
    wins: played.filter((g) => g.won).length,
  }));
  return { totals: perGroup(games), rows: sortRows(rows, "all") };
}

/** Sorts by the count in one group of games, then by the overall count. */
export const sortRows = (rows: ReadonlyArray<ChampionRow>, by: GameGroup): ChampionRow[] =>
  rows.toSorted((a, b) => b.games[by] - a.games[by] || b.games.all - a.games.all || b.wins - a.wins);

export interface Count {
  championId: string;
  games: number;
}

/** How often each ID occurs, most frequent first. */
function tally(ids: ReadonlyArray<string>): Array<[id: string, count: number]> {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const countChampions = (ids: ReadonlyArray<string>): Count[] =>
  tally(ids).map(([championId, games]) => ({ championId, games }));

/**
 * What the team takes at its first turn to pick: one champion when it picks first (slot 7),
 * two when it picks second (slots 8 and 9, answering the other team's first pick).
 */
export function firstRotation(games: ReadonlyArray<ScoutedGame>): Record<"first" | "second", { games: ScoutedGame[]; picks: Count[] }> {
  const turn = (firstPick: boolean, slots: ReadonlyArray<number>) => {
    const played = games.filter((g) => g.firstPick === firstPick);
    const picks = played.flatMap((g) => g.actions.filter((a) => slots.includes(a.slot)).map((a) => a.championId));
    return { games: played, picks: countChampions(picks) };
  };
  return { first: turn(true, [7]), second: turn(false, [8, 9]) };
}

/** How often a champion appears in one set of games and in another. */
export interface Shift {
  championId: string;
  inside: number;
  outside: number;
}

/**
 * The team's picks or bans that belong to one set of games: made there at least twice, and in a
 * larger share of those games than of the others. Largest difference first.
 */
export function moreOftenIn(
  games: ReadonlyArray<ScoutedGame>,
  type: ActionType,
  isInside: (game: ScoutedGame) => boolean,
): { inside: ScoutedGame[]; outside: ScoutedGame[]; shifts: Shift[] } {
  const inside = games.filter(isInside);
  const outside = games.filter((g) => !isInside(g));
  const count = (list: ReadonlyArray<ScoutedGame>): Count[] =>
    countChampions(list.flatMap((g) => g.actions.filter((a) => a.own && a.type === type).map((a) => a.championId)));
  const others = new Map(count(outside).map((c) => [c.championId, c.games]));
  const share = (part: number, of: number): number => (of === 0 ? 0 : part / of);
  const difference = (s: Shift): number => share(s.inside, inside.length) - share(s.outside, outside.length);
  const shifts = count(inside)
    .map(({ championId, games: n }) => ({ championId, inside: n, outside: others.get(championId) ?? 0 }))
    .filter((s) => s.inside >= 2 && difference(s) > 0)
    .sort((x, y) => difference(y) - difference(x));
  return { inside, outside, shifts };
}

export const isLateGame = ({ gameNumber }: { gameNumber: number }): boolean => gameNumber >= 3;

/** Teams faced, most games first. */
export const opponentsFaced = (games: ReadonlyArray<ScoutedGame>): Array<{ teamId: string; games: number }> =>
  tally(games.map((g) => g.opponentId)).map(([teamId, count]) => ({ teamId, games: count }));

export interface PoolEntry extends Count {
  wins: number;
}

/** The champions a player used, most played first. */
export function championPool(appearances: ReadonlyArray<Appearance>): PoolEntry[] {
  const pool = new Map<string, PoolEntry>();
  for (const { championId, won } of appearances) {
    const entry = pool.get(championId) ?? { championId, games: 0, wins: 0 };
    pool.set(championId, { championId, games: entry.games + 1, wins: entry.wins + (won ? 1 : 0) });
  }
  return [...pool.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
}
