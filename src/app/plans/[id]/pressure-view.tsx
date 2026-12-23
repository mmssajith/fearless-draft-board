"use client";

import { Fragment, useMemo } from "react";
import type { DraftPlan } from "../../../draft/plan.ts";
import { COMFORT_GAMES, firstToRunOut, poolPressure, suggestBans, type PlayerPressure } from "../../../scouting/pressure.ts";
import { applyFilter, type Filter, type ScoutedPlayer } from "../../../scouting/stats.ts";
import { Evidence, percent, type RenderChampion } from "./scouting-parts.tsx";

const SUGGESTIONS = 6;
const LIST = new Intl.ListFormat("en-GB");

const withRole = ({ name, role }: ScoutedPlayer): string => (role ? `${name} (${role})` : name);

/** How many comfort picks each opposing player has left in every game of the plan. */
export function PressureView(props: {
  players: ReadonlyArray<ScoutedPlayer>;
  filter: Filter;
  champion: RenderChampion;
  plan: DraftPlan;
  previewPlan: DraftPlan | null;
  gameIndex: number;
}) {
  const { plan, previewPlan, gameIndex, filter } = props;
  const lineup = useMemo(
    () =>
      props.players
        .filter((p) => p.current)
        .map((player) => ({ player, appearances: applyFilter(player.appearances, filter) })),
    [props.players, filter],
  );
  const rows = useMemo(() => poolPressure(plan, lineup), [plan, lineup]);
  const preview = useMemo(() => previewPlan && poolPressure(previewPlan, lineup), [previewPlan, lineup]);
  const first = firstToRunOut(rows);
  const bans = suggestBans(rows, gameIndex).slice(0, SUGGESTIONS);

  return (
    <>
      <Headline first={first} lastGame={plan.bestOf} />
      <table className="mt-3 w-full table-fixed border-separate border-spacing-x-0.5 border-spacing-y-0 text-sm">
        <caption className="pb-1 text-left text-xs text-muted">
          Comfort picks left in each game. Point at a champion to see what drafting it would change.
        </caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="text-left font-medium">
              Player
            </th>
            {rows[0]?.left.map((_, i) => (
              <th key={i} scope="col" className={`w-11 rounded-t py-0.5 font-medium ${i === gameIndex ? "bg-raised text-ink" : ""}`}>
                G{i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <Fragment key={row.player.id}>
              <tr>
                <th scope="row" className="truncate pt-2 text-left font-condensed text-base leading-tight font-semibold">
                  {first?.players.includes(row) && <span className="mr-1 inline-block size-2 rounded-full bg-turn" aria-hidden />}
                  {row.player.name} <span className="font-sans text-xs font-normal text-muted">{row.player.role}</span>
                </th>
                {row.left.map((left, i) =>
                  row.lowSample ? (
                    <td key={i} className="pt-2 text-center text-muted" title="Too few games to judge">
                      –
                    </td>
                  ) : (
                    <LeftCell key={i} left={left} preview={preview?.[r]?.left[i] ?? left} game={i + 1} />
                  ),
                )}
              </tr>
              <tr>
                <td colSpan={1 + row.left.length} className="pb-1 text-xs text-muted">
                  <ComfortPicks row={row} gameIndex={gameIndex} champion={props.champion} />
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">
        A comfort pick is a champion played in at least {COMFORT_GAMES} games in these patches.
        {plan.fearless !== "none" &&
          " In games where the opponent's picks are not planned, each player is assumed to use up one comfort pick."}
      </p>

      <section className="mt-5">
        <h3 className="text-sm font-semibold">Bans that take away the most in Game {gameIndex + 1}</h3>
        <p className="text-xs text-muted">
          Ranked by the share of a player&apos;s available comfort games, added up when two players share a champion.
          {plan.fearless === "full" && " A ban lasts one game; picking the champion removes it for the rest of the series."}
        </p>
        {bans.length === 0 ? (
          <p className="mt-2 text-sm">
            {first ? "No comfort pick is left to ban in this game." : "Not enough games to suggest a ban."}
          </p>
        ) : (
          <ol className="mt-2 space-y-2">
            {bans.map((ban) => (
              <li key={ban.championId}>
                <div className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2">
                  {props.champion(ban.championId)}
                  <span className="h-2 rounded-full bg-raised" aria-hidden>
                    <span className="block h-full rounded-full bg-accent" style={{ width: percent(Math.min(1, ban.pressure), 1) }} />
                  </span>
                  <span className="text-right text-xs font-semibold tabular-nums">{percent(ban.pressure, 1)}</span>
                </div>
                {ban.effects.map((effect) => (
                  <p key={effect.player.id} className="text-xs text-muted tabular-nums">
                    {withRole(effect.player)}: {effect.games} of {effect.ofGames} games, {effect.before} → {effect.after} left
                  </p>
                ))}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

function Headline({ first, lastGame }: { first: ReturnType<typeof firstToRunOut>; lastGame: number }) {
  if (!first) return <p className="text-sm">No player in this lineup has enough games in these patches to judge.</p>;
  const names = LIST.format(first.players.map((row) => withRole(row.player)));
  const one = first.players.length === 1;
  return (
    <p className="rounded-md border border-turn px-3 py-2 text-sm">
      {first.left === 0 ? (
        <>
          <strong className="font-semibold">{names}</strong> {one ? "runs" : "run"} out first: no comfort pick left in Game{" "}
          {first.gameIndex + 1}.
        </>
      ) : (
        <>
          Nobody runs out by Game {lastGame}. Fewest left: <strong className="font-semibold">{names}</strong> with {first.left}
          {one ? "" : " each"}.
        </>
      )}
    </p>
  );
}

function LeftCell({ left, preview, game }: { left: number; preview: number; game: number }) {
  const changed = preview !== left;
  const tone = preview === 0 ? "bg-red-side/30" : preview <= 2 ? "bg-turn/20" : "bg-raised";
  return (
    <td className="px-0 pt-2 text-center tabular-nums" title={`${left} left in Game ${game}`}>
      <span className={`block rounded py-0.5 ${tone} ${changed ? "font-semibold outline outline-turn" : ""}`}>
        {changed ? `${left}→${preview}` : left}
      </span>
    </td>
  );
}

/** The player's comfort picks with the number of games on each; those gone in this game are struck through. */
function ComfortPicks({ row, gameIndex, champion }: { row: PlayerPressure; gameIndex: number; champion: RenderChampion }) {
  const available = new Set(row.available[gameIndex]!.map((entry) => entry.championId));
  return (
    <>
      {row.appearances.length === 0 ? <p>No games in these patches.</p> : <Evidence games={row.appearances} />}
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        {row.comfort.map((entry) => (
          <span key={entry.championId} className={available.has(entry.championId) ? "text-ink" : "line-through opacity-60"}>
            {champion(entry.championId)} <span className="text-muted tabular-nums">{entry.games}</span>
          </span>
        ))}
        {row.comfort.length === 0 && <span>No champion with {COMFORT_GAMES} games</span>}
      </p>
    </>
  );
}
