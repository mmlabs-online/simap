import { describe, expect, it } from "vitest";
import type { SeatSetState } from "@/lib/seat-sets/types";
import {
  mayBreakSeats,
  nextSeatSet,
  seatSetItemOk,
  validateSeatSetCreate,
  validateSeatSetPatch,
} from "./seat-sets";

const std: SeatSetState = {
  name: "Standard",
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  isDefault: false,
};
const create = (b: unknown) => validateSeatSetCreate(b);

describe("validateSeatSetCreate", () => {
  it("valid bodies; absent keys become null/false; name is NFC, collapsed, trimmed", () => {
    expect(create({ name: "  A   b ", mode: "desk", deskKey: "desk.single" })).toEqual({
      ok: true,
      value: { name: "A b", mode: "desk", deskKey: "desk.single", chairKey: null, hidden: false },
    });
    expect(create({ name: "x", mode: "chair", chairKey: "chair.office", hidden: true }).ok).toBe(
      true,
    );
    expect(create({ name: "x", mode: "desk_chair" }).ok).toBe(true);
  });

  it("name: 60 code points ok (Vietnamese), 61 refused, empty/control refused", () => {
    expect(create({ name: "Ế".repeat(60), mode: "desk" }).ok).toBe(true);
    expect(create({ name: "Ế".repeat(61), mode: "desk" })).toEqual({ ok: false, field: "name" });
    for (const name of ["", "   ", "a\u0000b", "a​b", 5]) {
      expect(create({ name, mode: "desk" })).toEqual({ ok: false, field: "name" });
    }
  });

  it("unknown key, isDefault, non-object, bad mode, bad keys, non-boolean hidden", () => {
    expect(create({ name: "x", mode: "desk", isDefault: true })).toEqual({
      ok: false,
      field: "isDefault",
    });
    expect(create(null)).toEqual({ ok: false, field: "body" });
    expect(create([])).toEqual({ ok: false, field: "body" });
    expect(create({ mode: "desk" })).toEqual({ ok: false, field: "name" });
    expect(create({ name: "x" })).toEqual({ ok: false, field: "mode" });
    expect(create({ name: "x", mode: "both" })).toEqual({ ok: false, field: "mode" });
    expect(create({ name: "x", mode: "desk", deskKey: 5 })).toEqual({
      ok: false,
      field: "deskKey",
    });
    expect(create({ name: "x", mode: "desk", chairKey: "Bad..Key" })).toEqual({
      ok: false,
      field: "chairKey",
    });
    expect(create({ name: "x", mode: "desk", hidden: "no" })).toEqual({
      ok: false,
      field: "hidden",
    });
  });
});

describe("validateSeatSetPatch", () => {
  it("empty object and unknown key refused; each field alone ok; null key ok", () => {
    expect(validateSeatSetPatch({})).toEqual({ ok: false, field: "body" });
    expect(validateSeatSetPatch({ id: "x" })).toEqual({ ok: false, field: "id" });
    expect(validateSeatSetPatch({ name: " N " })).toEqual({ ok: true, value: { name: "N" } });
    expect(validateSeatSetPatch({ mode: "chair" }).ok).toBe(true);
    expect(validateSeatSetPatch({ deskKey: null })).toEqual({ ok: true, value: { deskKey: null } });
    expect(validateSeatSetPatch({ chairKey: "chair.office" }).ok).toBe(true);
    expect(validateSeatSetPatch({ hidden: false }).ok).toBe(true);
  });
});

describe("nextSeatSet", () => {
  it("required by mode on create and on patch merge -> seat_set_item_required", () => {
    const c = (
      mode: "desk_chair" | "desk" | "chair",
      deskKey: string | null,
      chairKey: string | null,
    ) => nextSeatSet(null, { name: "n", mode, deskKey, chairKey, hidden: false });
    expect(c("desk_chair", "desk.single", null)).toEqual({
      ok: false,
      code: "seat_set_item_required",
    });
    expect(c("desk", null, null)).toEqual({ ok: false, code: "seat_set_item_required" });
    expect(c("chair", null, null)).toEqual({ ok: false, code: "seat_set_item_required" });
    expect(c("desk_chair", "desk.single", "chair.office").ok).toBe(true);
    const chairOnly: SeatSetState = { ...std, mode: "chair", deskKey: null };
    expect(nextSeatSet(chairOnly, { mode: "desk" })).toEqual({
      ok: false,
      code: "seat_set_item_required",
    });
    expect(nextSeatSet(chairOnly, { mode: "desk_chair" })).toEqual({
      ok: false,
      code: "seat_set_item_required",
    });
  });

  it("chair.public is never a seat-set chair (GAME-026)", () => {
    expect(seatSetItemOk("chair", "chair.public")).toBe(false);
    expect(nextSeatSet(std, { mode: "chair", chairKey: "chair.public" })).toEqual({
      ok: false,
      code: "seat_set_item_invalid",
    });
  });

  it("mode change clears the unused stored key; an explicit non-null unused key is invalid", () => {
    const r = nextSeatSet(std, { mode: "desk" });
    expect(r.ok && r.value).toMatchObject({ mode: "desk", deskKey: "desk.single", chairKey: null });
    expect(nextSeatSet(std, { mode: "desk", chairKey: "chair.office" })).toEqual({
      ok: false,
      code: "seat_set_item_invalid",
    });
    expect(nextSeatSet(std, { mode: "desk", chairKey: null }).ok).toBe(true);
  });

  it("new keys must fit their role; unchanged keys are not rechecked", () => {
    expect(nextSeatSet(std, { deskKey: "chair.office" })).toEqual({
      ok: false,
      code: "seat_set_item_invalid",
    });
    expect(nextSeatSet(std, { chairKey: "desk.single" })).toEqual({
      ok: false,
      code: "seat_set_item_invalid",
    });
    expect(nextSeatSet({ ...std, deskKey: "gone.item" }, { name: "x" }).ok).toBe(true);
  });

  it("hidden on a default set -> not_allowed; unhide ok", () => {
    const d = { ...std, isDefault: true };
    expect(nextSeatSet(d, { hidden: true })).toEqual({ ok: false, code: "not_allowed" });
    expect(nextSeatSet(d, { hidden: false }).ok).toBe(true);
    expect(nextSeatSet(std, { hidden: true }).ok).toBe(true);
  });
});

describe("seatSetItemOk", () => {
  it("checks library group and footprint", () => {
    expect(seatSetItemOk("desk", "desk.single")).toBe(true);
    expect(seatSetItemOk("chair", "chair.office")).toBe(true);
    expect(seatSetItemOk("desk", "chair.office")).toBe(false);
    expect(seatSetItemOk("chair", "desk.single")).toBe(false);
    expect(seatSetItemOk("desk", "plant.large")).toBe(false);
    expect(seatSetItemOk("chair", "nope.nothing")).toBe(false);
  });
});

describe("mayBreakSeats", () => {
  it("true for mode and desk change; false for name, chair swap, hidden", () => {
    expect(mayBreakSeats(std, { ...std, mode: "desk", chairKey: null })).toBe(true);
    expect(mayBreakSeats(std, { ...std, deskKey: "desk.other" })).toBe(true);
    expect(mayBreakSeats(std, { ...std, name: "x", chairKey: "chair.x", hidden: true })).toBe(
      false,
    );
  });
});

describe("seatSetItemOk and custom keys", () => {
  it("SS1 a custom key is never a desk or chair (OQ-112)", () => {
    expect(seatSetItemOk("desk", "custom.1")).toBe(false);
    expect(seatSetItemOk("chair", "custom.1")).toBe(false);
  });
});
