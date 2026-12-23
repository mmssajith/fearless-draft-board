"use client";

import Link from "next/link";
import { useEffect, useMemo, useReducer, useState } from "react";
import { FORMATS, Segmented } from "../../../components/segmented.tsx";
import { OpponentOptions } from "../../../components/opponent-options.tsx";
import type { FearlessRule } from "../../../draft/fearless.ts";
import { boardReducer, initialBoard } from "../../../draft/history.ts";
import type { ActionType } from "../../../draft/order.ts";
import {
  activeGames,
  blockedChampions,
  gameConflicts,
  MAX_NAME_LENGTH,
  otherSeat,
  setSlot,
  slotsOf,
  updateGame,
  type Block,
  type DraftPlan,
  type PlanSlot,
  type Seat,
} from "../../../draft/plan.ts";
import type { Champion, Team } from "../../../server/corpus.ts";
import { duplicatePlan } from "../../actions.ts";
import { ChampionGrid } from "./champion-grid.tsx";
import { ScoutingPanel } from "./scouting-panel.tsx";
import { SeriesStrip } from "./series-strip.tsx";
import { TeamColumn } from "./team-column.tsx";
import { useAutosave, type SaveStatus } from "./use-autosave.ts";

const RULES = [
  { value: "full", label: "Full" },
  { value: "team", label: "Per team" },
  { value: "none", label: "Off" },
] as const satisfies ReadonlyArray<{ value: FearlessRule; label: string }>;

export type TeamNames = Readonly<Record<Seat, string>>;

/** One phrase for why a champion is unavailable, for example "Picked in Game 2 by LYON". */
export function describeBlock(block: Block, names: TeamNames): string {
  if (block.reason === "fearless") return `Picked in Game ${block.gameIndex + 1} by ${names[block.seat]}`;
  return `${block.reason === "ban" ? "Banned" : "Picked"} by ${names[block.seat]}`;
}

interface BoardProps {
  id: string;
  plan: DraftPlan;
  revision: number;
  ourTeamId: string;
  ourName: string;
  opponents: ReadonlyArray<Team>;
  champions: ReadonlyArray<Champion>;
}

