import { describe, expect, it } from "vitest";
import { mapWithLimit, sumCrossOrg, type CrossOrgOrgResult } from "./cross-org";

const ok = (id: string, name: string, n: number): CrossOrgOrgResult => ({
  id,
  name,
  status: "ok",
  earnedAllTime: n,
});

describe("sumCrossOrg", () => {
  it("sums earnedAllTime of the counted orgs", () => {
    const r = sumCrossOrg([ok("a", "A", 10), ok("b", "B", 32)]);
    expect(r.total).toBe(42);
    expect(r.counted.map((o) => o.id)).toEqual(["a", "b"]);
    expect(r.skipped).toEqual([]);
  });

  it("total is 0 and counted is empty when every org is skipped", () => {
    const r = sumCrossOrg([{ id: "a", name: "A", status: "failed" }]);
    expect(r).toEqual({
      total: 0,
      counted: [],
      skipped: [{ id: "a", name: "A", reason: "failed" }],
    });
  });

  it("skips points_off and failed orgs and names them", () => {
    const name = "Phòng Kỹ thuật".normalize("NFC");
    const r = sumCrossOrg([
      { id: "x", name, status: "points_off" },
      ok("a", "A", 5),
      { id: "y", name: "Y", status: "failed" },
    ]);
    expect(r.skipped).toEqual([
      { id: "x", name, reason: "points_off" },
      { id: "y", name: "Y", reason: "failed" },
    ]);
    expect(r.total).toBe(5);
  });

  it("a skipped org's earned value never adds to the total", () => {
    const skipped = { id: "x", name: "X", status: "points_off", earnedAllTime: 999 };
    expect(sumCrossOrg([skipped as unknown as CrossOrgOrgResult, ok("a", "A", 1)]).total).toBe(1);
  });
});

describe("mapWithLimit", () => {
  it("never runs more than N at once and keeps result order", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapWithLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5 * (8 - n)));
      running--;
      return n * 2;
    });
    expect(peak).toBe(3);
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
  });

  it("returns [] for no items", async () => {
    expect(await mapWithLimit([], 3, async (n: number) => n)).toEqual([]);
  });
});
