// The board's state: the plan, the cursor (game and slot being filled) and undo history.

import { activeGames, nextEmptySlot, resumeSlot, setSlot, type DraftPlan } from "./plan.ts";

/** A plan together with where the coach was working, so undo also returns to that place. */
export interface Snapshot {
  plan: DraftPlan;
  gameIndex: number;
  /** Slot being filled, 1 to 20; null when the draft is complete. */
  slot: number | null;
}

export interface BoardState {
  past: ReadonlyArray<Snapshot>;
  present: Snapshot;
  future: ReadonlyArray<Snapshot>;
}

export type BoardAction =
  /** Fill the current slot and move to the next empty one. */
  | { type: "choose"; championId: string }
  | { type: "clear"; slot: number }
  | { type: "selectGame"; gameIndex: number }
  | { type: "selectSlot"; slot: number }
  /** Any other change to the plan: name, opponent, format, rule, side or first pick. */
  | { type: "edit"; change: (plan: DraftPlan) => DraftPlan }
  | { type: "undo" }
  | { type: "redo" };

/** Opens a plan at its first unfinished game. */
export function initialBoard(plan: DraftPlan): BoardState {
  const gameIndex = Math.max(0, activeGames(plan).findIndex((game) => resumeSlot(game) !== null));
  return { past: [], present: { plan, gameIndex, slot: resumeSlot(plan.games[gameIndex]!) }, future: [] };
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  const { past, present, future } = state;
  const { plan, gameIndex, slot } = present;
  const commit = (next: Snapshot): BoardState => ({ past: [...past, present], present: next, future: [] });

  switch (action.type) {
    case "choose": {
      if (slot === null) return state;
      const next = setSlot(plan, gameIndex, slot, action.championId);
      return commit({ plan: next, gameIndex, slot: nextEmptySlot(next.games[gameIndex]!, slot) });
    }
    case "clear":
      return commit({ plan: setSlot(plan, gameIndex, action.slot, null), gameIndex, slot: action.slot });
    case "edit": {
      const next = action.change(plan);
      // A shorter format can take away the game being edited.
      if (gameIndex < next.bestOf) return commit({ ...present, plan: next });
      return commit({ plan: next, gameIndex: 0, slot: resumeSlot(next.games[0]!) });
    }
    case "selectGame":
      return {
        ...state,
        present: { plan, gameIndex: action.gameIndex, slot: resumeSlot(plan.games[action.gameIndex]!) },
      };
    case "selectSlot":
      return { ...state, present: { ...present, slot: action.slot } };
    case "undo": {
      const previous = past.at(-1);
      return previous ? { past: past.slice(0, -1), present: previous, future: [present, ...future] } : state;
    }
    case "redo": {
      const next = future[0];
      return next ? { past: [...past, present], present: next, future: future.slice(1) } : state;
    }
  }
}
