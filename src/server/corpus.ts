// Read queries on the ingested corpus.

import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import { DB_PATH, OUR_TEAM_ID } from "../config.ts";
import { ROLES, type Role } from "../ingest/roles.ts";
import type { Appearance, ScoutedGame, ScoutedPlayer, Side, TeamScouting } from "../scouting/stats.ts";

export interface Champion {
  id: string;
  name: string;
  /** Roles the champion is played in, most frequent first. Empty if it was never picked. */
  roles: Role[];
}

export interface Team {
  id: string;
  name: string;
  /** League of the team's most recent series, for example "LCS". */
  league: string;
}

export const corpusExists = (): boolean => existsSync(DB_PATH);

/** Opens the database per call: an open handle would stop `npm run ingest` replacing the file on Windows. */
function query<T>(run: (db: Database.Database) => T): T {
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  try {
    return run(db);
  } finally {
    db.close();
  }
}

/** All champions by name. Roles under 5% of a champion's games are one-off picks and left out. */
export function getChampions(): Champion[] {
  const rows = query((db) =>
    db
      .prepare<[], { id: string; name: string; role: Role | null }>(
        `WITH played AS (
           SELECT champion_id, role, COUNT(*) AS games,
                  SUM(COUNT(*)) OVER (PARTITION BY champion_id) AS total
           FROM game_players JOIN games USING (game_id)
           WHERE counted = 1 AND role IS NOT NULL
           GROUP BY champion_id, role
         )
         SELECT c.champion_id AS id, c.name, p.role
         FROM champions c
         LEFT JOIN played p ON p.champion_id = c.champion_id AND p.games >= 0.05 * p.total
         ORDER BY c.name, p.games DESC`,
      )
      .all(),
  );
  const champions = new Map<string, Champion>();
  for (const { id, name, role } of rows) {
    const champion = champions.get(id) ?? { id, name, roles: [] };
    if (role) champion.roles.push(role);
    champions.set(id, champion);
  }
  return [...champions.values()];
}

/** Teams with counted games, our own league first, then by league and name. */
export function getTeams(): Team[] {
  const teams = query((db) =>
    db
      .prepare<[], { id: string; name: string; event: string }>(
        // SQLite takes the bare column (event) from the row that holds the MAX.
        `SELECT t.team_id AS id, t.name, s.event, MAX(s.scheduled_start)
         FROM teams t
         JOIN game_teams gt USING (team_id)
         JOIN games g USING (game_id)
         JOIN series s USING (series_id)
         WHERE g.counted = 1 AND s.event NOT LIKE '%Cross-Conference%'
         GROUP BY t.team_id`,
      )
      .all(),
  ).map(({ id, name, event }) => ({ id, name, league: event.split(" - ")[0]! }));
  const ourLeague = teams.find((t) => t.id === OUR_TEAM_ID)?.league;
  return teams.sort(
    (a, b) =>
      Number(b.league === ourLeague) - Number(a.league === ourLeague) ||
      a.league.localeCompare(b.league) ||
      a.name.localeCompare(b.name),
  );
}

/** The opponent of our most recent series: the default for a new plan. */
export function getLatestOpponentId(): string | undefined {
  return query((db) =>
    db
      .prepare<[string, string], { id: string }>(
        `SELECT o.team_id AS id
         FROM series_teams u
         JOIN series_teams o ON o.series_id = u.series_id AND o.team_id <> ?
         JOIN series s ON s.series_id = u.series_id
         WHERE u.team_id = ?
         ORDER BY s.scheduled_start DESC LIMIT 1`,
      )
      .get(OUR_TEAM_ID, OUR_TEAM_ID),
  )?.id;
}

