import { describe, expect, it } from "vitest";
import { planEdit } from "./playlist";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);

describe("planEdit add", () => {
  it("appends a new id", () => {
    expect(planEdit(ids(3), { kind: "add", trackId: "new" })).toEqual({ kind: "add", position: 3 });
  });
  it("a present id is a no-op, also at 100", () => {
    expect(planEdit(ids(3), { kind: "add", trackId: "t1" })).toEqual({ kind: "noop" });
    expect(planEdit(ids(100), { kind: "add", trackId: "t5" })).toEqual({ kind: "noop" });
  });
  it("a new id at 100 is playlist_full; 99 still fits", () => {
    expect(planEdit(ids(100), { kind: "add", trackId: "new" })).toEqual({
      kind: "refuse",
      code: "playlist_full",
    });
    expect(planEdit(ids(99), { kind: "add", trackId: "new" })).toEqual({
      kind: "add",
      position: 99,
    });
  });
});

describe("planEdit remove", () => {
  it("a present id is removed; an absent id is a no-op, also on an empty list", () => {
    expect(planEdit(ids(2), { kind: "remove", trackId: "t1" })).toEqual({ kind: "remove" });
    expect(planEdit(ids(2), { kind: "remove", trackId: "x" })).toEqual({ kind: "noop" });
    expect(planEdit([], { kind: "remove", trackId: "x" })).toEqual({ kind: "noop" });
  });
});

describe("planEdit reorder", () => {
  it("the same order is a no-op, also [] on an empty list", () => {
    expect(planEdit(ids(3), { kind: "reorder", trackIds: ids(3) })).toEqual({ kind: "noop" });
    expect(planEdit([], { kind: "reorder", trackIds: [] })).toEqual({ kind: "noop" });
  });
  it("a permutation is written", () => {
    expect(planEdit(ids(3), { kind: "reorder", trackIds: ["t2", "t0", "t1"] })).toEqual({
      kind: "reorder",
      trackIds: ["t2", "t0", "t1"],
    });
  });
  it("a missing, extra, shorter or longer list is playlist_changed", () => {
    const changed = { kind: "refuse", code: "playlist_changed" };
    expect(planEdit(ids(3), { kind: "reorder", trackIds: ["t0", "t1", "x"] })).toEqual(changed);
    expect(planEdit(ids(3), { kind: "reorder", trackIds: ["t0", "t1"] })).toEqual(changed);
    expect(planEdit(ids(3), { kind: "reorder", trackIds: [...ids(3), "x"] })).toEqual(changed);
    expect(planEdit([], { kind: "reorder", trackIds: ["x"] })).toEqual(changed);
  });
});
