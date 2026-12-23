"use client";

import { useRef, useState } from "react";
import type { Block } from "../../../draft/plan.ts";
import { ROLES, type Role } from "../../../ingest/roles.ts";
import type { Champion } from "../../../server/corpus.ts";
import { Segmented } from "../../../components/segmented.tsx";

const ROLE_OPTIONS = [
  { value: "all", label: "All" },
  ...ROLES.map((role) => ({ value: role, label: role[0]!.toUpperCase() + role.slice(1) })),
] as ReadonlyArray<{ value: Role | "all"; label: string }>;

/** Ignores case, spaces and punctuation, so "kaisa" finds "Kai'Sa". */
const searchable = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

export function ChampionGrid(props: {
  champions: ReadonlyArray<Champion>;
  blocked: ReadonlyMap<string, Block>;
  enabled: boolean;
  selectedId: string | null;
  describe: (block: Block) => string;
  /** The same reason, short enough for a tile. */
  describeShort: (block: Block) => string;
  onChoose: (championId: string) => void;
  /** The champion under the pointer or focus, null when it leaves. */
  onPreview: (championId: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<Role | "all">("all");
  const input = useRef<HTMLInputElement>(null);

  const term = searchable(search);
  const shown = props.champions.filter(
    (c) => (role === "all" || c.roles.includes(role)) && searchable(c.name).includes(term),
  );
  // Names that start with the search term come first when Enter picks for the coach.
  const available = shown.filter((c) => !props.blocked.has(c.id));
  const best = term === "" ? undefined : (available.find((c) => searchable(c.name).startsWith(term)) ?? available[0]);

  const choose = (championId: string) => {
    props.onChoose(championId);
    setSearch("");
    input.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="search"
          value={search}
          autoFocus
          autoComplete="off"
          aria-label="Search champions"
          placeholder="Search, then Enter to choose"
          className="field min-w-48 flex-1 placeholder:text-muted"
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && best && props.enabled && choose(best.id)}
        />
        <Segmented label="Role" options={ROLE_OPTIONS} value={role} onChange={setRole} />
      </div>
      <div className="relative min-h-80 flex-1">
        <ul className="grid content-start gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(7.25rem,1fr))] lg:absolute lg:inset-0">
          {shown.map((champion) => {
            const block = props.blocked.get(champion.id);
            const reason = block && props.describe(block);
            return (
              <li
                key={champion.id}
                onMouseEnter={() => props.onPreview(champion.id)}
                onMouseLeave={() => props.onPreview(null)}
                onFocus={() => props.onPreview(champion.id)}
                onBlur={() => props.onPreview(null)}
              >
                <button
                  disabled={!props.enabled || block !== undefined}
                  title={reason}
                  aria-label={reason ? `${champion.name}. ${reason}` : champion.name}
                  onClick={() => choose(champion.id)}
                  className={[
                    "flex h-11 w-full flex-col justify-center rounded-md border px-2 text-left",
                    block ? "border-transparent bg-ground/60" : "border-line bg-raised hover:not-disabled:border-accent",
                    champion.id === props.selectedId && "border-turn!",
                    champion.id === best?.id && "border-accent!",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className={`block w-full truncate font-condensed text-[15px] leading-tight font-semibold ${block ? "text-muted line-through" : ""}`}>
                    {champion.name}
                  </span>
                  {block && (
                    <span className="block w-full truncate font-condensed text-[11px] leading-tight text-muted">
                      {props.describeShort(block)}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && <p className="py-8 text-center text-muted">No champion matches this search and role.</p>}
      </div>
    </>
  );
}
