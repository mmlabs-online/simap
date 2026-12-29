import { describe, expect, it } from "vitest";
import { createHoldInput, eventTime } from "@/lib/tug/input";

function input() {
  const changes: [boolean, number][] = [];
  return { changes, held: createHoldInput((down, at) => changes.push([down, at])) };
}

describe("hold input", () => {
  it("is down while any source is down", () => {
    const i = input();
    i.held.set("space", true, 1);
    i.held.set("pointer:7", true, 2);
    i.held.set("space", false, 3);
    expect(i.changes).toEqual([[true, 1]]);
    i.held.set("pointer:7", false, 4);
    expect(i.changes).toEqual([
      [true, 1],
      [false, 4],
    ]);
  });

  it("ignores a repeated press and a release of what is not held", () => {
    const i = input();
    i.held.set("space", false, 1);
    i.held.set("space", true, 2);
    i.held.set("space", true, 3);
    expect(i.changes).toEqual([[true, 2]]);
  });

  it("releaseAll gives one release", () => {
    const i = input();
    i.held.releaseAll(1);
    i.held.set("space", true, 2);
    i.held.set("pointer:1", true, 3);
    i.held.releaseAll(4);
    i.held.releaseAll(5);
    i.held.set("pointer:1", false, 6);
    expect(i.changes).toEqual([
      [true, 2],
      [false, 4],
    ]);
  });
});

describe("event time", () => {
  it("takes a stamp of the last second", () => {
    expect(eventTime(4990, 5000)).toBe(4990);
    expect(eventTime(4000, 5000)).toBe(4000);
  });

  it.each([0, -1, 5001, 3999, 1_790_000_000_000, Number.NaN])("falls back to now for %s", (bad) => {
    expect(eventTime(bad, 5000)).toBe(5000);
  });
});
