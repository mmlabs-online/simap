import { describe, expect, it } from "vitest";
import { loadPlanShown, PLAN_SHOWN_KEY, writePlanShown } from "./visibility";

const store = (value: string | null) => ({ getItem: () => value });
const boom = () => {
  throw new Error("blocked");
};

describe("plan image visibility", () => {
  it('default shown; "0" hidden; "1" shown; getItem throws → shown', () => {
    expect(loadPlanShown(() => store(null))).toBe(true);
    expect(loadPlanShown(() => store("0"))).toBe(false);
    expect(loadPlanShown(() => store("1"))).toBe(true);
    expect(loadPlanShown(boom)).toBe(true);
  });
  it('write stores "0"/"1" and swallows a throwing setItem', () => {
    const set: [string, string][] = [];
    const st = { setItem: (k: string, v: string) => void set.push([k, v]) };
    writePlanShown(() => st, false);
    writePlanShown(() => st, true);
    expect(set).toEqual([
      [PLAN_SHOWN_KEY, "0"],
      [PLAN_SHOWN_KEY, "1"],
    ]);
    expect(() => writePlanShown(boom, false)).not.toThrow();
    expect(() => writePlanShown(() => ({ setItem: boom }), false)).not.toThrow();
  });
});
