import { describe, expect, it } from "vitest";
import { alignDraft, DRAFT_ORDER, type RecordedAction } from "./order.ts";

/** A complete draft in the standard order; `a` makes the first pick. */
function standardDraft(a: string, b: string): RecordedAction[] {
  return DRAFT_ORDER.map((step) => ({ type: step.type, teamId: step.team === "A" ? a : b }));
}

const slots = (actions: RecordedAction[]) => alignDraft(actions)?.steps.map((s) => s.slot);

describe("DRAFT_ORDER", () => {
  it("has 20 steps with five bans and five picks per team", () => {
    expect(DRAFT_ORDER.map((s) => s.slot)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const team of ["A", "B"]) {
      for (const type of ["ban", "pick"]) {
        expect(DRAFT_ORDER.filter((s) => s.team === team && s.type === type)).toHaveLength(5);
      }
    }
    expect(DRAFT_ORDER.map((s) => (s.type === "pick" ? s.team : s.team.toLowerCase())).join("")).toBe(
      "ababab" + "ABBAAB" + "baba" + "BAAB",
    );
  });
});

describe("alignDraft", () => {
  it("maps a standard draft to slots 1 to 20 and finds the first-pick team", () => {
    const aligned = alignDraft(standardDraft("t1", "t2"));
    expect(aligned?.firstPickTeamId).toBe("t1");
    expect(aligned?.steps).toEqual(DRAFT_ORDER);
  });

  it("leaves a gap where a ban was missed", () => {
    const draft = standardDraft("t1", "t2");
    draft.splice(2, 1); // team A misses its second ban (slot 3)
    expect(slots(draft)).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });

  it("takes the first-pick team from the first pick when the first ban is missing", () => {
    const draft = standardDraft("t1", "t2").slice(1);
    const aligned = alignDraft(draft);
    expect(aligned?.firstPickTeamId).toBe("t1");
    expect(aligned?.steps[0]?.slot).toBe(2);
  });

  it("handles a missed ban in the second ban phase", () => {
    const draft = standardDraft("t1", "t2");
    draft.splice(12, 1); // team B misses slot 13
    expect(slots(draft)?.slice(11, 14)).toEqual([12, 14, 15]);
  });

  it("places a complete draft correctly when two neighbouring actions were recorded swapped", () => {
    const draft = standardDraft("t1", "t2");
    [draft[11], draft[12]] = [draft[12]!, draft[11]!]; // ban of slot 13 recorded before pick of slot 12
    const expected = DRAFT_ORDER.map((s) => s.slot);
    [expected[11], expected[12]] = [13, 12];
    expect(slots(draft)).toEqual(expected);
  });

  it("rejects actions that are not a draft", () => {
    expect(alignDraft([])).toBeNull();
    expect(alignDraft([{ type: "ban", teamId: "t1" }])).toBeNull();
    expect(alignDraft([...standardDraft("t1", "t2"), { type: "pick", teamId: "t1" }])).toBeNull();
    expect(alignDraft(standardDraft("t1", "t1"))).toBeNull();
  });
});
