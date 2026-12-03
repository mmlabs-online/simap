import { describe, expect, it, vi } from "vitest";
import { runBulk, type BulkStep } from "./bulk";

describe("runBulk", () => {
  it("done and skip outcomes keep input order and sum to requested", async () => {
    const out: Record<string, BulkStep> = {
      a: { kind: "done" },
      b: { kind: "skip", code: "device_owned" },
      c: { kind: "done" },
    };
    const r = await runBulk(["a", "b", "c"], async (id) => out[id]!);
    expect(r.done).toEqual([{ id: "a" }, { id: "c" }]);
    expect(r.skipped).toEqual([{ id: "b", code: "device_owned" }]);
  });

  it("a stop outcome marks this and every remaining id skipped and calls step no more", async () => {
    const step = vi.fn(async (id: string): Promise<BulkStep> =>
      id === "b" ? { kind: "stop", code: "member_not_assignable" } : { kind: "done" },
    );
    const r = await runBulk(["a", "b", "c", "d"], step);
    expect(step).toHaveBeenCalledTimes(2);
    expect(r.done).toEqual([{ id: "a" }]);
    expect(r.skipped.map((s) => s.id)).toEqual(["b", "c", "d"]);
    expect(r.skipped.every((s) => s.code === "member_not_assignable")).toBe(true);
  });

  it("budget exceeded marks remaining ids busy without calling step", async () => {
    let t = 0;
    const step = vi.fn(async (): Promise<BulkStep> => {
      t += 600;
      return { kind: "done" };
    });
    const r = await runBulk(["a", "b", "c"], step, { budgetMs: 1000, now: () => t });
    expect(step).toHaveBeenCalledTimes(2);
    expect(r.done).toEqual([{ id: "a" }, { id: "b" }]);
    expect(r.skipped).toEqual([{ id: "c", code: "busy" }]);
  });
});
