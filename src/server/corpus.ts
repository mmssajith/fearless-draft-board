// Read queries on the ingested corpus.

import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import { DB_PATH, OUR_TEAM_ID } from "../config.ts";
import type { Role } from "../ingest/roles.ts";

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
