import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OUR_TEAM_ID } from "../../../../config.ts";
import { activeGames, gameConflicts, otherSeat, slotsOf, type Seat } from "../../../../draft/plan.ts";
import { getChampions, getTeams } from "../../../../server/corpus.ts";
import { plans } from "../../../../server/plans.ts";
import { PrintButton } from "./print-button.tsx";

const RULE_NAMES = { full: "Full Fearless", team: "Fearless per team", none: "No Fearless" };

export async function generateMetadata({ params }: PageProps<"/plans/[id]/print">): Promise<Metadata> {
  return { title: plans.load((await params).id)?.plan.name };
}

/** The whole series on one landscape page. */
export default async function PrintPage({ params }: PageProps<"/plans/[id]/print">) {
  const saved = plans.load((await params).id);
  if (!saved) notFound();
  const { plan, updatedAt } = saved;
  const championNames = new Map(getChampions().map((c) => [c.id, c.name]));
  const teams = getTeams();
  const names: Record<Seat, string> = {
    us: teams.find((t) => t.id === OUR_TEAM_ID)?.name ?? "Cloud9 Kia",
    them: teams.find((t) => t.id === plan.opponentId)?.name ?? "Unknown team",
  };

  return (
    <main className="flex-1 bg-white px-8 py-6 text-black print:p-0">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-2">
        <div>
          <h1 className="font-condensed text-3xl font-semibold">{plan.name}</h1>
          <p className="text-sm">
            {names.us} vs {names.them} · Best of {plan.bestOf} · {RULE_NAMES[plan.fearless]} · saved{" "}
            {updatedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        <PrintButton />
      </header>
      <div className="mt-4 grid gap-4" style={{ gridTemplateColumns: `repeat(${plan.bestOf}, minmax(0, 1fr))` }}>
        {activeGames(plan).map((game, i) => {
          const conflicts = gameConflicts(plan, i);
          return (
            <section key={i}>
              <h2 className="font-condensed text-xl font-semibold">Game {i + 1}</h2>
              {[game.blueSide, otherSeat(game.blueSide)].map((seat) => (
                <div key={seat} className="mt-2 rounded border border-neutral-400 p-2">
                  <h3 className="font-semibold">{names[seat]}</h3>
                  <p className="text-xs">
                    {seat === game.blueSide ? "Blue side" : "Red side"}
                    {seat === game.firstPick && " · First pick"}
                  </p>
                  {/* Three rows put ban phase 1 in the first column and ban phase 2 in the second. */}
                  {(["ban", "pick"] as const).map((type) => (
                    <div key={type} className="mt-1.5">
                      <h4 className="text-xs font-medium text-neutral-600">{type === "ban" ? "Bans" : "Picks"}</h4>
                      <ol className={`font-condensed ${type === "pick" ? "text-base leading-[1.15rem] font-semibold" : "grid grid-flow-col grid-cols-2 grid-rows-3 text-sm leading-4 font-medium"}`}>
                        {slotsOf(game)
                          .filter((s) => s.type === type && s.seat === seat)
                          .map((s) => (
                            <li key={s.slot} className="flex items-baseline gap-2">
                              <span className="w-4 text-right font-sans text-[10px] font-normal text-neutral-600 tabular-nums">{s.slot}</span>
                              <span className="min-w-0">
                                {s.championId === null ? "–" : (championNames.get(s.championId) ?? "Unknown champion")}
                                {conflicts.has(s.slot) && <span className="font-sans text-[10px] font-normal"> (unavailable)</span>}
                              </span>
                            </li>
                          ))}
                      </ol>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </main>
  );
}
