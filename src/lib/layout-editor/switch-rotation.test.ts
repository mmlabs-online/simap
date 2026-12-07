import { describe, expect, it } from "vitest";
import { registrySpecs, type ItemSpecLookup } from "@/lib/sprites/item-spec";

// A chair that only faces south: the way the person faced (north) is not allowed, so the switch falls back to 0.
const southChair: ItemSpecLookup = (k) =>
  k === "chair.office" ? { ...registrySpecs(k)!, rotations: [0] } : registrySpecs(k);

import { toShapeRef } from "./seat-sets";
import { draftFromLayout, switchSeatSet } from "./draft";

const A = "00000000-0000-4000-8000-00000000000a";
const BOTH = toShapeRef({
  id: "both",
  name: "both",
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  isDefault: true,
})!;
const CHAIR = toShapeRef({
  id: "chair",
  name: "chair",
  mode: "chair",
  deskKey: null,
  chairKey: "chair.office",
  hidden: false,
  isDefault: false,
})!;

describe("switchSeatSet rotation fallback (SIM-112)", () => {
  it("a rotation the new anchor does not allow falls back to 0, with the spot rule applied at 0", () => {
    const d = draftFromLayout(
      {
        w: 12,
        h: 8,
        floors: [],
        seats: [{ id: A, code: "R-1", sprite: "desk.single", x: 4, y: 3, rotation: 0 }],
        fixtures: [],
      },
      [],
      { [A]: BOTH },
    );
    const r = switchSeatSet(d, `s:${A}`, CHAIR, southChair);
    if (!r.ok) throw new Error(r.code);
    expect(r.draft.items[0]).toMatchObject({ sprite: "chair.office", x: 4, y: 4, rotation: 0 });
  });
});
