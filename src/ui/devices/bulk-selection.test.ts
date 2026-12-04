import { describe, expect, it } from "vitest";
import {
  EMPTY_SELECTION,
  clear,
  filterChanged,
  headerState,
  prune,
  selectedIds,
  selectionReducer,
  toggle,
  toggleAll,
} from "./bulk-selection";

const sel = (...ids: string[]) => ({ ids: new Set(ids) });

describe("bulk-selection", () => {
  it("toggle adds then removes an id", () => {
    const a = selectionReducer(EMPTY_SELECTION, toggle("a"));
    expect([...a.ids]).toEqual(["a"]);
    expect(selectionReducer(a, toggle("a")).ids.size).toBe(0);
  });

  it("toggleAll selects every visible id; toggleAll again (all selected) clears", () => {
    const all = selectionReducer(EMPTY_SELECTION, toggleAll(["a", "b"]));
    expect([...all.ids]).toEqual(["a", "b"]);
    expect(selectionReducer(all, toggleAll(["a", "b"])).ids.size).toBe(0);
  });

  it("toggleAll from a partial selection selects all", () => {
    expect([...selectionReducer(sel("a"), toggleAll(["a", "b", "c"])).ids]).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("filterChanged clears the selection", () => {
    expect(selectionReducer(sel("a"), filterChanged()).ids.size).toBe(0);
    expect(selectionReducer(sel("a"), clear()).ids.size).toBe(0);
  });

  it("prune drops ids no longer in the list and returns the same state object when nothing changed", () => {
    const s = sel("a", "b");
    expect(selectionReducer(s, prune(["a", "b", "c"]))).toBe(s);
    expect([...selectionReducer(s, prune(["b"])).ids]).toEqual(["b"]);
  });

  it("headerState: none / some / all; an empty list is none", () => {
    expect(headerState(new Set(), ["a"])).toBe("none");
    expect(headerState(new Set(["a"]), ["a", "b"])).toBe("some");
    expect(headerState(new Set(["a", "b"]), ["a", "b"])).toBe("all");
    expect(headerState(new Set(["a"]), [])).toBe("none");
  });

  it("selectedIds returns selected ids in list order and never an id that is not in the list", () => {
    expect(selectedIds(new Set(["c", "a", "zz"]), ["a", "b", "c"])).toEqual(["a", "c"]);
  });
});
