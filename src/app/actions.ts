"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { OUR_TEAM_ID } from "../config.ts";
import { MAX_NAME_LENGTH, newPlan, parsePlan } from "../draft/plan.ts";
import { getTeams } from "../server/corpus.ts";
import { plans } from "../server/plans.ts";

export async function createPlan(form: FormData): Promise<void> {
  const opponent = getTeams().find((t) => t.id === form.get("opponent") && t.id !== OUR_TEAM_ID);
  if (!opponent) throw new Error("Unknown opponent");
  const name = String(form.get("name") ?? "").trim().slice(0, MAX_NAME_LENGTH) || `vs ${opponent.name}`;
  const bestOf = Number(form.get("bestOf"));
  // parsePlan rejects any format other than best of 1, 3 or 5.
  const id = plans.create(parsePlan({ ...newPlan(name, opponent.id, 5), bestOf }));
  revalidatePath("/");
  redirect(`/plans/${id}`);
}

/** Returns the new revision, or null when another tab changed or deleted the plan first. */
export async function savePlan(id: string, plan: unknown, revision: number): Promise<number | null> {
  const saved = plans.save(String(id), parsePlan(plan), Number(revision));
  revalidatePath("/"); // also drops the browser's cached copies of the list and of this plan
  return saved;
}

export async function duplicatePlan(id: string): Promise<void> {
  const copy = plans.duplicate(String(id));
  revalidatePath("/");
  redirect(copy ? `/plans/${copy}` : "/");
}

export async function deletePlan(id: string): Promise<void> {
  plans.remove(String(id));
  revalidatePath("/");
}
