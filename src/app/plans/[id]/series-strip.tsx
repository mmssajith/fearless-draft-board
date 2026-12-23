"use client";

import { activeGames, otherSeat, slotsOf, type Block, type DraftPlan, type Seat } from "../../../draft/plan.ts";
import type { TeamNames } from "./board.tsx";

/** Every game of the series side by side, with both teams' picks. */
export function SeriesStrip(props: {
  plan: DraftPlan;
  gameIndex: number;
  names: TeamNames;
  conflicts: ReadonlyArray<ReadonlyMap<number, Block>>;
  championName: (id: string) => string;
  onSelect: (gameIndex: number) => void;
}) {
  return (
    <nav aria-label="Games of the series" className="grid auto-cols-fr gap-2 overflow-x-auto sm:grid-flow-col">
      {activeGames(props.plan).map((game, i) => {
        const conflicts = props.conflicts[i]!;
        const picks = (seat: Seat) => (
          <span className={`block min-w-0 border-l-2 pl-2 ${seat === game.blueSide ? "border-blue-side" : "border-red-side"}`}>
            <span className="block truncate text-[11px] text-muted">{props.names[seat]}</span>
            {slotsOf(game)
              .filter((s) => s.type === "pick" && s.seat === seat)
              .map((s) => (
                <span
                  key={s.slot}
                  className={`block truncate font-condensed text-[13px] leading-[1.15rem] font-medium ${
                    s.championId === null ? "text-line" : conflicts.has(s.slot) ? "text-red-side line-through" : ""
                  }`}
                >
                  {s.championId === null ? "–" : props.championName(s.championId)}
                </span>
              ))}
          </span>
        );
        return (
          <button
            key={i}
            aria-current={i === props.gameIndex ? "true" : undefined}
            onClick={() => props.onSelect(i)}
            className={`min-w-36 rounded-lg border bg-panel px-3 py-2 text-left ${
              i === props.gameIndex ? "border-turn" : "border-line hover:border-muted"
            }`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-condensed text-base font-semibold">Game {i + 1}</span>
              {conflicts.size > 0 && (
                <span className="text-[11px] font-semibold text-red-side">
                  {conflicts.size} unavailable
                </span>
              )}
            </span>
            <span className="mt-1 grid grid-cols-2 gap-2">
              {picks(game.blueSide)}
              {picks(otherSeat(game.blueSide))}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
