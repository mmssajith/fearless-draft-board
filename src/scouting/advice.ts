// Recommendations for one game of the plan, as short sentences with the games behind each one.
// Fixed rules only: the same plan and data always give the same advice.

import type { ActionType } from "../draft/order.ts";
import { usedUp, type DraftPlan, type Seat } from "../draft/plan.ts";
import { lineupPressure, type PlayerPressure } from "./pressure.ts";
import {
  applyFilter,
  isLateGame,
  latestSeason,
  LOW_SAMPLE,
  playerLabel,
  type Appearance,
  type Filter,
  type ScoutedGame,
  type Side,
  type TeamScouting,
} from "./stats.ts";

/** A sentence and the games its numbers are counted in. */
export interface Fact {
  text: string;
  games: ReadonlyArray<ScoutedGame | Appearance>;
}

export interface Advice {
  championId: string;
  /** Higher comes first. Adds up shares that the facts state. */
  score: number;
  facts: Fact[];
}

/** A habit needs this many games before it is worth a recommendation. */
const MIN_TIMES = 3;

/**
 * A share that few games cannot inflate: below LOW_SAMPLE games it counts as if there had been
 * that many, so 2 of 2 weighs less than 7 of 10.
 */
const cautiousShare = (part: number, whole: number): number => part / Math.max(whole, LOW_SAMPLE);

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

const byScore = (a: Advice, b: Advice): number => b.score - a.score || a.championId.localeCompare(b.championId);

/** For each game, the champions either team picked earlier in the same series. */
export function pickedEarlier(games: ReadonlyArray<ScoutedGame>): Map<ScoutedGame, Set<string>> {
  const series = Map.groupBy(games, (g) => g.seriesId);
  return new Map(
    games.map((game) => {
      const earlier = series.get(game.seriesId)!.filter((g) => g.gameNumber < game.gameNumber);
      return [game, new Set(earlier.flatMap((g) => g.actions.filter((a) => a.type === "pick").map((a) => a.championId)))];
    }),
  );
}

const did = (game: ScoutedGame, type: ActionType, championId: string): boolean =>
  game.actions.some((a) => a.own && a.type === type && a.championId === championId);

/**
 * Whether the team could have picked (or banned) the champion: it did, or the champion was not
 * locked by an earlier game, banned, or, for a pick, taken by the other team.
 */
function wasOpen(game: ScoutedGame, type: ActionType, championId: string, earlier: ReadonlySet<string>): boolean {
  if (did(game, type, championId)) return true;
  if (earlier.has(championId)) return false;
  return !game.actions.some((a) => a.championId === championId && (a.type === "ban" || (type === "pick" && !a.own)));
}

interface Situation {
  /** Completes "Picked in 7 of 10 …". */
  label: string;
  games: ReadonlyArray<ScoutedGame>;
}

/** The situations like this game of the plan, closest first and all games last. */
function situationsLike(games: ReadonlyArray<ScoutedGame>, gameIndex: number, side: Side): Situation[] {
  const gameNumber = gameIndex + 1;
  const late = isLateGame({ gameNumber });
  const label = late ? "Games 3 to 5" : `Game ${gameNumber}s`;
  const same = games.filter((g) => (late ? isLateGame(g) : g.gameNumber === gameNumber));
  return [
    { label: `${label} on ${side} side`, games: same.filter((g) => g.side === side) },
    { label, games: same },
    { label: "games", games },
  ];
}

export interface AdviceInput {
  plan: DraftPlan;
  gameIndex: number;
  filter: Filter;
  them: TeamScouting;
}

/** The champions that nobody has used and the players who still need one, for one team in one game. */
function openDraft(plan: DraftPlan, gameIndex: number, seat: Seat, rows: ReadonlyArray<PlayerPressure>) {
  const used = usedUp(plan, gameIndex, seat);
  // The plan does not say who plays a pick: credit it to whoever has played it most.
  const settled = new Set(
    plan.games[gameIndex]!.pick[seat].flatMap((championId) => {
      const played = rows
        .map((row) => ({ id: row.player.id, times: row.appearances.filter((a) => a.championId === championId).length }))
        .filter((p) => p.times > 0)
        .sort((a, b) => b.times - a.times);
      return played.slice(0, 1).map((p) => p.id);
    }),
  );
  return { used, waiting: rows.filter((row) => !settled.has(row.player.id)) };
}

