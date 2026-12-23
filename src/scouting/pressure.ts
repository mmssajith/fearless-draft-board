// Pool pressure: how many comfort picks each opposing player has left as a Fearless series
// uses champions up, and which bans take away the most.

import { activeGames, fearlessLocks, otherSeat, type DraftPlan, type Seat } from "../draft/plan.ts";
import { applyFilter, championPool, LOW_SAMPLE, type Appearance, type Filter, type PoolEntry, type ScoutedPlayer } from "./stats.ts";

/** A comfort pick is a champion played in at least this many of the games looked at. */
export const COMFORT_GAMES = 3;

export interface PlayerPressure {
  player: ScoutedPlayer;
  appearances: ReadonlyArray<Appearance>;
  /** Too few games to know the player's pool: shown, but never named as running out. */
  lowSample: boolean;
  comfort: ReadonlyArray<PoolEntry>;
  /** For each game of the series, the comfort picks nothing in the plan has taken away. */
  available: ReadonlyArray<ReadonlyArray<PoolEntry>>;
  /**
   * For each game, how many comfort picks are left: `available`, less one for every earlier
   * game in which the plan does not say what the player picks.
   */
  left: ReadonlyArray<number>;
}

/**
 * Pressure on each player in each game of the plan. In a game, a player loses the champions
 * locked by earlier games, banned by either team, or picked by the other team. Their own team's picks in
 * that game only count from the next game on, because one of them may be this player's.
 */
export function poolPressure(
  plan: DraftPlan,
  players: ReadonlyArray<{ player: ScoutedPlayer; appearances: ReadonlyArray<Appearance> }>,
  /** The team the players are on. */
  seat: Seat = "them",
): PlayerPressure[] {
  const games = activeGames(plan);
  const gone = games.map((game, i) => {
    const taken = [...game.ban.us, ...game.ban.them, ...game.pick[otherSeat(seat)]].filter((id) => id !== null);
    return new Set([...fearlessLocks(plan, i, seat).keys(), ...taken]);
  });

  return players.map(({ player, appearances }) => {
    const comfort = championPool(appearances).filter((entry) => entry.games >= COMFORT_GAMES);
    const available = gone.map((taken) => comfort.filter((entry) => !taken.has(entry.championId)));
    // Without a planned pick the player will still use something: assume one comfort pick.
    const unknownPick = games.map(({ pick }) => {
      const picks = pick[seat].filter((id) => id !== null);
      return plan.fearless !== "none" && picks.length < 5 && !comfort.some((c) => picks.includes(c.championId));
    });
    const left = available.map((open, i) => Math.max(0, open.length - unknownPick.slice(0, i).filter(Boolean).length));
    return { player, appearances, lowSample: appearances.length < LOW_SAMPLE, comfort, available, left };
  });
}

/** Pressure on a team's current lineup. Only the patches of the filter count: a pool is the same on either side. */
export const lineupPressure = (
  plan: DraftPlan,
  players: ReadonlyArray<ScoutedPlayer>,
  filter: Filter,
  seat: Seat = "them",
): PlayerPressure[] =>
  poolPressure(
    plan,
    players
      .filter((p) => p.current)
      .map((player) => ({ player, appearances: applyFilter(player.appearances, { ...filter, side: "all", order: "all" }) })),
    seat,
  );

/**
 * The player or players who run out of comfort picks first. When nobody does, those with the
 * fewest left in the last game. Null when no player has enough games to judge.
 */
export function firstToRunOut(
  rows: ReadonlyArray<PlayerPressure>,
): { players: PlayerPressure[]; gameIndex: number; left: number } | null {
  const known = rows.filter((row) => !row.lowSample);
  if (known.length === 0) return null;
  const last = known[0]!.left.length - 1;
  const outAt = known.map((row) => row.left.indexOf(0)).filter((i) => i >= 0);
  const gameIndex = outAt.length > 0 ? Math.min(...outAt) : last;
  const left = outAt.length > 0 ? 0 : Math.min(...known.map((row) => row.left[last]!));
  return { players: known.filter((row) => row.left[gameIndex] === left), gameIndex, left };
}

export interface BanSuggestion {
  championId: string;
  /** Sum over the players affected of the share of their available comfort games it takes away. */
  pressure: number;
  effects: Array<{ player: ScoutedPlayer; games: number; ofGames: number; before: number; after: number }>;
}

/**
 * Bans for one game, most pressure first. A ban weighs more the more a player relies on the
 * champion and the less they have left, and adds up when two players share it.
 */
export function suggestBans(rows: ReadonlyArray<PlayerPressure>, gameIndex: number): BanSuggestion[] {
  const suggestions = new Map<string, BanSuggestion>();
  for (const row of rows) {
    if (row.lowSample) continue;
    const available = row.available[gameIndex]!;
    const ofGames = available.reduce((sum, entry) => sum + entry.games, 0);
    const before = row.left[gameIndex]!;
    for (const { championId, games } of available) {
      const suggestion = suggestions.get(championId) ?? { championId, pressure: 0, effects: [] };
      suggestion.pressure += games / ofGames;
      suggestion.effects.push({ player: row.player, games, ofGames, before, after: Math.max(0, before - 1) });
      suggestions.set(championId, suggestion);
    }
  }
  return [...suggestions.values()].sort((a, b) => b.pressure - a.pressure);
}
