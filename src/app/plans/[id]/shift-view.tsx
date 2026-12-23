"use client";

import { useMemo } from "react";
import {
  applyFilter,
  championPool,
  isLateGame,
  moreOftenIn,
  type Filter,
  type ScoutedGame,
  type ScoutedPlayer,
} from "../../../scouting/stats.ts";
import { Evidence, ShiftTable, type RenderChampion } from "./scouting-parts.tsx";

const FALLBACKS = 5;

/** What changes in Games 3 to 5, once the first games have used champions up. */
export function ShiftView(props: {
  games: ReadonlyArray<ScoutedGame>;
  players: ReadonlyArray<ScoutedPlayer>;
  filter: Filter;
  champion: RenderChampion;
}) {
  const picks = useMemo(() => moreOftenIn(props.games, "pick", isLateGame), [props.games]);
  const bans = useMemo(() => moreOftenIn(props.games, "ban", isLateGame), [props.games]);
  if (picks.inside.length === 0) {
    return <p className="text-sm text-muted">No Game 3, 4 or 5 matches these filters.</p>;
  }
  const shift = (title: string, result: typeof picks, none: string) => (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      {result.shifts.length === 0 ? (
        <p className="mt-1 text-sm">{none}</p>
      ) : (
        <ShiftTable result={result} insideLabel="Games 3–5" outsideLabel="Games 1–2" champion={props.champion} />
      )}
    </section>
  );
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-muted">Games 3 to 5 against Games 1 and 2, for champions used at least twice late.</p>
        <Evidence games={picks.inside} note="Games 3 to 5" />
      </div>
      {shift("Picked more in late games", picks, "No pick stands out in late games.")}
      <section>
        <h3 className="text-sm font-semibold">What each player falls back to</h3>
        <p className="text-xs text-muted">Most played in Games 3 to 5, for any team, with games won and played.</p>
        <ul className="mt-2 space-y-3">
          {props.players
            .filter((p) => p.current)
            .map((player) => (
              <Fallback key={player.id} player={player} filter={props.filter} champion={props.champion} />
            ))}
        </ul>
      </section>
      {shift("Banned more in late games", bans, "No ban stands out in late games.")}
    </div>
  );
}

function Fallback({ player, filter, champion }: { player: ScoutedPlayer; filter: Filter; champion: RenderChampion }) {
  const late = useMemo(() => applyFilter(player.appearances, filter).filter(isLateGame), [player, filter]);
  return (
    <li>
      <p className="font-condensed text-base leading-tight font-semibold">
        {player.name} <span className="font-sans text-xs font-normal text-muted">{player.role}</span>
      </p>
      {late.length === 0 ? <p className="text-xs text-muted">No late games.</p> : <Evidence games={late} />}
      <p className="flex flex-wrap gap-x-3 text-sm">
        {championPool(late)
          .slice(0, FALLBACKS)
          .map((entry) => (
            <span key={entry.championId}>
              {champion(entry.championId)}{" "}
              <span className="text-xs text-muted tabular-nums">
                {entry.wins}/{entry.games}
              </span>
            </span>
          ))}
      </p>
    </li>
  );
}
