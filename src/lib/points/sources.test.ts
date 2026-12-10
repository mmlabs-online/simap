import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EARNING_SOURCES, POINTS_SOURCES } from "./sources";

describe("points sources", () => {
  it("POINTS_SOURCES equals the list in points_ledger_source_check", () => {
    const sql = readFileSync("db/migrations/20261211110000_points_checkin_rule.sql", "utf8");
    const m = /points_ledger_source_check check \(source in \(([^)]*)\)/.exec(sql);
    expect(m).not.toBeNull();
    const listed = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(listed).toEqual([...POINTS_SOURCES]);
  });

  it("EARNING_SOURCES is every source except purchase", () => {
    expect(EARNING_SOURCES).toEqual(POINTS_SOURCES.filter((s) => s !== "purchase"));
    expect(EARNING_SOURCES).not.toContain("purchase");
    expect(EARNING_SOURCES).toContain("reversal");
  });
});
