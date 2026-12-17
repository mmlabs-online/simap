import { describe, expect, it } from "vitest";
import type { MemberDto } from "@/lib/members/types";
import {
  EMPTY_SELECTION,
  atCap,
  headerState,
  hiddenCount,
  isSelectable,
  reconcile,
  toggleLoaded,
  toggleOne,
} from "./member-selection";

const mk = (id: string, over: Partial<MemberDto> = {}): MemberDto => ({
  id,
  displayName: `Member ${id}`,
  email: null,
  employeeCode: null,
  group: null,
  status: "active",
  leftOrgAt: null,
  removalPending: false,
  isAdmin: false,
  hasPhoto: false,
  photoVersion: 0,
  seatCount: 0,
  deviceCount: 0,
  seats: [],
  devices: [],
  ...over,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => mk(`m${i}`));

describe("isSelectable", () => {
  it("allows active members and refuses the rest and the self row", () => {
    expect(isSelectable(mk("a"), "me")).toBe(true);
    expect(isSelectable(mk("a", { status: "deactivated" }), "me")).toBe(false);
    expect(isSelectable(mk("a", { leftOrgAt: "2026-01-01T00:00:00Z" }), "me")).toBe(false);
    expect(isSelectable(mk("a", { removalPending: true }), "me")).toBe(false);
    expect(isSelectable(mk("me"), "me")).toBe(false);
    expect(isSelectable(mk("me"), null)).toBe(true);
  });
});

describe("toggleOne", () => {
  it("ticks, unticks and keeps the name snapshot", () => {
    const lan = mk("a", { displayName: "Nguyễn Thị Lan" });
    const on = toggleOne(EMPTY_SELECTION, lan, "me");
    expect(on.ids.get("a")).toBe("Nguyễn Thị Lan");
    expect(toggleOne(on, lan, "me").ids.size).toBe(0);
  });
  it("ignores self and non-selectable rows", () => {
    expect(toggleOne(EMPTY_SELECTION, mk("me"), "me")).toBe(EMPTY_SELECTION);
    expect(toggleOne(EMPTY_SELECTION, mk("a", { status: "deactivated" }), "me")).toBe(
      EMPTY_SELECTION,
    );
  });
  it("refuses to add at 1,000 ticks but still unticks", () => {
    const items = many(1001);
    let sel = EMPTY_SELECTION;
    for (const m of items.slice(0, 1000)) sel = toggleOne(sel, m, null);
    expect(atCap(sel)).toBe(true);
    expect(toggleOne(sel, items[1000], null)).toBe(sel);
    expect(toggleOne(sel, items[0], null).ids.size).toBe(999);
  });
});

describe("headerState and toggleLoaded", () => {
  const items = [mk("a"), mk("b"), mk("me"), mk("d", { status: "deactivated" })];
  it("counts only loaded selectable rows", () => {
    expect(headerState(EMPTY_SELECTION, items, "me")).toBe("none");
    const one = toggleOne(EMPTY_SELECTION, items[0], "me");
    expect(headerState(one, items, "me")).toBe("some");
    const all = toggleLoaded(one, items, "me");
    expect([...all.ids.keys()]).toEqual(["a", "b"]);
    expect(headerState(all, items, "me")).toBe("all");
  });
  it("unticks the loaded rows from all but keeps other ticks", () => {
    const other = toggleOne(EMPTY_SELECTION, mk("z"), "me");
    const all = toggleLoaded(other, items, "me");
    expect([...toggleLoaded(all, items, "me").ids.keys()]).toEqual(["z"]);
  });
  it("never exceeds 1,000", () => {
    expect(toggleLoaded(EMPTY_SELECTION, many(1200), null).ids.size).toBe(1000);
  });
  it("an empty or all-unselectable list changes nothing", () => {
    expect(toggleLoaded(EMPTY_SELECTION, [], "me")).toBe(EMPTY_SELECTION);
    expect(toggleLoaded(EMPTY_SELECTION, [mk("me")], "me")).toBe(EMPTY_SELECTION);
    expect(headerState(EMPTY_SELECTION, [mk("me")], "me")).toBe("none");
  });
});

describe("reconcile and hiddenCount", () => {
  const sel = toggleLoaded(EMPTY_SELECTION, [mk("a"), mk("b")], null);
  it("keeps every tick when the query changed", () => {
    expect(reconcile(sel, [mk("c")], null, true)).toBe(sel);
  });
  it("on a same-query reload drops ids not loaded or no longer selectable", () => {
    const next = reconcile(
      sel,
      [mk("a", { status: "deactivated" }), mk("b"), mk("c")],
      null,
      false,
    );
    expect([...next.ids.keys()]).toEqual(["b"]);
  });
  it("counts ticks not in the list", () => {
    expect(hiddenCount(sel, [mk("a")])).toBe(1);
    expect(hiddenCount(sel, [mk("a"), mk("b")])).toBe(0);
  });
});
