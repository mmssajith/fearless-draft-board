"use client";

import { useMemo, type ReactNode } from "react";
import type { ActionType } from "../../../draft/order.ts";
import type { DraftPlan, Seat } from "../../../draft/plan.ts";
import { banAdvice, expectedBans, pickAdvice, type Advice } from "../../../scouting/advice.ts";
import { LOW_SAMPLE, type Filter, type TeamScouting } from "../../../scouting/stats.ts";
import { Evidence } from "./scouting-parts.tsx";
import type { Scouting } from "./use-scouting.ts";

const SHOWN = 3;

export interface AdviceProps {
  plan: DraftPlan;
  gameIndex: number;
  filter: Filter;
  them: TeamScouting;
  /** Our own games: pick advice needs our players' pools. */
  us: Scouting;
  ourTeamId: string;
  ourName: string;
  championName: (championId: string) => string;
  /** Puts a champion in the team's next empty ban or pick of this game. */
  onDraft: (seat: Seat, type: ActionType, championId: string) => void;
}

/** What to do in the game being drafted, each suggestion with the numbers it rests on. */
export function AdviceView(props: AdviceProps) {
  const { plan, gameIndex, filter, them, us, ourTeamId, ourName } = props;
  const game = plan.games[gameIndex]!;
  const bans = useMemo(() => banAdvice({ plan, gameIndex, filter, them }), [plan, gameIndex, filter, them]);
  const picks = useMemo(
    () => us.data && pickAdvice({ plan, gameIndex, filter, them, us: us.data }),
    [plan, gameIndex, filter, them, us.data],
  );
  const expected = useMemo(
    () => expectedBans({ plan, gameIndex, filter, them, us: us.data, ourTeamId, ourName }),
    [plan, gameIndex, filter, them, us.data, ourTeamId, ourName],
  );
  const full = (seat: Seat, type: ActionType) => game[type][seat].every((id) => id !== null);

  return (
    <div className="space-y-6">
      <Section title={`Ban in Game ${gameIndex + 1}`} rule="Ranked by how often they pick it when they can, plus the share of a player's comfort games it takes away.">
        {full("us", "ban") ? (
          <Note>All five of your bans are planned.</Note>
        ) : (
          <Suggestions {...props} advice={bans} verb="Ban" seat="us" type="ban" none="Not enough games to suggest a ban." />
        )}
      </Section>
      <Section title={`Pick in Game ${gameIndex + 1}`} rule="Ranked by your player's share of comfort games on it, plus the share it takes from theirs.">
        {full("us", "pick") ? (
          <Note>All five of your picks are planned.</Note>
        ) : picks ? (
          <Suggestions {...props} advice={picks} verb="Pick" seat="us" type="pick" none="None of your players' comfort picks is left for this game." />
        ) : us.failed ? (
          <div role="alert" className="mt-2 text-sm">
            <p className="text-red-side">Your own games could not be loaded.</p>
            <button className="button mt-2" onClick={us.retry}>
              Try again
            </button>
          </div>
        ) : (
          <Note>Loading your games…</Note>
        )}
      </Section>
      <Section title="Bans to expect from them" rule="Ranked by how often they ban it when they can.">
        {full("them", "ban") ? (
          <Note>All five of their bans are planned.</Note>
        ) : (
          <Suggestions {...props} advice={expected} verb="Expect" seat="them" type="ban" none="No ban stands out." />
        )}
      </Section>
      <p className="text-xs text-muted">
        Open: not banned, not taken by the other team and not used earlier in the series. The situation closest to this
        game is used if the champion was open in {LOW_SAMPLE} of its games, otherwise a wider one. Win rates are shown but do not
        affect the order.
      </p>
    </div>
  );
}

function Section({ title, rule, children }: { title: string; rule: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-xs text-muted">{rule}</p>
      {children}
    </section>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="mt-2 text-sm">{children}</p>;

function Suggestions(
  props: Pick<AdviceProps, "championName" | "onDraft"> & {
    advice: ReadonlyArray<Advice>;
    verb: "Ban" | "Pick" | "Expect";
    seat: Seat;
    type: ActionType;
    none: string;
  },
) {
  if (props.advice.length === 0) return <Note>{props.none}</Note>;
  return (
    <ol className="mt-2 space-y-2">
      {props.advice.slice(0, SHOWN).map(({ championId, facts }) => {
        const name = props.championName(championId);
        return (
          <li key={championId} className="rounded-md border border-line bg-raised/40 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-condensed text-lg leading-tight font-semibold">
                {props.verb} {name}
              </p>
              <button
                className="button px-2! py-0.5! text-xs!"
                aria-label={`Add ${name} to ${props.seat === "us" ? "your" : "their"} ${props.type}s`}
                onClick={() => props.onDraft(props.seat, props.type, championId)}
              >
                Add {props.type}
              </button>
            </div>
            <ul className="mt-1 space-y-1.5">
              {facts.map((fact) => (
                <li key={fact.text} className="text-sm leading-snug">
                  {fact.text}
                  <Evidence games={fact.games} />
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
