// Writes the ingested corpus to SQLite. The feed is the single source for series, games,
// drafts and rosters; the meta tables only supply display names.

import { mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { detectFearlessRule } from "../draft/fearless.ts";
import type { SeriesData } from "./extract.ts";
import { resolveRoles, type Role } from "./roles.ts";

const SCHEMA = `
CREATE TABLE teams (
  team_id     TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  other_names TEXT
) STRICT;

CREATE TABLE players (
  player_id      TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  latest_team_id TEXT,
  primary_role   TEXT
) STRICT;

CREATE TABLE champions (
  champion_id TEXT PRIMARY KEY,
  name        TEXT NOT NULL
) STRICT;

CREATE TABLE series (
  series_id       TEXT PRIMARY KEY,
  event           TEXT NOT NULL,
  stage           TEXT NOT NULL,
  scheduled_start TEXT NOT NULL,
  started_at      TEXT,
  format          TEXT NOT NULL,
  best_of         INTEGER NOT NULL,
  valid           INTEGER NOT NULL,  -- GRID's flag; invalid series are excluded from statistics
  finished        INTEGER NOT NULL,
  complete        INTEGER NOT NULL,  -- every game of the final score is present; else no series-level results
  fearless_rule   TEXT               -- 'full', 'team', 'none'; NULL below two drafted games
) STRICT;

CREATE TABLE series_teams (
  series_id TEXT NOT NULL REFERENCES series,
  team_id   TEXT NOT NULL REFERENCES teams,
  score     INTEGER NOT NULL,
  won       INTEGER NOT NULL,
  PRIMARY KEY (series_id, team_id)
) STRICT;

CREATE TABLE games (
  game_id          TEXT PRIMARY KEY,
  series_id        TEXT NOT NULL REFERENCES series,
  game_number      INTEGER NOT NULL,
  patch            TEXT,
  started_at       TEXT,
  finished         INTEGER NOT NULL,
  duration_seconds INTEGER,
  counted          INTEGER NOT NULL,  -- valid series and finished game: use in statistics
  has_draft        INTEGER NOT NULL
) STRICT;
CREATE INDEX games_series ON games (series_id, game_number);

CREATE TABLE game_teams (
  game_id    TEXT NOT NULL REFERENCES games,
  team_id    TEXT NOT NULL REFERENCES teams,
  side       TEXT NOT NULL,   -- 'blue' or 'red'
  first_pick INTEGER,         -- separate from side since 2026; NULL without a draft
  won        INTEGER NOT NULL,
  kills      INTEGER NOT NULL,
  PRIMARY KEY (game_id, team_id)
) STRICT;
CREATE INDEX game_teams_team ON game_teams (team_id);

CREATE TABLE draft_actions (
  game_id     TEXT NOT NULL REFERENCES games,
  slot        INTEGER NOT NULL,  -- 1 to 20 in the standard order; a missed ban leaves a gap
  phase       TEXT NOT NULL,     -- 'ban1', 'pick1', 'ban2', 'pick2'
  type        TEXT NOT NULL,     -- 'ban' or 'pick'
  team_id     TEXT NOT NULL REFERENCES teams,
  champion_id TEXT NOT NULL REFERENCES champions,
  PRIMARY KEY (game_id, slot)
) STRICT;
CREATE INDEX draft_actions_team ON draft_actions (team_id, type);
CREATE INDEX draft_actions_champion ON draft_actions (champion_id);

CREATE TABLE game_players (
  game_id     TEXT NOT NULL REFERENCES games,
  team_id     TEXT NOT NULL REFERENCES teams,
  player_id   TEXT NOT NULL REFERENCES players,
  champion_id TEXT NOT NULL REFERENCES champions,
  role        TEXT,   -- 'top', 'jungle', 'mid', 'bot', 'support'
  role_source TEXT,   -- 'quest', 'majority', 'game'
  PRIMARY KEY (game_id, player_id)
) STRICT;
CREATE INDEX game_players_player ON game_players (player_id);
CREATE INDEX game_players_team ON game_players (team_id);
`;

export interface MetaRows {
  series: Map<string, { event: string; stage: string; scheduled_start: string }>;
  teams: Array<{ team_id: string; name: string; other_names: string }>;
  players: Array<{ player_id: string; name: string; latest_team_id: string }>;
  champions: Array<{ character_id: string; name: string }>;
}

export function writeDatabase(
  path: string,
  corpus: ReadonlyArray<SeriesData>,
  meta: MetaRows,
  majority: ReadonlyMap<string, Role>,
): void {
  // Built next to the target and renamed at the end, so a failed ingest keeps the previous file.
  const building = `${path}.building`;
  mkdirSync(dirname(path), { recursive: true });
  rmSync(building, { force: true });
  const db = new Database(building);
  db.exec(SCHEMA);

  // Meta names first; anything the feed mentions that the meta tables lack is added from the feed.
  const insertTeam = db.prepare("INSERT OR IGNORE INTO teams VALUES (?, ?, ?)");
  const insertPlayer = db.prepare("INSERT OR IGNORE INTO players VALUES (?, ?, ?, ?)");
  const insertChampion = db.prepare("INSERT OR IGNORE INTO champions VALUES (?, ?)");
  const insertSeries = db.prepare("INSERT INTO series VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insertSeriesTeam = db.prepare("INSERT INTO series_teams VALUES (?, ?, ?, ?)");
  const insertGame = db.prepare("INSERT INTO games VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insertGameTeam = db.prepare("INSERT INTO game_teams VALUES (?, ?, ?, ?, ?, ?)");
  const insertAction = db.prepare("INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?)");
  const insertGamePlayer = db.prepare("INSERT INTO game_players VALUES (?, ?, ?, ?, ?, ?)");
  const bit = (value: boolean): number => (value ? 1 : 0);

  db.transaction(() => {
    for (const t of meta.teams) insertTeam.run(t.team_id, t.name.trim(), t.other_names || null);
    for (const p of meta.players) {
      insertPlayer.run(p.player_id, p.name.trim(), p.latest_team_id || null, majority.get(p.player_id) ?? null);
    }
    for (const c of meta.champions) insertChampion.run(c.character_id, c.name);

    for (const series of corpus) {
      const row = meta.series.get(series.seriesId)!;
      const bestOf = Number(/^best-of-(\d+)$/.exec(series.format)?.[1] ?? 1);
      const drafted = series.games.filter((g) => g.draft);
      const rule = detectFearlessRule(
        drafted.map((game) => {
          const picks = new Map<string, string[]>();
          for (const a of game.draft!.actions) {
            if (a.type !== "pick") continue;
            picks.set(a.teamId, [...(picks.get(a.teamId) ?? []), a.championId]);
          }
          return picks;
        }),
      );
      for (const t of series.teams) insertTeam.run(t.teamId, t.name, null);
      insertSeries.run(
        series.seriesId,
        row.event,
        row.stage,
        row.scheduled_start,
        series.startedAt,
        series.format,
        bestOf,
        bit(series.valid),
        bit(series.finished),
        bit(
          series.finished &&
            series.games.filter((g) => g.finished).length === series.teams.reduce((sum, t) => sum + t.score, 0),
        ),
        rule,
      );
      for (const t of series.teams) {
        insertSeriesTeam.run(series.seriesId, t.teamId, t.score, bit(t.won));
      }

      for (const game of series.games) {
        insertGame.run(
          game.gameId,
          series.seriesId,
          game.gameNumber,
          game.patch,
          game.startedAt,
          bit(game.finished),
          game.durationSeconds,
          bit(series.valid && game.finished),
          bit(game.draft !== null),
        );
        for (const action of game.draft?.actions ?? []) {
          insertChampion.run(action.championId, action.championName);
          insertAction.run(game.gameId, action.slot, action.phase, action.type, action.teamId, action.championId);
        }
        for (const team of game.teams) {
          insertTeam.run(team.teamId, team.name, null);
          insertGameTeam.run(
            game.gameId,
            team.teamId,
            team.side,
            game.draft ? bit(game.draft.firstPickTeamId === team.teamId) : null,
            bit(team.won),
            team.kills,
          );
          const resolved = resolveRoles(team.players.map((p) => p.signals), majority);
          for (const player of team.players) {
            const id = player.signals.playerId;
            insertPlayer.run(id, player.name, team.teamId, majority.get(id) ?? null);
            insertChampion.run(player.championId, player.championName);
            insertGamePlayer.run(
              game.gameId,
              team.teamId,
              id,
              player.championId,
              resolved?.roles.get(id) ?? null,
              resolved ? resolved.source : null,
            );
          }
        }
      }
    }
  })();

  db.close();
  renameSync(building, path);
}
