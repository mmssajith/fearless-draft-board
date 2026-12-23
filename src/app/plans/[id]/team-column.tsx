"use client";

import type { Block, PlanSlot } from "../../../draft/plan.ts";

/** One team's bans and picks in the game being drafted. */
export function TeamColumn(props: {
  name: string;
  side: "blue" | "red";
  firstPick: boolean;
  slots: ReadonlyArray<PlanSlot>;
  currentSlot: number | null;
  conflicts: ReadonlyMap<number, Block>;
  championName: (id: string) => string;
  describe: (block: Block) => string;
  onSelect: (slot: number) => void;
  onClear: (slot: number) => void;
}) {
  const color = props.side === "blue" ? "text-blue-side" : "text-red-side";
  const edge = props.side === "blue" ? "border-t-blue-side" : "border-t-red-side";

  const tile = (slot: PlanSlot) => {
    const { type, index, championId } = slot;
    const champion = championId === null ? null : props.championName(championId);
    const conflict = props.conflicts.get(slot.slot);
    const current = slot.slot === props.currentSlot;
    const label = `${props.name} ${type} ${index + 1}`;
    return (
      <li key={slot.slot} className="group relative">
        <button
          onClick={() => props.onSelect(slot.slot)}
          aria-current={current ? "step" : undefined}
          aria-label={`${label}: ${champion ?? "empty"}${conflict ? `. Unavailable: ${props.describe(conflict)}` : ""}`}
          className={[
            "flex w-full items-center gap-2 rounded-md border px-2 text-left",
            type === "pick" ? "min-h-11 bg-raised" : "min-h-7",
            current ? "border-turn" : conflict ? "border-red-side" : "border-line hover:border-muted",
          ].join(" ")}
        >
          <span className="w-4 shrink-0 text-right text-[11px] text-muted tabular-nums">{slot.slot}</span>
          <span className="min-w-0 pr-5">
            <span
              className={[
                "block truncate font-condensed",
                type === "pick" ? "text-lg leading-6 font-semibold" : "text-sm font-medium",
                champion === null ? "text-muted" : conflict ? "text-red-side line-through" : "",
              ].join(" ")}
            >
              {champion ?? (current ? `Choose ${type}` : "–")}
            </span>
            {conflict && <span className="block text-[11px] leading-tight text-red-side">{props.describe(conflict)}</span>}
          </span>
        </button>
        {champion !== null && (
          <button
            onClick={() => props.onClear(slot.slot)}
            aria-label={`Remove ${champion} from ${label}`}
            className="absolute top-1/2 right-1 size-5 -translate-y-1/2 rounded text-sm leading-none text-muted opacity-0 group-hover:opacity-100 hover:bg-line hover:text-ink focus-visible:opacity-100"
          >
            ×
          </button>
        )}
      </li>
    );
  };

  return (
    <section aria-label={props.name} className={`rounded-lg border border-t-2 border-line bg-panel p-3 ${edge}`}>
      <h2 className="truncate font-condensed text-xl font-semibold" title={props.name}>
        {props.name}
      </h2>
      <p className="text-xs text-muted">
        <span className={color}>{props.side === "blue" ? "Blue side" : "Red side"}</span>
        {props.firstPick && " · First pick"}
      </p>
      <h3 className="mt-3 text-xs font-medium text-muted">Bans</h3>
      <ol className="mt-1 space-y-1">{props.slots.filter((s) => s.type === "ban").map(tile)}</ol>
      <h3 className="mt-3 text-xs font-medium text-muted">Picks</h3>
      <ol className="mt-1 space-y-1.5">{props.slots.filter((s) => s.type === "pick").map(tile)}</ol>
    </section>
  );
}
