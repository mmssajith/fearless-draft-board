// Streaming reader for one GRID series feed (`events_{seriesId}_grid.jsonl.zst`).
// Lines are scanned as raw bytes and parsed only when they can contain a full state or a
// level-up, which keeps a full-corpus ingest fast. Nothing is decompressed to disk.

import { createReadStream } from "node:fs";
import type { Transform } from "node:stream";
import * as zlib from "node:zlib";
import { DecompressStream } from "zstd-napi";

export interface FeedDraftAction {
  sequenceNumber: number;
  type: "pick" | "ban";
  drafter: { id: string };
  draftable: { id: string; name: string };
}

export interface FeedPlayer {
  id: string;
  name: string;
  participationStatus: string;
  character?: { id: string; name: string } | null;
  unitKills?: Array<{ unitName: string; count: number }>;
  inventory?: { items?: Array<{ name: string }> };
}

export interface FeedGameTeam {
  id: string;
  name: string;
  side: string;
  won: boolean;
  score: number;
  players: FeedPlayer[];
}

export interface FeedGame {
  id: string;
  sequenceNumber: number;
  started: boolean;
  finished: boolean;
  startedAt?: string | null;
  titleVersion?: { name: string } | null;
  clock?: { currentSeconds: number } | null;
  teams: FeedGameTeam[];
  draftActions: FeedDraftAction[];
}

export interface FeedSeriesState {
  id: string;
  format: string;
  valid: boolean;
  finished: boolean;
  startedAt?: string | null;
  teams: Array<{ id: string; name: string; score: number; won: boolean }>;
  games: FeedGame[];
}

export interface Position {
  x: number;
  y: number;
}

/** One feed session: from a `grid-started-feed` event to the end of the file or the next start. */
export interface FeedSession {
  /** The last full state that carries a `seriesState`, or null if the session has none. */
  finalState: FeedSeriesState | null;
  /** Game ID to player ID to the positions of that player's first level-ups. */
  earlyPositions: Map<string, Map<string, Position[]>>;
}

interface FeedEvent {
  type: string;
  includesFullState?: boolean;
  actor?: { id?: string; state?: { game?: { position?: Position } } };
  seriesState?: FeedSeriesState;
}

const FULL_STATE = Buffer.from('"includesFullState":true');
const LEVEL_UP_TYPE = "player-completed-increaseLevel";
const LEVEL_UP = Buffer.from(LEVEL_UP_TYPE);
const EARLY_LEVEL_UPS = 5;
const NEWLINE = 0x0a;

function zstdDecompress(): Transform {
  // Built into Node from 22.15; older runtimes use the zstd-napi package.
  const builtIn = (zlib as { createZstdDecompress?: () => Transform }).createZstdDecompress;
  return builtIn ? builtIn() : new DecompressStream();
}

export async function readFeed(path: string): Promise<FeedSession[]> {
  const sessions: FeedSession[] = [];
  let current: FeedSession | undefined;

  const onLine = (line: Buffer): void => {
    if (!line.includes(FULL_STATE) && !line.includes(LEVEL_UP)) return;
    const envelope = JSON.parse(line.toString("utf8")) as { events: FeedEvent[] };
    for (const event of envelope.events) {
      // Detected from the parsed type: the text "grid-started-feed" also occurs inside the
      // supported event list of the closing event.
      if (event.type === "grid-started-feed" || current === undefined) {
        current = { finalState: null, earlyPositions: new Map() };
        sessions.push(current);
      }
      if (event.includesFullState === true && event.seriesState) {
        current.finalState = event.seriesState;
      } else if (event.type === LEVEL_UP_TYPE) {
        const gameId = event.seriesState?.games[0]?.id;
        const playerId = event.actor?.id;
        const position = event.actor?.state?.game?.position;
        if (gameId === undefined || playerId === undefined || !position) continue;
        let byPlayer = current.earlyPositions.get(gameId);
        if (!byPlayer) current.earlyPositions.set(gameId, (byPlayer = new Map()));
        let positions = byPlayer.get(playerId);
        if (!positions) byPlayer.set(playerId, (positions = []));
        if (positions.length < EARLY_LEVEL_UPS) positions.push({ x: position.x, y: position.y });
      }
    }
  };

  // A full state is far larger than a stream chunk, so the pieces of a line are collected and
  // joined once, when its newline arrives.
  let pending: Buffer[] = [];
  const source = createReadStream(path);
  const stream = source.pipe(zstdDecompress());
  source.on("error", (error) => stream.destroy(error));
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(NEWLINE); end !== -1; end = chunk.indexOf(NEWLINE, start)) {
      const tail = chunk.subarray(start, end);
      onLine(pending.length === 0 ? tail : Buffer.concat([...pending, tail]));
      pending = [];
      start = end + 1;
    }
    if (start < chunk.length) pending.push(chunk.subarray(start));
  }
  if (pending.length > 0) onLine(Buffer.concat(pending));
  return sessions;
}
