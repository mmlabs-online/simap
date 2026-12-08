import { describe, expect, it } from "vitest";
import type { LoungeState } from "@/lib/music/lounge";
import { createLoungeStore } from "./lounge-store";

const s: LoungeState = { workDate: "2026-12-08", headStartedAtMs: 1, items: [] };

describe("lounge store", () => {
  it("sets, gets and deletes", () => {
    const st = createLoungeStore();
    st.set("o1", "r1", s);
    expect(st.get("o1", "r1")).toBe(s);
    expect(st.delete("o1", "r1")).toBe(s);
    expect(st.get("o1", "r1")).toBeUndefined();
    expect(st.delete("o1", "r1")).toBeUndefined();
  });

  it("setting undefined deletes the key", () => {
    const st = createLoungeStore();
    st.set("o1", "r1", s);
    st.set("o1", "r1", undefined);
    expect(st.size()).toBe(0);
  });

  it("roomsOfOrg returns only that org's rooms", () => {
    const st = createLoungeStore();
    st.set("o1", "r1", s);
    st.set("o1", "r2", s);
    st.set("o2", "r3", s);
    st.set("o10", "r4", s);
    expect(st.roomsOfOrg("o1").sort()).toEqual(["r1", "r2"]);
    expect(st.roomsOfOrg("o2")).toEqual(["r3"]);
    expect(st.roomsOfOrg("o3")).toEqual([]);
  });
});