/**
 * The patches to judge our own players on: our whole season while the range is the opponent's
 * whole season (they may have stopped playing earlier than we did), otherwise the chosen range.
 */
function ourRange(filter: Filter, them: TeamScouting, us: TeamScouting): Filter {
  const season = latestSeason(them.games);
  const untouched = filter.fromPatch === season.fromPatch && filter.toPatch === season.toPatch;
  return untouched ? latestSeason(us.games) : filter;
}

const patchGames = (team: TeamScouting, filter: Filter): ScoutedGame[] =>
  applyFilter(team.games, { ...filter, side: "all", order: "all" });

/** The share a champion has of the comfort games a player still has available in a game. */
function comfortShare(row: PlayerPressure, gameIndex: number, championId: string) {
  const open = row.available[gameIndex]!;
  const entry = open.find((e) => e.championId === championId);
  if (row.lowSample || !entry) return null;
  return { games: entry.games, wins: entry.wins, of: open.reduce((sum, e) => sum + e.games, 0) };
}

/**
 * Champions to ban: how often the opponent takes the champion when it can, plus the share of a
 * player's remaining comfort games that the ban takes away.
 */
export function banAdvice({ plan, gameIndex, filter, them }: AdviceInput): Advice[] {
  const game = plan.games[gameIndex]!;
  const games = patchGames(them, filter);
  const earlier = pickedEarlier(games);
  const { used, waiting } = openDraft(plan, gameIndex, "them", lineupPressure(plan, them.players, filter));
  const theirSide: Side = game.blueSide === "them" ? "blue" : "red";
  const situations = situationsLike(games, gameIndex, theirSide);
  const opensDraft = game.firstPick === "them" && game.pick.them[0] === null;

  // Only champions someone still waiting for a pick has played: a champion of a former player,
  // or of a role that is already filled, is not a threat in this game.
  const candidates = new Set(waiting.flatMap((row) => row.appearances.map((a) => a.championId)));
  const advice: Advice[] = [];
  for (const championId of candidates) {
    if (used.has(championId)) continue;
    const facts: Fact[] = [];

    const openIn = (list: ReadonlyArray<ScoutedGame>) =>
      list.filter((g) => wasOpen(g, "pick", championId, earlier.get(g)!));
    const all = openIn(games);
    const total = all.filter((g) => did(g, "pick", championId)).length;
    const effects = waiting.flatMap((row) => {
      const share = comfortShare(row, gameIndex, championId);
      return share ? [{ row, ...share }] : [];
    });
    if (total < MIN_TIMES && effects.length === 0) continue;

    let score = 0;
    if (all.length > 0) {
      // The closest situation with enough games, or all games when none has enough.
      const { label, open } = situations
        .map((s) => ({ label: s.label, open: openIn(s.games) }))
        .find((s, i) => s.open.length >= LOW_SAMPLE || i === situations.length - 1)!;
      const picked = open.filter((g) => did(g, "pick", championId));
      score += cautiousShare(picked.length, open.length);
      facts.push({
        text:
          `Picked in ${picked.length} of ${open.length} ${label} where it was open` +
          (picked.length > 0 ? `, won ${record(picked.filter((g) => g.won).length, picked.length)}.` : "."),
        games: open,
      });
    }
    for (const { row, games: n, of } of effects) {
      score += n / of;
      const left = row.left[gameIndex]!;
      facts.push({
        text: `Takes away ${n} of the ${of} comfort games ${playerLabel(row.player)} has left: ${left} → ${count(Math.max(0, left - 1), "comfort pick")}.`,
        games: row.appearances,
      });
    }
    if (opensDraft) {
      const first = all.filter((g) => g.firstPick);
      const opened = first.filter((g) => g.actions.some((a) => a.slot === 7 && a.championId === championId));
      if (opened.length >= MIN_TIMES) {
        facts.push({ text: `Their opening pick in ${opened.length} of ${first.length} games with first pick where it was open.`, games: first });
      }
    }
    advice.push({ championId, score, facts });
  }
  return advice.sort(byScore);
}

/** Wins out of games, with the percentage only where it rests on enough games. */
const record = (wins: number, games: number): string =>
  `${wins} of ${games}${games >= LOW_SAMPLE ? ` (${Math.round((100 * wins) / games)}%)` : ""}`;

