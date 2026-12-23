// The 20-step draft order, confirmed against the corpus (docs/data-notes.md, "Draft order").
// "A" is the team that makes the first pick, "B" is the other team. Since 2026 team A is not
// necessarily the blue side team, so the order is expressed in A/B and never in sides.

export type DraftTeam = "A" | "B";
export type ActionType = "ban" | "pick";
export type DraftPhase = "ban1" | "pick1" | "ban2" | "pick2";

export interface DraftStep {
  /** 1-based position in the draft, 1 to 20. */
  slot: number;
  phase: DraftPhase;
  type: ActionType;
  team: DraftTeam;
}

const PHASES: ReadonlyArray<[DraftPhase, ActionType, string]> = [
  ["ban1", "ban", "ABABAB"],
  ["pick1", "pick", "ABBAAB"],
  ["ban2", "ban", "BABA"],
  ["pick2", "pick", "BAAB"],
];

export const DRAFT_ORDER: ReadonlyArray<DraftStep> = PHASES.flatMap(([phase, type, teams]) =>
  [...teams].map((team) => ({ phase, type, team: team as DraftTeam })),
).map((step, i) => ({ slot: i + 1, ...step }));

export interface RecordedAction {
  type: ActionType;
  teamId: string;
}

export interface AlignedDraft {
  /** Team that made the first pick. */
  firstPickTeamId: string;
  /** For each recorded action, in order, the step it fills. */
  steps: DraftStep[];
}

/**
 * Places recorded draft actions on the 20-step order.
 *
 * Team A is identified from the first pick. In a complete draft (five bans and five picks per
 * team) a team's k-th ban or pick fills that team's k-th ban or pick step; the feed sometimes
 * records two neighbouring actions in swapped order, and this is not affected by it.
 *
 * A missed ban leaves no placeholder in the feed, so in an incomplete draft the recorded order
 * is the only evidence of which ban is missing: each action takes the next free step of its
 * team and type.
 *
 * Returns null when the actions cannot be a draft between two teams in this order.
 */
export function alignDraft(actions: ReadonlyArray<RecordedAction>): AlignedDraft | null {
  const firstPickTeamId = actions.find((a) => a.type === "pick")?.teamId;
  if (firstPickTeamId === undefined) return null;
  const teamOf = (a: RecordedAction): DraftTeam => (a.teamId === firstPickTeamId ? "A" : "B");
  const stepsFor = (a: RecordedAction): DraftStep[] =>
    DRAFT_ORDER.filter((step) => step.type === a.type && step.team === teamOf(a));

  if (new Set(actions.map((a) => a.teamId)).size !== 2) return null;

  const steps: DraftStep[] = [];
  const complete =
    actions.length === DRAFT_ORDER.length &&
    actions.every((a) => actions.filter((b) => b.type === a.type && b.teamId === a.teamId).length === 5);

  if (complete) {
    const used = new Map<string, number>();
    for (const action of actions) {
      const key = `${action.type} ${action.teamId}`;
      const k = used.get(key) ?? 0;
      used.set(key, k + 1);
      steps.push(stepsFor(action)[k]!);
    }
  } else {
    let next = 0;
    for (const action of actions) {
      const step = stepsFor(action).find((candidate) => candidate.slot > next);
      if (step === undefined) return null;
      steps.push(step);
      next = step.slot;
    }
  }
  return { firstPickTeamId, steps };
}
