import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OUR_TEAM_ID } from "../../../config.ts";
import { getChampions, getTeams } from "../../../server/corpus.ts";
import { plans } from "../../../server/plans.ts";
import { Board } from "./board.tsx";

export async function generateMetadata({ params }: PageProps<"/plans/[id]">): Promise<Metadata> {
  return { title: plans.load((await params).id)?.plan.name };
}

export default async function PlanPage({ params }: PageProps<"/plans/[id]">) {
  const { id } = await params;
  const saved = plans.load(id);
  if (!saved) notFound();
  const teams = getTeams();
  return (
    <Board
      key={id}
      id={id}
      plan={saved.plan}
      revision={saved.revision}
      ourTeamId={OUR_TEAM_ID}
      ourName={teams.find((t) => t.id === OUR_TEAM_ID)?.name ?? "Cloud9 Kia"}
      opponents={teams.filter((t) => t.id !== OUR_TEAM_ID)}
      champions={getChampions()}
    />
  );
}
