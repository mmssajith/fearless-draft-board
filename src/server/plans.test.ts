import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newPlan, setSlot } from "../draft/plan.ts";
import { planStore } from "./plans.ts";

let dir: string;
let store: ReturnType<typeof planStore>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "plans-"));
  store = planStore(join(dir, "nested", "plans.sqlite"));
});
afterEach(() => rmSync(dir, { recursive: true }));

const plan = setSlot(newPlan("Scenario A", "opponent", 5), 0, 7, "Ahri");

describe("planStore", () => {
  it("saves and reloads a plan", () => {
    const id = store.create(plan);
    expect(store.load(id)).toMatchObject({ id, plan, revision: 1 });
    expect(store.save(id, { ...plan, bestOf: 3 }, 1)).toBe(2);
    expect(store.load(id)).toMatchObject({ plan: { bestOf: 3 }, revision: 2 });
  });

  it("refuses a save based on an old revision and keeps the newer plan", () => {
    const id = store.create(plan);
    store.save(id, { ...plan, name: "First tab" }, 1);
    expect(store.save(id, { ...plan, name: "Second tab" }, 1)).toBeNull();
    expect(store.load(id)?.plan.name).toBe("First tab");
  });

  it("duplicates into an independent plan with a name that still fits", () => {
    const id = store.create({ ...plan, name: "x".repeat(80) });
    const copy = store.duplicate(id)!;
    expect(store.load(copy)?.plan.name).toHaveLength(80);
    expect(store.load(copy)?.plan.games).toEqual(plan.games);
    store.remove(id);
    expect(store.list().map((p) => p.id)).toEqual([copy]);
  });

  it("reports a missing plan", () => {
    expect(store.load("nope")).toBeNull();
    expect(store.duplicate("nope")).toBeNull();
    expect(store.save("nope", plan, 1)).toBeNull();
  });
});
