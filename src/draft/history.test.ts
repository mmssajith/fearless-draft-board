import { describe, expect, it } from "vitest";
import { boardReducer, initialBoard, type BoardAction, type BoardState } from "./history.ts";
import { newPlan, slotsOf } from "./plan.ts";

const run = (state: BoardState, ...actions: BoardAction[]) => actions.reduce(boardReducer, state);
const start = initialBoard(newPlan("Test", "opponent", 5));
const champions = (state: BoardState, gameIndex = 0) =>
  slotsOf(state.present.plan.games[gameIndex]!).flatMap((s) => s.championId ?? []);

describe("boardReducer", () => {
  it("fills slots in draft order", () => {
    const state = run(start, { type: "choose", championId: "Ahri" }, { type: "choose", championId: "Vi" });
    expect(champions(state)).toEqual(["Ahri", "Vi"]);
    expect(state.present.slot).toBe(3);
  });

  it("undoes and redoes, returning to the game that was being edited", () => {
    const edited = run(
      start,
      { type: "choose", championId: "Ahri" },
      { type: "selectGame", gameIndex: 1 },
      { type: "choose", championId: "Vi" },
      { type: "selectGame", gameIndex: 3 },
    );
    const undone = run(edited, { type: "undo" });
    expect(undone.present).toMatchObject({ gameIndex: 1, slot: 1 });
    expect(champions(undone, 1)).toEqual([]);
    expect(champions(undone, 0)).toEqual(["Ahri"]);
    expect(champions(run(undone, { type: "redo" }), 1)).toEqual(["Vi"]);
  });

  it("drops the redo history after a new change, and ignores undo with nothing to undo", () => {
    const state = run(start, { type: "choose", championId: "Ahri" }, { type: "undo" }, { type: "choose", championId: "Vi" });
    expect(run(state, { type: "redo" })).toBe(state);
    expect(run(start, { type: "undo" })).toBe(start);
  });

  it("clears a slot and makes it the current one", () => {
    const state = run(start, { type: "choose", championId: "Ahri" }, { type: "clear", slot: 1 });
    expect(champions(state)).toEqual([]);
    expect(state.present.slot).toBe(1);
  });

  it("leaves a game that a shorter format removes, and keeps its draft", () => {
    const state = run(
      start,
      { type: "selectGame", gameIndex: 4 },
      { type: "choose", championId: "Ahri" },
      { type: "edit", change: (plan) => ({ ...plan, bestOf: 3 }) },
    );
    expect(state.present.gameIndex).toBe(0);
    expect(champions(state, 4)).toEqual(["Ahri"]);
  });

  it("reopens a plan at the first unfinished game", () => {
    const choose = Array.from({ length: 20 }, (_, i) => ({ type: "choose" as const, championId: `c${i}` }));
    const oneGame = run(start, ...choose).present.plan;
    expect(initialBoard(oneGame).present).toMatchObject({ gameIndex: 1, slot: 1 });
    expect(initialBoard({ ...oneGame, bestOf: 1 }).present).toMatchObject({ gameIndex: 0, slot: null });
  });

  it("ignores a champion when the draft is complete", () => {
    const full = run(start, ...Array.from({ length: 20 }, (_, i) => ({ type: "choose" as const, championId: `c${i}` })));
    expect(full.present.slot).toBeNull();
    expect(run(full, { type: "choose", championId: "Ahri" })).toBe(full);
  });
});
