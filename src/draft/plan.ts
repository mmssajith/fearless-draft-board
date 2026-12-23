// A draft plan: a whole series prepared in advance, game by game. Pure data and functions,
// shared by the board, the print view, the export and the plan store.

import { lockedChampions, type FearlessRule, type GamePicks } from "./fearless.ts";
import { DRAFT_ORDER, type ActionType, type DraftStep } from "./order.ts";

/** "us" is the team the plan is made for, "them" the opponent. */
export type Seat = "us" | "them";
export type BestOf = 1 | 3 | 5;

/** Five champion IDs in the order the team makes them; null where nothing is planned. */
export type Five = ReadonlyArray<string | null>;

/**
 * Bans and picks are stored per team, not per draft slot, so changing side or first pick
 * keeps every champion with the team it was planned for.
 */
export interface GamePlan {
  blueSide: Seat;
  /** Separate from the side: since 2026 the red side team can pick first. */
  firstPick: Seat;
  ban: Readonly<Record<Seat, Five>>;
  pick: Readonly<Record<Seat, Five>>;
}

export interface DraftPlan {
  name: string;
  opponentId: string;
  bestOf: BestOf;
  fearless: FearlessRule;
  /** Always five games. Those beyond `bestOf` are kept but unused, so a format change loses nothing. */
  games: ReadonlyArray<GamePlan>;
}

/** One of the 20 draft steps, resolved to a team of the plan and the champion planned for it. */
export interface PlanSlot extends DraftStep {
  seat: Seat;
  /** 0-based position among the team's own bans or picks. */
  index: number;
  championId: string | null;
}

/** Why a champion cannot go in a slot. `gameIndex` and `seat` say where it is already used. */
export interface Block {
  reason: ActionType | "fearless";
  gameIndex: number;
  seat: Seat;
}

export const MAX_GAMES = 5;
export const MAX_NAME_LENGTH = 80;
const EMPTY_FIVE: Five = [null, null, null, null, null];

export const otherSeat = (seat: Seat): Seat => (seat === "us" ? "them" : "us");

export function newPlan(name: string, opponentId: string, bestOf: BestOf): DraftPlan {
  const game: GamePlan = {
    blueSide: "us",
    firstPick: "us",
    ban: { us: EMPTY_FIVE, them: EMPTY_FIVE },
    pick: { us: EMPTY_FIVE, them: EMPTY_FIVE },
  };
  return { name, opponentId, bestOf, fearless: "full", games: Array.from({ length: MAX_GAMES }, () => game) };
}

/** The games the series format can reach. */
export const activeGames = (plan: DraftPlan): ReadonlyArray<GamePlan> => plan.games.slice(0, plan.bestOf);

/** For each draft step, how many bans or picks the same team has made before it. */
const STEP_INDEX = DRAFT_ORDER.map(
  (step, i) => DRAFT_ORDER.slice(0, i).filter((s) => s.team === step.team && s.type === step.type).length,
);

/** The 20 slots of a game in draft order. */
export function slotsOf(game: GamePlan): PlanSlot[] {
  return DRAFT_ORDER.map((step, i) => {
    const seat = step.team === "A" ? game.firstPick : otherSeat(game.firstPick);
    const index = STEP_INDEX[i]!;
    return { ...step, seat, index, championId: game[step.type][seat][index] ?? null };
  });
}

export function updateGame(plan: DraftPlan, gameIndex: number, change: Partial<GamePlan>): DraftPlan {
  return { ...plan, games: plan.games.map((game, i) => (i === gameIndex ? { ...game, ...change } : game)) };
}

/** Puts a champion in a slot (1 to 20) of a game, or empties the slot with null. */
export function setSlot(plan: DraftPlan, gameIndex: number, slot: number, championId: string | null): DraftPlan {
  const game = plan.games[gameIndex]!;
  const { type, seat, index } = slotsOf(game)[slot - 1]!;
  const five = game[type][seat].map((current, i) => (i === index ? championId : current));
  return updateGame(plan, gameIndex, { [type]: { ...game[type], [seat]: five } });
}

/**
 * The slot to fill after `slot`: the next empty one, or null at the end of the draft. Empty
 * slots before it are left alone, because a coach may plan a missed ban or only one team's picks.
 */
export function nextEmptySlot(game: GamePlan, slot: number): number | null {
  return slotsOf(game).find((s) => s.slot > slot && s.championId === null)?.slot ?? null;
}

