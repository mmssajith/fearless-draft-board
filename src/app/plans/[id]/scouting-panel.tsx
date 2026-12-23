"use client";

import { useEffect, useMemo, useState } from "react";
import { Segmented } from "../../../components/segmented.tsx";
import type { DraftPlan } from "../../../draft/plan.ts";
import {
  applyFilter,
  championPool,
  championTable,
  firstRotation,
  GAME_GROUPS,
  latestSeason,
  LOW_SAMPLE,
  moreOftenIn,
  opponentsFaced,
  patchesOf,
  sortRows,
  type Count,
  type Filter,
  type GameGroup,
  type ScoutedGame,
  type ScoutedPlayer,
  type TeamScouting,
} from "../../../scouting/stats.ts";
import { PressureView } from "./pressure-view.tsx";
import { Evidence, percent, ShiftTable, ShowAll, TOP, WinRate, type RenderChampion } from "./scouting-parts.tsx";
import { ShiftView } from "./shift-view.tsx";

const TABS = [
  { value: "pressure", label: "Pressure" },
  { value: "shift", label: "Late games" },
  { value: "picks", label: "Picks" },
  { value: "bans", label: "Bans" },
  { value: "players", label: "Players" },
] as const;
type Tab = (typeof TABS)[number]["value"];

interface PanelProps {
  teamId: string;
  teamName: string;
  /** The team the plan is for: the default target when looking at aimed bans. */
  ourTeamId: string;
  champion: RenderChampion;
  plan: DraftPlan;
  /** The plan as it would be with the champion under the pointer in the current slot. */
  previewPlan: DraftPlan | null;
  gameIndex: number;
}

/** What the opponent tends to do, next to the draft it informs. */
export function ScoutingPanel(props: PanelProps) {
  const { data, failed, retry } = useScouting(props.teamId);
  return (
    <section
      aria-label={`Scouting ${props.teamName}`}
      className="relative order-last h-[38rem] rounded-lg border border-line bg-panel lg:col-span-full xl:order-none xl:col-span-1 xl:h-auto"
    >
      <div className="absolute inset-0 flex flex-col gap-3 p-3">
        <h2 className="truncate font-condensed text-xl font-semibold">Scouting {props.teamName}</h2>
        {data ? (
          <Tendencies key={data.teamId} {...props} data={data} />
        ) : failed ? (
          <div role="alert" className="text-sm">
            <p className="text-red-side">The scouting data could not be loaded.</p>
            <button className="button mt-2" onClick={retry}>
              Try again
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted">Loading games…</p>
        )}
      </div>
    </section>
  );
}