export function Board({ id, plan: initialPlan, revision, ourTeamId, ourName, opponents, champions }: BoardProps) {
  const [state, dispatch] = useReducer(boardReducer, initialPlan, initialBoard);
  const { plan, gameIndex, slot } = state.present;
  const { status, flush } = useAutosave(id, plan, revision);
  const edit = (change: (plan: DraftPlan) => DraftPlan) => dispatch({ type: "edit", change });

  const names: TeamNames = {
    us: ourName,
    them: opponents.find((t) => t.id === plan.opponentId)?.name ?? "Unknown team",
  };
  const championNames = useMemo(() => new Map(champions.map((c) => [c.id, c.name])), [champions]);
  const championName = (championId: string) => championNames.get(championId) ?? "Unknown champion";

  const game = plan.games[gameIndex]!;
  const slots = slotsOf(game);
  const current = slot === null ? null : slots[slot - 1]!;
  const blocked = useMemo(
    () => (slot === null ? new Map<string, Block>() : blockedChampions(plan, gameIndex, slot)),
    [plan, gameIndex, slot],
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewPlan = useMemo(
    () => (previewId === null || slot === null || blocked.has(previewId) ? null : setSlot(plan, gameIndex, slot, previewId)),
    [plan, gameIndex, slot, blocked, previewId],
  );
  const choose = (championId: string) => {
    setPreviewId(null);
    dispatch({ type: "choose", championId });
  };
  const draft = (seat: Seat, type: ActionType, championId: string) => {
    const free = slots.find((s) => s.seat === seat && s.type === type && s.championId === null);
    if (!free) return;
    dispatch({ type: "selectSlot", slot: free.slot });
    choose(championId);
  };
  const conflicts = useMemo(() => activeGames(plan).map((_, i) => gameConflicts(plan, i)), [plan]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      // Text being typed has its own undo.
      if (event.target instanceof HTMLInputElement && event.target.type !== "radio" && event.target.value !== "") return;
      const key = event.key.toLowerCase();
      const type = key === "y" || (key === "z" && event.shiftKey) ? "redo" : key === "z" ? "undo" : null;
      if (type === null) return;
      event.preventDefault();
      dispatch({ type });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Runs something that reads the saved plan, once the latest change is stored. */
  const afterSave = (run: () => void) => async () => {
    if (await flush()) run();
  };

  const seatOptions = [
    { value: "us", label: names.us },
    { value: "them", label: names.them },
  ] as const;
  const column = (seat: Seat) => (
    <TeamColumn
      name={names[seat]}
      side={game.blueSide === seat ? "blue" : "red"}
      firstPick={game.firstPick === seat}
      slots={slots.filter((s) => s.seat === seat)}
      currentSlot={slot}
      conflicts={conflicts[gameIndex]!}
      championName={championName}
      describe={(block) => describeBlock(block, names)}
      onSelect={(s) => dispatch({ type: "selectSlot", slot: s })}
      onClear={(s) => dispatch({ type: "clear", slot: s })}
    />
  );

  /** A champion named by the scouting panel: choosing it fills the current slot, as in the grid. */
  const scoutedChampion = (championId: string) => {
    const block = blocked.get(championId);
    const reason = block && describeBlock(block, names);
    const name = championName(championId);
    return (
      <button
        disabled={current === null || block !== undefined}
        title={reason ?? (current ? `Choose for ${names[current.seat]} ${current.type} ${current.index + 1}` : undefined)}
        aria-label={reason ? `${name}. ${reason}` : name}
        onClick={() => choose(championId)}
        onMouseEnter={() => setPreviewId(championId)}
        onMouseLeave={() => setPreviewId(null)}
        onFocus={() => setPreviewId(championId)}
        onBlur={() => setPreviewId(null)}
        className={`max-w-full truncate rounded text-left font-condensed text-[15px] font-semibold ${
          block ? "text-muted line-through" : "hover:not-disabled:text-accent"
        }`}
      >
        {name}
      </button>
    );
  };

  return (
    <main className="flex flex-1 flex-col gap-3 px-4 pt-3">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href="/" className="button" aria-label="Back to all plans">
          ← Plans
        </Link>
        <h1 className="sr-only">{plan.name}</h1>
        <input
          key={plan.name}
          defaultValue={plan.name}
          aria-label="Plan name"
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          className="min-w-40 flex-1 truncate rounded-md border border-transparent bg-transparent px-2 py-1 font-condensed text-2xl font-semibold hover:border-line focus:border-line focus:bg-raised"
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onBlur={(event) => {
            const name = event.currentTarget.value.trim();
            if (name === "") event.currentTarget.value = plan.name;
            else if (name !== plan.name) edit((p) => ({ ...p, name }));
          }}
        />
        <SaveNote status={status} onRetry={flush} />
        <div className="flex gap-2">
          <button className="button" disabled={state.past.length === 0} title="Ctrl+Z" onClick={() => dispatch({ type: "undo" })}>
            Undo
          </button>
          <button className="button" disabled={state.future.length === 0} title="Ctrl+Y" onClick={() => dispatch({ type: "redo" })}>
            Redo
          </button>
          <button className="button" onClick={afterSave(() => void duplicatePlan(id))}>
            Duplicate
          </button>
          <button className="button" onClick={afterSave(() => window.location.assign(`/plans/${id}/export`))}>
            Export JSON
          </button>
          <button className="button" onClick={afterSave(() => window.open(`/plans/${id}/print`, "_blank"))}>
            Print
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-xs text-muted">
          Opponent
          <select
            className="field text-ink"
            value={plan.opponentId}
            onChange={(event) => {
              const opponentId = event.target.value;
              edit((p) => ({ ...p, opponentId }));
            }}
          >
            <OpponentOptions opponents={opponents} />
          </select>
        </label>
        <Segmented
          label="Series"
          options={FORMATS}
          value={plan.bestOf}
          onChange={(bestOf) => edit((p) => ({ ...p, bestOf }))}
        />
        <Segmented
          label="Fearless"
          options={RULES}
          value={plan.fearless}
          onChange={(fearless) => edit((p) => ({ ...p, fearless }))}
        />
      </div>

      <SeriesStrip
        plan={plan}
        gameIndex={gameIndex}
        names={names}
        conflicts={conflicts}
        championName={championName}
        onSelect={(i) => dispatch({ type: "selectGame", gameIndex: i })}
      />

      <div className="grid flex-1 gap-3 lg:min-h-[30rem] lg:grid-cols-[13rem_minmax(0,1fr)_13rem] xl:grid-cols-[11.5rem_minmax(0,1fr)_11.5rem_22rem] 2xl:grid-cols-[13rem_minmax(0,1fr)_13rem_26rem]">
        {column(game.blueSide)}
        <section
          aria-label={`Game ${gameIndex + 1} champions`}
          className="order-last flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-panel p-3 lg:order-none"
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Segmented
              label="Blue side"
              options={seatOptions}
              value={game.blueSide}
              onChange={(blueSide) => edit((p) => updateGame(p, gameIndex, { blueSide }))}
            />
            <Segmented
              label="First pick"
              options={seatOptions}
              value={game.firstPick}
              onChange={(firstPick) => edit((p) => updateGame(p, gameIndex, { firstPick }))}
            />
          </div>
          <DraftProgress slots={slots} currentSlot={slot} blueSide={game.blueSide} />
          <div className="flex min-h-8 items-center gap-3" aria-live="polite">
            {current ? (
              <p className="font-condensed text-xl font-semibold">
                <span className={current.seat === game.blueSide ? "text-blue-side" : "text-red-side"}>
                  {names[current.seat]}
                </span>{" "}
                {current.type} {current.index + 1} of 5
                <span className="ml-3 font-sans text-sm font-normal text-muted">Step {current.slot} of 20</span>
              </p>
            ) : (
              <>
                <p className="font-condensed text-xl font-semibold">Game {gameIndex + 1} is drafted</p>
                {gameIndex + 1 < plan.bestOf ? (
                  <button className="button" onClick={() => dispatch({ type: "selectGame", gameIndex: gameIndex + 1 })}>
                    Go to Game {gameIndex + 2}
                  </button>
                ) : (
                  <p className="text-sm text-muted">Select any ban or pick to change it.</p>
                )}
              </>
            )}
          </div>
          <ChampionGrid
            champions={champions}
            blocked={blocked}
            enabled={current !== null}
            selectedId={current?.championId ?? null}
            describe={(block) => describeBlock(block, names)}
            describeShort={(block) =>
              block.reason === "fearless" ? `Game ${block.gameIndex + 1} · ${names[block.seat]}` : describeBlock(block, names)
            }
            onChoose={choose}
            onPreview={setPreviewId}
          />
        </section>
        {column(otherSeat(game.blueSide))}
        <ScoutingPanel
          teamId={plan.opponentId}
          teamName={names.them}
          ourTeamId={ourTeamId}
          ourName={names.us}
          championName={championName}
          champion={scoutedChampion}
          onDraft={draft}
          plan={plan}
          previewPlan={previewPlan}
          gameIndex={gameIndex}
        />
      </div>
    </main>
  );
}

function SaveNote({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-muted">
      {status === "saved" && "Saved"}
      {status === "saving" && "Saving…"}
      {status === "failed" && (
        <>
          <span className="text-red-side">Not saved: the app is not responding.</span>
          <button className="button" onClick={onRetry}>
            Try again
          </button>
        </>
      )}
      {status === "conflict" && (
        <>
          <span className="text-red-side">Not saved: this plan was changed or deleted in another tab.</span>
          <button className="button" onClick={() => window.location.reload()}>
            Load that version
          </button>
        </>
      )}
    </div>
  );
}

/** The 20 steps of the draft at a glance: whose turn, ban or pick, and what is filled. */
function DraftProgress(props: { slots: ReadonlyArray<PlanSlot>; currentSlot: number | null; blueSide: Seat }) {
  return (
    <div className="flex items-end gap-1" aria-hidden>
      {props.slots.map((s) => {
        const color = s.seat === props.blueSide ? "bg-blue-side" : "bg-red-side";
        const phaseStart = s.slot > 1 && props.slots[s.slot - 2]!.phase !== s.phase;
        return (
          <span
            key={s.slot}
            className={[
              "flex-1 rounded-sm",
              s.type === "pick" ? "h-2.5" : "h-1.5",
              color,
              s.championId === null && "opacity-25",
              s.slot === props.currentSlot && "opacity-100! outline-2 outline-offset-1 outline-turn",
              phaseStart && "ml-2",
            ]
              .filter(Boolean)
              .join(" ")}
          />
        );
      })}
    </div>
  );
}