/** Where to continue a game: after the last filled slot. */
export function resumeSlot(game: GamePlan): number | null {
  return nextEmptySlot(game, slotsOf(game).findLast((s) => s.championId !== null)?.slot ?? 0);
}

const picksOf = (game: GamePlan): GamePicks =>
  new Map((["us", "them"] as const).map((seat) => [seat, game.pick[seat].filter((id) => id !== null)]));

/** Champions a team cannot pick in a game because the Fearless rule locked them in an earlier one. */
export function fearlessLocks(plan: DraftPlan, gameIndex: number, picker: Seat): Map<string, Block> {
  const locked = lockedChampions(plan.fearless, plan.games.slice(0, gameIndex).map(picksOf), picker);
  return new Map(
    [...locked].map(([championId, earlier]) => [
      championId,
      { reason: "fearless", gameIndex: earlier.gameIndex, seat: earlier.teamId as Seat },
    ]),
  );
}

/** Champions a team can no longer pick in a game: locked by the Fearless rule, or already in this draft. */
export function usedUp(plan: DraftPlan, gameIndex: number, picker: Seat): Set<string> {
  const here = slotsOf(plan.games[gameIndex]!).flatMap((s) => s.championId ?? []);
  return new Set([...fearlessLocks(plan, gameIndex, picker).keys(), ...here]);
}

/**
 * Champions that cannot go in a slot, with the reason: banned or picked in the same game, or
 * locked by the Fearless rule. A ban is aimed at the other team, so it is blocked when the
 * other team could not pick the champion anyway.
 */
export function blockedChampions(plan: DraftPlan, gameIndex: number, slot: number): Map<string, Block> {
  const slots = slotsOf(plan.games[gameIndex]!);
  const target = slots[slot - 1]!;
  const blocked = fearlessLocks(plan, gameIndex, target.type === "pick" ? target.seat : otherSeat(target.seat));
  for (const other of slots) {
    if (other.slot === slot || other.championId === null || blocked.has(other.championId)) continue;
    blocked.set(other.championId, { reason: other.type, gameIndex, seat: other.seat });
  }
  return blocked;
}

/**
 * Filled slots that break the rules, by slot number. The board never offers a blocked champion,
 * but editing an earlier game or the Fearless rule can invalidate a later game.
 */
export function gameConflicts(plan: DraftPlan, gameIndex: number): Map<number, Block> {
  const conflicts = new Map<number, Block>();
  for (const { slot, championId } of slotsOf(plan.games[gameIndex]!)) {
    const block = championId === null ? undefined : blockedChampions(plan, gameIndex, slot).get(championId);
    if (block) conflicts.set(slot, block);
  }
  return conflicts;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isSeat = (value: unknown): value is Seat => value === "us" || value === "them";
const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 64;
const isBestOf = (value: unknown): value is BestOf => value === 1 || value === 3 || value === 5;

/** Checks a plan that crossed a trust boundary and returns a clean copy. Throws when it is malformed. */
export function parsePlan(value: unknown): DraftPlan {
  const fail = (what: string): never => {
    throw new Error(`Invalid draft plan: ${what}`);
  };
  const fives = (sides: unknown, what: string): Record<Seat, Five> => {
    if (!isObject(sides)) return fail(what);
    const five = (list: unknown): Five =>
      Array.isArray(list) && list.length === 5 && list.every((id) => id === null || isId(id)) ? [...list] : fail(what);
    return { us: five(sides.us), them: five(sides.them) };
  };
  if (!isObject(value)) return fail("not an object");
  const { name, opponentId, bestOf, fearless, games } = value;
  if (typeof name !== "string" || name.trim() === "" || name.length > MAX_NAME_LENGTH) return fail("name");
  if (!isId(opponentId)) return fail("opponent");
  if (!isBestOf(bestOf)) return fail("series format");
  if (fearless !== "full" && fearless !== "team" && fearless !== "none") return fail("Fearless rule");
  if (!Array.isArray(games) || games.length !== MAX_GAMES) return fail("games");
  return {
    name: name.trim(),
    opponentId,
    bestOf,
    fearless,
    games: games.map((game: unknown) => {
      if (!isObject(game) || !isSeat(game.blueSide) || !isSeat(game.firstPick)) return fail("side or first pick");
      return {
        blueSide: game.blueSide,
        firstPick: game.firstPick,
        ban: fives(game.ban, "bans"),
        pick: fives(game.pick, "picks"),
      };
    }),
  };
}
