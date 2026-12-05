import { describe, expect, it } from "vitest";
import type { DeviceDto } from "@/lib/devices/types";
import {
  EMPTY_SELECTION,
  headerState,
  toggleAll,
  toggleOne,
  visibleSelection,
} from "./device-selection";

const dev = (id: string) => ({ id }) as DeviceDto;
const items = [dev("a"), dev("b"), dev("c")];
const empty = EMPTY_SELECTION("all");
const vis = (s: typeof empty, f: "all" | "placed" = "all") => visibleSelection(s, f, items);

describe("device selection", () => {
  it("toggleOne adds then removes an id", () => {
    const s1 = toggleOne(empty, "all", vis(empty), "a");
    expect([...vis(s1)]).toEqual(["a"]);
    const s2 = toggleOne(s1, "all", vis(s1), "a");
    expect(vis(s2).size).toBe(0);
  });

  it("toggleAll from none or some selects every listed id; from all clears", () => {
    const all = toggleAll(empty, "all", vis(empty), items);
    expect([...vis(all)]).toEqual(["a", "b", "c"]);
    const some = toggleOne(empty, "all", vis(empty), "b");
    expect(vis(toggleAll(some, "all", vis(some), items)).size).toBe(3);
    expect(vis(toggleAll(all, "all", vis(all), items)).size).toBe(0);
  });

  it("toggleAll on an empty list is a no-op", () => {
    expect(toggleAll(empty, "all", new Set(), []).ids.size).toBe(0);
  });

  it("visibleSelection is empty when the state's filter differs from the current filter", () => {
    const all = toggleAll(empty, "all", vis(empty), items);
    expect(vis(all, "placed").size).toBe(0);
  });

  it("visibleSelection prunes ids no longer in the list", () => {
    const all = toggleAll(empty, "all", vis(empty), items);
    expect([...visibleSelection(all, "all", [dev("a"), dev("z")])]).toEqual(["a"]);
  });

  it("headerState none / some / all", () => {
    expect(headerState(new Set(), items)).toBe("none");
    expect(headerState(new Set(["a"]), items)).toBe("some");
    expect(headerState(new Set(["a", "b", "c"]), items)).toBe("all");
  });
});