function useScouting(teamId: string) {
  const [data, setData] = useState<TeamScouting | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch(`/scouting/${encodeURIComponent(teamId)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [teamId, attempt]);
  // Never show one team's numbers under another team's name while the next one loads.
  return { data: data?.teamId === teamId ? data : null, failed, retry: () => setAttempt((n) => n + 1) };
}

function Tendencies({ data, ourTeamId, champion, plan, previewPlan, gameIndex }: PanelProps & { data: TeamScouting }) {
  const [tab, setTab] = useState<Tab>("pressure");
  const [chosen, setFilter] = useState<Filter>(() => latestSeason(data.games));
  // A player's pool is the same on either side and in either pick order.
  const filter = useMemo<Filter>(() => (tab === "pressure" ? { ...chosen, side: "all", order: "all" } : chosen), [chosen, tab]);
  const games = useMemo(() => applyFilter(data.games, filter), [data, filter]);
  const patches = useMemo(() => patchesOf(data.games), [data]);
  const change = (part: Partial<Filter>) => setFilter((f) => ({ ...f, ...part }));

  return (
    <>
      <Segmented label="Show" hideLabel options={TABS} value={tab} onChange={setTab} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {tab !== "pressure" && (
          <>
            <Segmented
              label="Side"
              options={[
                { value: "all", label: "Any" },
                { value: "blue", label: "Blue" },
                { value: "red", label: "Red" },
              ]}
              value={filter.side}
              onChange={(side) => change({ side })}
            />
            <Segmented
              label="Pick order"
              options={[
                { value: "all", label: "Any" },
                { value: "first", label: "1st" },
                { value: "second", label: "2nd" },
              ]}
              value={filter.order}
              onChange={(order) => change({ order })}
            />
          </>
        )}
        <div className="flex items-center gap-2 text-xs text-muted">
          Patches
          <PatchSelect
            label="From patch"
            value={filter.fromPatch}
            // The two ends stay in order, so the range can never be empty by accident.
            patches={patches.slice(0, patches.indexOf(filter.toPatch) + 1)}
            onChange={(fromPatch) => change({ fromPatch })}
          />
          to
          <PatchSelect
            label="To patch"
            value={filter.toPatch}
            patches={patches.slice(patches.indexOf(filter.fromPatch))}
            onChange={(toPatch) => change({ toPatch })}
          />
        </div>
      </div>
      {/* The pressure view rests on each player's own games, and says so per player. */}
      {tab !== "pressure" && <Evidence games={games} />}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === "pressure" ? (
          <PressureView
            players={data.players}
            filter={filter}
            champion={champion}
            plan={plan}
            previewPlan={previewPlan}
            gameIndex={gameIndex}
          />
        ) : tab === "players" ? (
          <Players players={data.players} teamId={data.teamId} filter={filter} champion={champion} />
        ) : games.length === 0 ? (
          <p className="text-sm text-muted">No games match these filters.</p>
        ) : tab === "shift" ? (
          <ShiftView games={games} players={data.players} filter={filter} champion={champion} />
        ) : tab === "picks" ? (
          <>
            <ChampionTable key="pick" games={games} type="pick" champion={champion} />
            <FirstRotation games={games} champion={champion} />
          </>
        ) : (
          <>
            <ChampionTable key="ban" games={games} type="ban" champion={champion} />
            <TargetedBans games={games} names={data.opponentNames} ourTeamId={ourTeamId} champion={champion} />
          </>
        )}
      </div>
    </>
  );
}

function PatchSelect(props: { label: string; value: string; patches: ReadonlyArray<string>; onChange: (patch: string) => void }) {
  return (
    <select
      aria-label={props.label}
      className="field px-1.5! py-1! text-ink"
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
    >
      {props.patches.map((patch) => (
        <option key={patch}>{patch}</option>
      ))}
    </select>
  );
}

/** Darker means more often. Capped so the number on top stays readable. */
const shade = (part: number, whole: number): string =>
  `color-mix(in srgb, var(--color-accent) ${Math.round(Math.min(1, whole === 0 ? 0 : part / whole) * 60)}%, transparent)`;

/** Picks or bans by champion, with one column per group of games. */
function ChampionTable(props: { games: ReadonlyArray<ScoutedGame>; type: "pick" | "ban"; champion: RenderChampion }) {
  const [sort, setSort] = useState<GameGroup>("all");
  const [open, setOpen] = useState(false);
  const { totals, rows } = useMemo(() => championTable(props.games, props.type), [props.games, props.type]);
  const sorted = sortRows(rows, sort);
  const verb = props.type === "pick" ? "Picked" : "Banned";

  return (
    <>
      <table className="w-full table-fixed border-separate border-spacing-x-0.5 border-spacing-y-0.5 text-sm">
        <caption className="pb-1 text-left text-xs text-muted">
          {verb} in how many games. Select a column to sort by it.
        </caption>
        <thead>
          <tr className="align-top text-xs text-muted">
            <th scope="col" className="text-left font-medium">
              Champion
            </th>
            {GAME_GROUPS.map((group) => (
              <th key={group.key} scope="col" className="w-11 p-0 font-medium" aria-sort={sort === group.key ? "descending" : undefined}>
                <button
                  onClick={() => setSort(group.key)}
                  className={`w-full rounded py-0.5 leading-tight hover:text-ink ${sort === group.key ? "bg-raised text-ink" : ""}`}
                >
                  {group.label}
                  <span className="block text-[10px]">of {totals[group.key]}</span>
                  {totals[group.key] < LOW_SAMPLE && (
                    <span className="block text-[10px] font-semibold text-turn" title={`Fewer than ${LOW_SAMPLE} games`}>
                      low
                    </span>
                  )}
                </button>
              </th>
            ))}
            {props.type === "pick" && (
              <th scope="col" className="w-15 py-0.5 text-right font-medium">
                Won
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, open ? undefined : TOP).map((row) => (
            <tr key={row.championId}>
              <th scope="row" className="truncate p-0 text-left font-normal">
                {props.champion(row.championId)}
              </th>
              {GAME_GROUPS.map(({ key, label }) => (
                <td
                  key={key}
                  className="rounded text-center tabular-nums"
                  style={{ background: shade(row.games[key], totals[key]) }}
                  title={`${verb} in ${row.games[key]} of ${totals[key]} games (${label})`}
                >
                  {row.games[key] || <span className="text-line">0</span>}
                </td>
              ))}
              {props.type === "pick" && (
                <td className="text-right">
                  <WinRate wins={row.wins} games={row.games.all} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ShowAll total={rows.length} open={open} onToggle={() => setOpen(!open)} />
    </>
  );
}

function FirstRotation({ games, champion }: { games: ReadonlyArray<ScoutedGame>; champion: RenderChampion }) {
  const { first, second } = useMemo(() => firstRotation(games), [games]);
  return (
    <div className="mt-6 space-y-5">
      <Priority title="Opening pick when they pick first" games={first.games} picks={first.picks} champion={champion} />
      <Priority title="First two picks when they pick second" games={second.games} picks={second.picks} champion={champion} />
    </div>
  );
}

function Priority(props: { title: string; games: ReadonlyArray<ScoutedGame>; picks: ReadonlyArray<Count>; champion: RenderChampion }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <h3 className="text-sm font-semibold">{props.title}</h3>
      {props.games.length === 0 ? (
        <p className="text-xs text-muted">No games match these filters.</p>
      ) : (
        <Evidence games={props.games} />
      )}
      <ul className="mt-1.5 space-y-0.5">
        {props.picks.slice(0, open ? undefined : TOP).map((pick) => (
          <li key={pick.championId} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2 text-sm">
            {props.champion(pick.championId)}
            <span className="h-2 rounded-full bg-raised" aria-hidden>
              <span className="block h-full rounded-full bg-accent" style={{ width: percent(pick.games, props.games.length) }} />
            </span>
            <span className="text-right text-xs text-muted tabular-nums">
              <span className="font-semibold text-ink">{pick.games}</span> of {props.games.length}
            </span>
          </li>
        ))}
      </ul>
      <ShowAll total={props.picks.length} open={open} onToggle={() => setOpen(!open)} />
    </section>
  );
}

function TargetedBans(props: {
  games: ReadonlyArray<ScoutedGame>;
  names: TeamScouting["opponentNames"];
  ourTeamId: string;
  champion: RenderChampion;
}) {
  const faced = useMemo(() => opponentsFaced(props.games), [props.games]);
  const [chosen, setChosen] = useState(props.ourTeamId);
  const target = faced.some((t) => t.teamId === chosen) ? chosen : faced[0]!.teamId;
  const result = useMemo(() => moreOftenIn(props.games, "ban", (g) => g.opponentId === target), [props.games, target]);
  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold">
        <label className="flex items-center gap-2">
          Bans aimed at
          <select className="field min-w-0 flex-1 py-1! font-normal" value={target} onChange={(event) => setChosen(event.target.value)}>
            {faced.map(({ teamId, games }) => (
              <option key={teamId} value={teamId}>
                {props.names[teamId]} ({games} {games === 1 ? "game" : "games"})
              </option>
            ))}
          </select>
        </label>
      </h3>
      <p className="mt-1 text-xs text-muted">Banned at least twice against them, and more often than against other teams.</p>
      <Evidence games={result.inside} />
      {result.shifts.length === 0 ? (
        <p className="mt-2 text-sm">No ban stands out against this team.</p>
      ) : (
        <ShiftTable result={result} insideLabel="Against them" outsideLabel="Other teams" champion={props.champion} />
      )}
    </section>
  );
}

function Players(props: {
  players: ReadonlyArray<ScoutedPlayer>;
  teamId: string;
  filter: Filter;
  champion: RenderChampion;
}) {
  const current = props.players.filter((p) => p.current);
  const others = props.players.filter((p) => !p.current);
  const pool = (player: ScoutedPlayer) => <Pool key={player.id} player={player} {...props} />;
  return (
    <>
      <p className="mb-3 text-xs text-muted">
        Lineup of their latest game. Numbers are games won out of games played, for any team.
      </p>
      <div className="space-y-4">{current.map(pool)}</div>
      {others.length > 0 && (
        <details className="mt-5">
          <summary className="text-sm font-semibold">Earlier players and substitutes ({others.length})</summary>
          <div className="mt-3 space-y-4">{others.map(pool)}</div>
        </details>
      )}
    </>
  );
}

function Pool({ player, teamId, filter, champion }: { player: ScoutedPlayer; teamId: string; filter: Filter; champion: RenderChampion }) {
  const [open, setOpen] = useState(false);
  const games = useMemo(() => applyFilter(player.appearances, filter), [player, filter]);
  const pool = useMemo(() => championPool(games), [games]);
  const elsewhere = games.filter((g) => g.teamId !== teamId).length;
  return (
    <section>
      <h3 className="flex items-baseline gap-2">
        <span className="font-condensed text-lg leading-tight font-semibold">{player.name}</span>
        <span className="text-xs text-muted">
          {player.role ?? "unknown role"}
          {pool.length > 0 && ` · ${pool.length} ${pool.length === 1 ? "champion" : "champions"}`}
        </span>
      </h3>
      {games.length === 0 ? (
        <p className="text-xs text-muted">No games match these filters.</p>
      ) : (
        <Evidence games={games} note={elsewhere > 0 ? `${elsewhere} for other teams` : undefined} />
      )}
      <ul className="mt-1 grid grid-cols-2 gap-x-3">
        {pool.slice(0, open ? undefined : TOP).map((entry) => (
          <li key={entry.championId} className="flex min-w-0 items-center justify-between gap-1 text-sm">
            <span className="min-w-0 truncate">{champion(entry.championId)}</span>
            <WinRate wins={entry.wins} games={entry.games} />
          </li>
        ))}
      </ul>
      <ShowAll total={pool.length} open={open} onToggle={() => setOpen(!open)} />
    </section>
  );
}
