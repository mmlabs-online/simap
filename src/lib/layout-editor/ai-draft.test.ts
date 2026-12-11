import { describe, expect, it } from "vitest";
import type { AiLayoutResult } from "@/lib/layout-ai/types";
import { anchorKey } from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { draftFromLayout, resizeRoom } from "./draft";
import { draftFromAiResult, rebasedToSize } from "./ai-draft";
import { isDirty, planSave } from "./save-plan";
import { seatSetOf, toShapeRef } from "./seat-sets";
import type { Draft } from "./types";

const WOOD = "floor.wood";
const CARPET = "floor.carpet";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const T1 = "44444444-4444-4444-8444-444444444444";
const GHOST = "99999999-9999-4999-8999-999999999999";

const set = (id: string, over: Partial<SeatSetDto> = {}): SeatSetDto => ({
  id,
  name: id,
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  isDefault: false,
  ...over,
});
const DEFAULT = set("set-default", { isDefault: true });
const CHAIRS = set("set-chairs", { mode: "chair", deskKey: null });
const HIDDEN = set("set-hidden", { hidden: true, mode: "chair", deskKey: null });
const SETS = [DEFAULT, CHAIRS, HIDDEN];

const layout = (over: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 12,
  h: 8,
  floors: [{ sprite: WOOD, x: 0, y: 0, w: 12, h: 8 }],
  seats: [
    { id: S1, code: "Phòng-A-01", sprite: "desk.single", x: 2, y: 2, rotation: 0 },
    { id: S2, code: "Phòng-A-02", sprite: "chair.office", x: 6, y: 2, rotation: 0 },
  ],
  fixtures: [
    { id: "", sprite: "plant.large", x: 9, y: 5, rotation: 0 },
    { id: "", sprite: "door", x: 0, y: 3, rotation: 0 },
  ],
  ...over,
});
const shapeOf = (d: SeatSetDto) => toShapeRef(d)!;
const base = (): Draft =>
  draftFromLayout(layout(), [{ id: T1, code: "Phòng-A-03" }], { [S2]: shapeOf(HIDDEN) });

const seat = (seatId: string | null, x: number, y: number, setId: string | null = null) => ({
  seatId,
  code: null,
  setId,
  sprite: "desk.single",
  x,
  y,
  rotation: 0 as const,
});
const result = (over: Partial<AiLayoutResult> = {}): AiLayoutResult => ({
  w: 12,
  h: 8,
  floors: [{ sprite: CARPET, x: 0, y: 0, w: 12, h: 8 }],
  fixtures: [{ sprite: "plant.large", x: 9, y: 5, rotation: 0 }],
  seats: [seat(S1, 2, 2), seat(S2, 6, 2), seat(T1, 2, 5)],
  removedSeatIds: [],
  unplacedSeatIds: [],
  warnings: [],
  summary: "s",
  ...over,
});
const isNew = (i: Draft["items"][number]) => i.kind === "seat" && i.seatId === null;
const build = (r: AiLayoutResult, b: Draft = base()) =>
  draftFromAiResult(r, b, SETS, registrySpecs);
const okDraft = (r: AiLayoutResult, b?: Draft) => {
  const out = build(r, b);
  if (!out.ok) throw new Error(`failed: ${out.reason}`);
  return out;
};

