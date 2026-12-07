import { describe, expect, it } from "vitest";
import { apiCopy, apiErrorMessage } from "../copy/api";
import { mapItemsCopy } from "../copy/mapItems";
import {
  formFromSet,
  hiddenToggle,
  itemLabel,
  newSeatSetForm,
  seatSetErrorMessage,
  seatSetOptions,
  settleSeatSet,
  submitPlan,
  usesChair,
  usesDesk,
  withMode,
} from "./seat-sets-state";
import { dto, seatSet } from "./test-items";

const copy = mapItemsCopy.seatSets;
const items = () => [
  dto("desk.single", { group: "Alpha" }),
  dto("chair.office"),
  dto("plant.large"),
];

describe("seat-sets-state", () => {
  it("usesDesk / usesChair per mode", () => {
    expect([usesDesk("desk_chair"), usesChair("desk_chair")]).toEqual([true, true]);
    expect([usesDesk("desk"), usesChair("desk")]).toEqual([true, false]);
    expect([usesDesk("chair"), usesChair("chair")]).toEqual([false, true]);
  });

  it("seatSetOptions(chair) excludes chair.public (GAME-026)", () => {
    const all = [...items(), dto("chair.public")];
    expect(seatSetOptions(all, "chair", null).map((o) => o.key)).toEqual(["chair.office"]);
  });

  it("seatSetOptions offers only eligible items, even regrouped; hidden ones are labelled", () => {
    expect(seatSetOptions(items(), "desk", null)).toEqual([
      { key: "desk.single", label: items()[0].name },
    ]);
    expect(seatSetOptions(items(), "chair", null).map((o) => o.key)).toEqual(["chair.office"]);
    const hid = [dto("desk.single", { hidden: true })];
    expect(seatSetOptions(hid, "desk", null)[0].label).toBe(`${hid[0].name}${copy.hiddenSuffix}`);
  });

  it("seatSetOptions keeps the current key when not eligible or unknown", () => {
    expect(seatSetOptions(items(), "desk", "plant.large").map((o) => o.key)).toEqual([
      "desk.single",
      "plant.large",
    ]);
    expect(seatSetOptions([], "desk", "gone")).toEqual([{ key: "gone", label: "gone" }]);
  });

  it("newSeatSetForm pre-selects the default set; else first eligible; else empty", () => {
    expect(newSeatSetForm([seatSet()], items())).toEqual({
      name: "",
      mode: "desk_chair",
      deskKey: "desk.single",
      chairKey: "chair.office",
    });
    expect(newSeatSetForm([], items()).chairKey).toBe("chair.office");
    expect(newSeatSetForm([], [])).toMatchObject({ deskKey: "", chairKey: "" });
  });

  it("formFromSet maps null keys to empty; withMode keeps the hidden value", () => {
    const f = formFromSet(seatSet({ mode: "desk", chairKey: null }));
    expect(f.chairKey).toBe("");
    expect(withMode({ ...f, chairKey: "c" }, "chair").chairKey).toBe("c");
  });

  const form = (over = {}) => ({ ...formFromSet(seatSet()), ...over });

  it("submitPlan create validates the name", () => {
    for (const name of ["", "   ", "x".repeat(61)]) {
      expect(submitPlan(null, form({ name }))).toMatchObject({ kind: "invalid", field: "name" });
    }
    expect(submitPlan(null, form({ name: "  Bàn   đứng " }))).toMatchObject({
      kind: "create",
      body: { name: "Bàn đứng" },
    });
    expect(submitPlan(null, form({ name: "đ".repeat(60) })).kind).toBe("create");
  });

  it("submitPlan create requires and nulls keys by mode", () => {
    expect(submitPlan(null, form({ name: "A", chairKey: "" }))).toMatchObject({
      kind: "invalid",
      field: "chairKey",
    });
    expect(submitPlan(null, form({ name: "A", deskKey: "" }))).toMatchObject({ field: "deskKey" });
    const desk = submitPlan(null, form({ name: "A", mode: "desk" }));
    expect(desk).toMatchObject({ body: { chairKey: null, deskKey: "desk.single", hidden: false } });
    const chair = submitPlan(null, form({ name: "A", mode: "chair" }));
    expect(chair).toMatchObject({ body: { deskKey: null, chairKey: "chair.office" } });
  });

  it("submitPlan patch sends only changed fields", () => {
    const set = seatSet();
    expect(submitPlan(set, form())).toEqual({ kind: "noop" });
    expect(submitPlan(set, form({ name: "Other" }))).toEqual({
      kind: "patch",
      id: "set-1",
      body: { name: "Other" },
    });
    expect(submitPlan(set, form({ mode: "desk" }))).toEqual({
      kind: "patch",
      id: "set-1",
      body: { mode: "desk" },
    });
    expect(submitPlan(set, form({ chairKey: "chair.x" }))).toMatchObject({
      body: { chairKey: "chair.x" },
    });
    const deskSet = seatSet({ mode: "desk", chairKey: null });
    expect(submitPlan(deskSet, { ...formFromSet(deskSet), mode: "chair", chairKey: "c" })).toEqual({
      kind: "patch",
      id: "set-1",
      body: { mode: "chair", chairKey: "c" },
    });
  });

  it("seatSetErrorMessage maps codes", () => {
    expect(seatSetErrorMessage("item_in_use", 1)).toBe(copy.errors.inUse(1));
    expect(copy.errors.inUse(1)).toContain("1 room use");
    expect(copy.errors.inUse(3)).toContain("3 rooms use");
    expect(seatSetErrorMessage("item_in_use")).toBe(copy.errors.inUseNoCount);
    expect(seatSetErrorMessage("not_allowed")).toBe(copy.errors.defaultHidden);
    for (const c of ["seat_set_item_required", "seat_set_item_invalid", "seat_set_name_taken"]) {
      expect(seatSetErrorMessage(c)).toBe(apiErrorMessage(c));
    }
    expect(seatSetErrorMessage("zzz")).toBe(apiCopy.errors.internal);
  });

  it("settleSeatSet: ok and not_found are done; other is an error", () => {
    expect(settleSeatSet({ ok: true, value: 1 })).toEqual({ kind: "done" });
    expect(settleSeatSet({ ok: false, code: "not_found" })).toEqual({ kind: "done" });
    expect(settleSeatSet({ ok: false, code: "item_in_use", rooms: 3 })).toEqual({
      kind: "error",
      message: copy.errors.inUse(3),
    });
  });

  it("hiddenToggle: default null; others flip", () => {
    expect(hiddenToggle(seatSet())).toBeNull();
    expect(hiddenToggle(seatSet({ isDefault: false }))).toEqual({ hidden: true });
    expect(hiddenToggle(seatSet({ isDefault: false, hidden: true }))).toEqual({ hidden: false });
  });

  it("itemLabel: name, key fallback, null dash", () => {
    expect(itemLabel(items(), "desk.single")).toBe(items()[0].name);
    expect(itemLabel(items(), "zzz")).toBe("zzz");
    expect(itemLabel(items(), null)).toBe(copy.none);
  });
});
