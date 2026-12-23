// Reduces a final series state to the small records the database stores.

import { alignDraft, type ActionType, type DraftPhase } from "../draft/order.ts";
import type { FeedGame, FeedSeriesState, FeedSession, Position } from "./feed.ts";
import { inferRoles, type PlayerSignals, type Role } from "./roles.ts";

export interface DraftActionData {
  slot: number;
  phase: DraftPhase;
  type: ActionType;
  teamId: string;
  championId: string;
  championName: string;
}

export interface GamePlayerData {
  signals: PlayerSignals;
  name: string;
  championId: string;
  championName: string;
}

export interface GameTeamData {
  teamId: string;
  name: string;
  side: string;
  won: boolean;
  kills: number;
  /** Players who took part: active and with a champion. */
  players: GamePlayerData[];
  /** Roles inferred from this game alone; null unless the team has exactly five active players. */
  inferredRoles: Map<string, Role> | null;
}

export interface GameData {
  gameId: string;
  gameNumber: number;
  patch: string | null;
  startedAt: string | null;
  finished: boolean;
  durationSeconds: number | null;
  teams: GameTeamData[];
  /** Null when the game has no usable draft (no actions, or not ten picks). */
  draft: { firstPickTeamId: string; actions: DraftActionData[] } | null;
}

export interface SeriesData {
  seriesId: string;
  format: string;
  valid: boolean;
  finished: boolean;
  startedAt: string | null;
  teams: Array<{ teamId: string; name: string; score: number; won: boolean }>;
  games: GameData[];
}

/**
 * The session that holds the series result. A file can contain a second session that is only an
 * invalid fragment, so valid sessions win, then the one with more finished games, then the later.
 */
export function chooseSession(sessions: ReadonlyArray<FeedSession>): FeedSession | null {
  let best: FeedSession | null = null;
  const rank = (s: FeedSession): [number, number] => [
    s.finalState!.valid ? 1 : 0,
    s.finalState!.games.filter((g) => g.finished).length,
  ];
  for (const session of sessions) {
    if (!session.finalState) continue;
    if (best === null) {
      best = session;
      continue;
    }
    const [a, b] = [rank(session), rank(best)];
    if (a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1])) best = session;
  }
  return best;
}

function extractDraft(game: FeedGame): GameData["draft"] {
  const actions = [...game.draftActions].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const aligned = alignDraft(actions.map((a) => ({ type: a.type, teamId: a.drafter.id })));
  if (!aligned || actions.filter((a) => a.type === "pick").length !== 10) return null;
  return {
    firstPickTeamId: aligned.firstPickTeamId,
    actions: actions.map((action, i) => {
      const step = aligned.steps[i]!;
      return {
        slot: step.slot,
        phase: step.phase,
        type: step.type,
        teamId: action.drafter.id,
        championId: action.draftable.id,
        championName: action.draftable.name,
      };
    }),
  };
}

function extractGame(game: FeedGame, earlyPositions: Map<string, Position[]> | undefined): GameData {
  return {
    gameId: game.id,
    gameNumber: game.sequenceNumber,
    patch: game.titleVersion?.name ?? null,
    startedAt: game.startedAt ?? null,
    finished: game.finished,
    durationSeconds: game.clock?.currentSeconds ?? null,
    draft: extractDraft(game),
    teams: game.teams.map((team) => {
      const players = team.players
        // A few team-games list a sixth "active" player with an empty champion.
        .filter((p) => p.participationStatus === "active" && p.character?.id)
        .map((p): GamePlayerData => {
          const kills = (unit: string): number =>
            p.unitKills?.find((u) => u.unitName === unit)?.count ?? 0;
          return {
            name: p.name.trim(),
            championId: p.character!.id,
            championName: p.character!.name,
            signals: {
              playerId: p.id,
              itemNames: p.inventory?.items?.map((item) => item.name) ?? [],
              minionKills: kills("minion"),
              neutralMinionKills: kills("neutralMinion"),
              earlyPositions: earlyPositions?.get(p.id) ?? [],
            },
          };
        });
      return {
        teamId: team.id,
        name: team.name,
        side: team.side,
        won: team.won,
        kills: team.score,
        players,
        inferredRoles: inferRoles(players.map((p) => p.signals)),
      };
    }),
  };
}

export function extractSeries(state: FeedSeriesState, session: FeedSession): SeriesData {
  return {
    seriesId: state.id,
    format: state.format,
    valid: state.valid,
    finished: state.finished,
    startedAt: state.startedAt ?? null,
    teams: state.teams.map((t) => ({ teamId: t.id, name: t.name, score: t.score, won: t.won })),
    games: state.games
      .map((game) => extractGame(game, session.earlyPositions.get(game.id)))
      .sort((a, b) => a.gameNumber - b.gameNumber),
  };
}