describe("draftFromAiResult", () => {
  it("a reused seat keeps id, code and the base set object; the sprite follows the set", () => {
    const b = base();
    const { draft } = okDraft(result(), b);
    const s1 = draft.items.find((i) => i.key === `s:${S1}`)!;
    expect(s1).toMatchObject({ seatId: S1, code: "Phòng-A-01", sprite: "desk.single" });
    expect("set" in s1).toBe(false);
    const s2 = draft.items.find((i) => i.key === `s:${S2}`)!;
    expect(s2.set).toBe(b.items.find((i) => i.seatId === S2)!.set);
    expect(s2.sprite).toBe(anchorKey(seatSetOf(s2)));
    expect(s2.sprite).toBe("chair.office");
  });

  it("a new seat without a set is Standard; with a set id it gets the shape; an unknown set is invalid", () => {
    const plain = okDraft(result({ seats: [...result().seats, seat(null, 6, 5)] }));
    const n = plain.draft.items.find((i) => isNew(i))!;
    expect("set" in n).toBe(false);
    expect(n).toMatchObject({ sprite: "desk.single", code: null });

    const withSet = okDraft(result({ seats: [...result().seats, seat(null, 6, 5, DEFAULT.id)] }));
    expect(withSet.draft.items.find((i) => isNew(i))!.set).toEqual(shapeOf(DEFAULT));

    const chair = okDraft(result({ seats: [...result().seats, seat(null, 9, 1, CHAIRS.id)] }));
    expect(chair.draft.items.find((i) => isNew(i))!.sprite).toBe("chair.office");

    const bad = result({ seats: [...result().seats, seat(null, 6, 5, "nope")] });
    expect(build(bad)).toEqual({ ok: false, reason: "invalid" });
    const hiddenNew = build(result({ seats: [...result().seats, seat(null, 9, 1, HIDDEN.id)] }));
    expect(hiddenNew.ok).toBe(true);
  });

  it("fixtures replace every base fixture; keys f:0..F-1, new seats n:F..; nextKey counts both", () => {
    const r = result({
      fixtures: [
        { sprite: "plant.large", x: 9, y: 5, rotation: 0 },
        { sprite: "door", x: 0, y: 3, rotation: 0 },
        { sprite: "plant.large", x: 10, y: 1, rotation: 0 },
      ],
      seats: [...result().seats, seat(null, 6, 5)],
    });
    const { draft } = okDraft(r);
    const fx = draft.items.filter((i) => i.kind === "fixture");
    expect(fx.map((i) => i.key)).toEqual(["f:0", "f:1", "f:2"]);
    expect(fx.every((i) => i.seatId === null && i.code === null)).toBe(true);
    expect(draft.items.find((i) => isNew(i))!.key).toBe("n:3");
    expect(draft.nextKey).toBe(4);
  });

  it("removed and unplaced become refs from the base (items or tray) with their sets; a tray seat can be placed", () => {
    const { draft, counts } = okDraft(
      result({ seats: [seat(S1, 2, 2), seat(T1, 2, 5)], removedSeatIds: [S2] }),
    );
    expect(draft.removed).toEqual([{ id: S2, code: "Phòng-A-02", set: shapeOf(HIDDEN) }]);
    expect(draft.tray).toEqual([]);
    expect(draft.items.some((i) => i.seatId === T1)).toBe(true);
    expect(counts).toEqual({ reused: 2, newSeats: 0, removed: 1, unplaced: 0 });

    const tray = okDraft(
      result({ seats: [seat(S1, 2, 2), seat(S2, 6, 2)], unplacedSeatIds: [T1] }),
    );
    expect(tray.draft.tray).toEqual([{ id: T1, code: "Phòng-A-03" }]);
    expect(tray.counts.unplaced).toBe(1);
  });

  it("the seat invariant: missing, doubled, unknown or duplicated ids give seats_changed", () => {
    const fail = { ok: false, reason: "seats_changed" };
    expect(build(result({ seats: [seat(S1, 2, 2), seat(S2, 6, 2)] }))).toEqual(fail);
    expect(build(result({ removedSeatIds: [S1] }))).toEqual(fail);
    expect(build(result({ seats: [...result().seats, seat(GHOST, 9, 1)] }))).toEqual(fail);
    expect(build(result({ seats: [...result().seats, seat(S1, 9, 1)] }))).toEqual(fail);
  });

  it("a size that differs from the base is stale; broken layouts are invalid", () => {
    expect(build(result({ w: 13 }))).toEqual({ ok: false, reason: "stale" });
    expect(build(result({ h: 9 }))).toEqual({ ok: false, reason: "stale" });
    const overlap = result({ seats: [seat(S1, 2, 2), seat(S2, 2, 2), seat(T1, 2, 5)] });
    expect(build(overlap)).toEqual({ ok: false, reason: "invalid" });
    const onDesk = result({ fixtures: [{ sprite: "plant.large", x: 2, y: 2, rotation: 0 }] });
    expect(build(onDesk).ok).toBe(false);
  });

  it("is dirty against the base; Save is refused iff the tray is not empty; inputs are not mutated", () => {
    const b = base();
    const frozen = JSON.stringify(b);
    const r = result();
    const rs = JSON.stringify(r);
    const placed = okDraft(r, b);
    expect(isDirty(b, placed.draft)).toBe(true);
    expect(planSave(placed.draft).ok).toBe(true);
    const withTray = okDraft(
      result({ seats: [seat(S1, 2, 2), seat(S2, 6, 2)], unplacedSeatIds: [T1] }),
      b,
    );
    expect(planSave(withTray.draft)).toEqual({ ok: false, reason: "unplaced" });
    expect(JSON.stringify(b)).toBe(frozen);
    expect(JSON.stringify(r)).toBe(rs);
    expect(placed.counts).toEqual({ reused: 3, newSeats: 0, removed: 0, unplaced: 0 });
  });
});

describe("rebasedToSize", () => {
  it("grows and shrinks like resizeRoom (full floor stretched); a size that cuts an item gives null", () => {
    const b = base();
    for (const [w, h] of [
      [16, 10],
      [11, 8],
    ]) {
      const r = resizeRoom(b, w, h, registrySpecs);
      expect(r.ok ? "ok" : `${w}x${h} ${r.code}`).toBe("ok");
      expect(rebasedToSize(b, w, h, registrySpecs)).toEqual(r.ok ? r.draft : null);
    }
    expect(rebasedToSize(b, 16, 10, registrySpecs)!.floors).toEqual([
      { sprite: WOOD, x: 0, y: 0, w: 16, h: 10 },
    ]);
    expect(rebasedToSize(b, 6, 8, registrySpecs)).toBeNull();
  });
});
