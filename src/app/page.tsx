import Link from "next/link";
import { FORMATS, Segmented } from "../components/segmented.tsx";
import { OpponentOptions } from "../components/opponent-options.tsx";
import { OUR_TEAM_ID } from "../config.ts";
import { activeGames, MAX_NAME_LENGTH, slotsOf } from "../draft/plan.ts";
import { getLatestOpponentId, getTeams } from "../server/corpus.ts";
import { plans, type SavedPlan } from "../server/plans.ts";
import { createPlan, duplicatePlan } from "./actions.ts";
import { DeletePlan } from "./delete-plan.tsx";

export default function Home() {
  const teams = getTeams();
  const ourName = teams.find((t) => t.id === OUR_TEAM_ID)?.name ?? "Cloud9 Kia";
  const teamNames = new Map(teams.map((t) => [t.id, t.name]));
  const saved = plans.list();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
      <h1 className="font-condensed text-4xl font-semibold">Fearless Draft Board</h1>
      <p className="mt-1 text-muted">Prepare {ourName}&apos;s drafts for a whole series, game by game.</p>

      <section className="mt-8 rounded-lg border border-line bg-panel p-5">
        <h2 className="text-lg font-semibold">New plan</h2>
        <form action={createPlan} className="mt-4 flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-xs text-muted">
            Opponent
            <select name="opponent" defaultValue={getLatestOpponentId()} className="field min-w-56 text-ink">
              <OpponentOptions opponents={teams.filter((t) => t.id !== OUR_TEAM_ID)} />
            </select>
          </label>
          <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-muted">
            Plan name (optional)
            <input
              name="name"
              maxLength={MAX_NAME_LENGTH}
              placeholder="For example: Red side, ban their bot lane"
              autoComplete="off"
              className="field text-ink placeholder:text-muted"
            />
          </label>
          <Segmented label="Series" name="bestOf" options={FORMATS} defaultValue={5} />
          <button className="button-primary">Create plan</button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Saved plans</h2>
        {saved.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line px-5 py-8 text-center text-muted">
            No plans yet. Create one above, then duplicate it to compare scenarios.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-panel">
            {saved.map((entry) => (
              <PlanRow key={entry.id} entry={entry} opponent={teamNames.get(entry.plan.opponentId) ?? "Unknown team"} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function PlanRow({ entry: { id, plan, updatedAt }, opponent }: { entry: SavedPlan; opponent: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <Link href={`/plans/${id}`} className="block truncate font-semibold hover:text-accent">
          {plan.name}
        </Link>
        <p className="truncate text-sm text-muted">
          vs {opponent} · Bo{plan.bestOf} · saved{" "}
          {updatedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </div>
      <ol className="flex gap-1.5" aria-label="Draft steps planned per game">
        {activeGames(plan).map((game, i) => {
          const filled = slotsOf(game).filter((s) => s.championId !== null).length;
          return (
            <li key={i} className="w-12 text-center text-[11px] text-muted" title={`Game ${i + 1}: ${filled} of 20 steps planned`}>
              G{i + 1}
              <span className="sr-only">: {filled} of 20 steps planned</span>
              <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-raised">
                <span className="block h-full bg-accent" style={{ width: `${filled * 5}%` }} />
              </span>
            </li>
          );
        })}
      </ol>
      <div className="flex gap-2">
        <form action={duplicatePlan.bind(null, id)}>
          <button className="button" aria-label={`Duplicate ${plan.name}`}>
            Duplicate
          </button>
        </form>
        <DeletePlan id={id} name={plan.name} />
      </div>
    </li>
  );
}