/**
 * Champions for us to pick: the share of our player's available comfort games, plus the share of
 * the opponent's that the pick takes away. Under full Fearless a pick takes the champion away for
 * the rest of the series, so its effect is measured in the next game.
 */
export function pickAdvice({ plan, gameIndex, filter, them, us }: AdviceInput & { us: TeamScouting }): Advice[] {
  const ours = openDraft(plan, gameIndex, "us", lineupPressure(plan, us.players, ourRange(filter, them, us), "us"));
  const rows = lineupPressure(plan, them.players, filter);
  const lasts = plan.fearless === "full" && gameIndex + 1 < plan.bestOf;
  const targets = lasts ? rows : openDraft(plan, gameIndex, "them", rows).waiting;
  const effectIn = lasts ? gameIndex + 1 : gameIndex;

  const advice = new Map<string, Advice>();
  for (const row of ours.waiting) {
    for (const { championId } of row.available[gameIndex]!) {
      const share = comfortShare(row, gameIndex, championId);
      if (!share || ours.used.has(championId)) continue;
      const entry = advice.get(championId) ?? { championId, score: 0, facts: [] };
      entry.score += share.games / share.of;
      entry.facts.push({
        text: `${playerLabel(row.player)} played it in ${share.games} of ${row.appearances.length} games, won ${record(share.wins, share.games)}.`,
        games: row.appearances,
      });
      advice.set(championId, entry);
    }
  }
  for (const entry of advice.values()) {
    for (const row of targets) {
      const share = comfortShare(row, effectIn, entry.championId);
      if (!share) continue;
      entry.score += share.games / share.of;
      entry.facts.push({
        text:
          `${lasts ? "Locks it for the rest of the series" : "Keeps it from them in this game"}: ` +
          `${share.games} of the ${share.of} comfort games ${playerLabel(row.player)} has left${lasts ? ` for Game ${effectIn + 1}` : ""}.`,
        games: row.appearances,
      });
    }
  }
  return [...advice.values()].sort(byScore);
}

/**
 * Bans to expect: how often the opponent bans a champion when it can, in games against us when
 * there are enough of those.
 */
export function expectedBans(input: AdviceInput & { us: TeamScouting | null; ourTeamId: string; ourName: string }): Advice[] {
  const { plan, gameIndex, filter, them, us, ourTeamId, ourName } = input;
  const games = patchGames(them, filter);
  const earlier = pickedEarlier(games);
  const used = usedUp(plan, gameIndex, "us");
  const against = games.filter((g) => g.opponentId === ourTeamId);
  const direct = against.length >= LOW_SAMPLE;
  const sample = direct ? against : games;
  const others = games.filter((g) => g.opponentId !== ourTeamId);
  const ourRows = us ? lineupPressure(plan, us.players, ourRange(filter, them, us), "us") : [];

  const banned = new Set(sample.flatMap((g) => g.actions.filter((a) => a.own && a.type === "ban").map((a) => a.championId)));
  const advice: Advice[] = [];
  for (const championId of banned) {
    if (used.has(championId)) continue;
    const tally = (list: ReadonlyArray<ScoutedGame>) => {
      const open = list.filter((g) => wasOpen(g, "ban", championId, earlier.get(g)!));
      return { open, times: open.filter((g) => did(g, "ban", championId)).length };
    };
    const { open, times } = tally(sample);
    if (times < MIN_TIMES) continue;
    const facts: Fact[] = [
      { text: `Banned in ${times} of ${open.length} games${direct ? ` against ${ourName}` : ""} where it was open.`, games: open },
    ];
    const elsewhere = tally(others);
    if (direct && elsewhere.open.length > 0) {
      facts.push({ text: `Against other teams: ${elsewhere.times} of ${elsewhere.open.length}.`, games: elsewhere.open });
    }
    for (const row of ourRows) {
      const share = comfortShare(row, gameIndex, championId);
      if (share) {
        facts.push({
          text: `Would cost ${playerLabel(row.player)} a comfort pick: ${share.games} of ${row.appearances.length} games, won ${record(share.wins, share.games)}.`,
          games: row.appearances,
        });
      }
    }
    advice.push({ championId, score: cautiousShare(times, open.length), facts });
  }
  return advice.sort(byScore);
}
