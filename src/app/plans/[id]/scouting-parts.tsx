"use client";

// Pieces shared by the views of the scouting panel.

import { useState, type ReactNode } from "react";
import {
  LOW_SAMPLE,
  sampleOf,
  type Appearance,
  type moreOftenIn,
  type ScoutedGame,
} from "../../../scouting/stats.ts";

/** Renders a champion so that it can be put in the current draft slot. */
export type RenderChampion = (championId: string) => ReactNode;

/** Rows shown before "Show all". */
export const TOP = 12;

const DATES = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** What a set of numbers rests on: games, dates, patches, and a flag when that is little. */
export function Evidence({ games, note }: { games: ReadonlyArray<ScoutedGame | Appearance>; note?: string }) {
  const sample = sampleOf(games);
  if (!sample) return null;
  const patches = sample.firstPatch === sample.lastPatch ? `patch ${sample.firstPatch}` : `patches ${sample.firstPatch} to ${sample.lastPatch}`;
  return (
    <p className="text-xs text-muted">
      <span className="font-semibold text-ink">
        {sample.games} {sample.games === 1 ? "game" : "games"}
      </span>
      {note && ` (${note})`} · {DATES.formatRange(new Date(sample.firstDate), new Date(sample.lastDate))} · {patches}
      {sample.games < LOW_SAMPLE && <LowSample />}
    </p>
  );
}

export const LowSample = () => (
  <span className="ml-1.5 rounded bg-turn px-1 text-[10px] font-semibold text-ground" title={`Fewer than ${LOW_SAMPLE} games`}>
    Low sample
  </span>
);

export const percent = (part: number, whole: number): string => `${Math.round((100 * part) / whole)}%`;

export function ShowAll({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  if (total <= TOP) return null;
  return (
    <button className="button mt-2 w-full" onClick={onToggle}>
      {open ? `Show top ${TOP}` : `Show all ${total}`}
    </button>
  );
}

/** Wins out of games, with the percentage only where it rests on enough games. */
export function WinRate({ wins, games }: { wins: number; games: number }) {
  return (
    <span className="text-xs text-muted tabular-nums" title={`Won ${wins} of ${games}`}>
      {wins}/{games}
      {games >= LOW_SAMPLE && <span className="ml-1 font-semibold text-ink">{percent(wins, games)}</span>}
    </span>
  );
}

/** Champions that appear more often in one set of games than in the rest. */
export function ShiftTable(props: {
  result: ReturnType<typeof moreOftenIn>;
  insideLabel: string;
  outsideLabel: string;
  champion: RenderChampion;
}) {
  const { inside, outside, shifts } = props.result;
  const [open, setOpen] = useState(false);
  return (
    <>
      <table className="mt-1.5 w-full text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="text-left font-medium">
              Champion
            </th>
            <th scope="col" className="text-right font-medium">
              {props.insideLabel}
            </th>
            <th scope="col" className="text-right font-medium">
              {props.outsideLabel}
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {(open ? shifts : shifts.slice(0, TOP)).map((shift) => (
            <tr key={shift.championId}>
              <th scope="row" className="text-left font-normal">
                {props.champion(shift.championId)}
              </th>
              <td className="text-right font-semibold">
                {shift.inside} of {inside.length}
              </td>
              <td className="text-right text-muted">
                {outside.length === 0 ? "–" : `${shift.outside} of ${outside.length}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ShowAll total={shifts.length} open={open} onToggle={() => setOpen(!open)} />
    </>
  );
}