/** Everything the scouting panel needs about one team, or null if it has no counted games. */
export function getScouting(teamId: string): TeamScouting | null {
  type GameRow = Omit<ScoutedGame, "won" | "firstPick" | "actions"> & {
    gameId: string;
    opponentName: string;
    firstPick: number;
    won: number;
  };
  type ActionRow = { gameId: string; slot: number; type: "ban" | "pick"; own: number; championId: string };
  type PlayerRow = Omit<Appearance, "won" | "firstPick" | "side"> & {
    playerId: string;
    name: string;
    role: Role | null;
    side: Side;
    firstPick: number | null;
    won: number;
    gameId: string;
  };
  const { games, actions, played } = query((db) => ({
    games: db
      .prepare<[string], GameRow>(
        `SELECT g.game_id AS gameId, g.series_id AS seriesId, g.game_number AS gameNumber, g.patch, s.scheduled_start AS date,
                u.side, u.first_pick AS firstPick, u.won, o.team_id AS opponentId, t.name AS opponentName
         FROM game_teams u
         JOIN game_teams o ON o.game_id = u.game_id AND o.team_id <> u.team_id
         JOIN teams t ON t.team_id = o.team_id
         JOIN games g ON g.game_id = u.game_id
         JOIN series s ON s.series_id = g.series_id
         WHERE u.team_id = ? AND g.counted = 1 AND g.has_draft = 1
         ORDER BY s.scheduled_start, g.game_number`,
      )
      .all(teamId),
    actions: db
      .prepare<[string, string], ActionRow>(
        `SELECT a.game_id AS gameId, a.slot, a.type, a.team_id = ? AS own, a.champion_id AS championId
         FROM draft_actions a
         JOIN game_teams u ON u.game_id = a.game_id AND u.team_id = ?
         ORDER BY a.slot`,
      )
      .all(teamId, teamId),
    // Every game of everyone who has played for the team, including games for other teams:
    // a pool belongs to the player.
    played: db
      .prepare<[string], PlayerRow>(
        `SELECT p.player_id AS playerId, p.name, gp.role, gp.champion_id AS championId, gp.team_id AS teamId,
                gp.game_id AS gameId, g.game_number AS gameNumber, g.patch, s.scheduled_start AS date, gt.side, gt.first_pick AS firstPick, gt.won
         FROM game_players gp
         JOIN players p ON p.player_id = gp.player_id
         JOIN game_teams gt ON gt.game_id = gp.game_id AND gt.team_id = gp.team_id
         JOIN games g ON g.game_id = gp.game_id
         JOIN series s ON s.series_id = g.series_id
         WHERE g.counted = 1
           AND gp.player_id IN (SELECT m.player_id FROM game_players m JOIN games USING (game_id)
                                WHERE m.team_id = ? AND counted = 1)
         ORDER BY s.scheduled_start DESC, g.game_number DESC`,
      )
      .all(teamId),
  }));
  const latestGameId = played.find((row) => row.teamId === teamId)?.gameId;
  if (latestGameId === undefined) return null;

  const actionsByGame = Map.groupBy(actions, (a) => a.gameId);
  const roleOrder = (player: ScoutedPlayer): number => (player.role ? ROLES.indexOf(player.role) : ROLES.length);
  // Rows run from the latest game back, so players come out ordered by their latest game.
  const players = [...Map.groupBy(played, (row) => row.playerId)]
    .map(([id, rows]) => ({ id, rows, latest: rows.find((row) => row.teamId === teamId)! }))
    .sort((a, b) => b.latest.date.localeCompare(a.latest.date))
    .map(({ id, rows, latest }): ScoutedPlayer => ({
      id,
      name: latest.name,
      role: latest.role,
      current: latest.gameId === latestGameId,
      appearances: rows.map(({ championId, patch, date, gameNumber, side, firstPick, won, teamId: playedFor }) => ({
        championId,
        teamId: playedFor,
        patch,
        date,
        gameNumber,
        side,
        firstPick: firstPick === null ? null : firstPick === 1,
        won: won === 1,
      })),
    }));

  return {
    teamId,
    games: games.map(({ gameId, opponentName: _, firstPick, won, ...game }) => ({
      ...game,
      firstPick: firstPick === 1,
      won: won === 1,
      actions: (actionsByGame.get(gameId) ?? []).map(({ slot, type, own, championId }) => ({
        slot,
        type,
        own: own === 1,
        championId,
      })),
    })),
    players: [
      ...players.filter((p) => p.current).sort((a, b) => roleOrder(a) - roleOrder(b)),
      ...players.filter((p) => !p.current),
    ],
    opponentNames: Object.fromEntries(games.map((g) => [g.opponentId, g.opponentName])),
  };
}
