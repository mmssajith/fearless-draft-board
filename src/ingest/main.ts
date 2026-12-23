// Builds .data/draft.sqlite from the League of Legends feeds of the hackathon data repository.
// Usage: npm run ingest

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { DB_PATH } from "../config.ts";
import { writeDatabase } from "./db.ts";
import { chooseSession, extractSeries, type SeriesData } from "./extract.ts";
import { readFeed } from "./feed.ts";
import { majorityRoles } from "./roles.ts";

/** Local clone of the hackathon data repository. It must stay outside this project. */
const DATA_DIR = resolve(process.env.STL_DATA_DIR ?? "../stl-hackathon-2026-grid-starter");

interface SeriesRow {
  series_id: string;
  event: string;
  stage: string;
  scheduled_start: string;
  file: string;
}

/** Reads a CSV file of the data repository; T names the columns the caller uses. */
function readCsv<T>(relativePath: string): T[] {
  return parse(readFileSync(join(DATA_DIR, relativePath)), { columns: true, skip_empty_lines: true });
}

/** The meta tables cover both titles; IDs are only unique within one. */
const lolRows = <T>(relativePath: string): T[] =>
  readCsv<T & { title: string }>(relativePath).filter((row) => row.title === "lol");

/** Compares the feed-derived games with meta/games.csv and returns the differences found. */
function checkAgainstMeta(corpus: ReadonlyArray<SeriesData>): string[] {
  const games = new Map(corpus.flatMap((s) => s.games.map((g) => [g.gameId, g] as const)));
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const row of lolRows<Record<string, string>>("meta/games.csv")) {
    const game = games.get(row.game_id!);
    if (!game) {
      // Sessions that were not chosen for their series are listed in the meta table too.
      if (row.session_valid === "True") problems.push(`game ${row.game_id}: missing from the feed`);
      continue;
    }
    seen.add(game.gameId);
    const winner = game.teams.find((t) => t.won)?.teamId ?? "";
    if (winner !== row.winner_team_id) problems.push(`game ${row.game_id}: winner differs`);
    if ((game.patch ?? "") !== row.patch) problems.push(`game ${row.game_id}: patch differs`);
    for (const n of ["1", "2"]) {
      const team = game.teams.find((t) => t.teamId === row[`team${n}_id`]);
      if (team?.side !== row[`team${n}_side`]) problems.push(`game ${row.game_id}: side differs`);
    }
  }
  for (const id of games.keys()) if (!seen.has(id)) problems.push(`game ${id}: missing from meta`);
  return problems;
}

async function main(): Promise<void> {
  if (!existsSync(join(DATA_DIR, "lol/series.csv"))) {
    throw new Error(`No data repository at ${DATA_DIR}. Clone it there or set STL_DATA_DIR.`);
  }
  const started = Date.now();
  const seriesRows = readCsv<SeriesRow>("lol/series.csv");
  const corpus: SeriesData[] = [];

  for (const [i, row] of seriesRows.entries()) {
    const session = chooseSession(await readFeed(join(DATA_DIR, row.file)));
    if (!session?.finalState) throw new Error(`Series ${row.series_id}: no full state in the feed`);
    if (session.finalState.id !== row.series_id) {
      throw new Error(`Series ${row.series_id}: the feed belongs to series ${session.finalState.id}`);
    }
    corpus.push(extractSeries(session.finalState, session));
    if ((i + 1) % 100 === 0) console.log(`  read ${i + 1} of ${seriesRows.length} series`);
  }

  const majority = majorityRoles(
    corpus.flatMap((s) => s.games.flatMap((g) => g.teams.flatMap((t) => t.inferredRoles ?? []))),
  );
  writeDatabase(
    DB_PATH,
    corpus,
    {
      series: new Map(seriesRows.map((r) => [r.series_id, r])),
      teams: lolRows("meta/teams.csv"),
      players: lolRows("meta/players.csv"),
      champions: lolRows("meta/characters.csv"),
    },
    majority,
  );

  const games = corpus.flatMap((s) => s.games);
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`${corpus.length} series, ${games.length} games, ${games.filter((g) => g.draft).length} with a draft`);
  console.log(`Wrote ${DB_PATH} in ${seconds} s`);

  const problems = checkAgainstMeta(corpus);
  if (problems.length > 0) {
    console.error(`${problems.length} differences from meta/games.csv:`);
    for (const problem of problems.slice(0, 20)) console.error(`  ${problem}`);
    process.exitCode = 1;
  } else {
    console.log("Feed-derived games match meta/games.csv");
  }
}

await main();
