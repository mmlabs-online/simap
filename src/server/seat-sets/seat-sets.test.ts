import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SEAT_SET_LIMITS, SEAT_SET_MODES } from "@/lib/seat-sets/types";
import { newOrg } from "@/test/db/fixtures";
import { listSeatSets } from "./seat-sets";

describe("listSeatSets", () => {
  it("filters by org_id = $1, binds the scope org, orders default first and limits", async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const o = newOrg();
    await listSeatSets({ query }, o.scope);
    const [sql, values] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/where org_id = \$1/);
    expect(sql).toMatch(/order by is_default desc/);
    expect(sql).toContain(`limit ${SEAT_SET_LIMITS.list}`);
    expect(values).toEqual([o.orgId]);
  });

  it("maps a row to the DTO", async () => {
    const row = {
      id: "i",
      name: "Chairs",
      mode: "chair",
      desk_key: null,
      chair_key: "chair.office",
      hidden: true,
      is_default: false,
    };
    const r = await listSeatSets({ query: async () => ({ rows: [row] }) }, newOrg().scope);
    expect(r.value.sets).toEqual([
      {
        id: "i",
        name: "Chairs",
        mode: "chair",
        deskKey: null,
        chairKey: "chair.office",
        hidden: true,
        isDefault: false,
      },
    ]);
  });
});

describe("seat_sets migration sync", () => {
  const sql = readFileSync(
    path.resolve(process.cwd(), "db/migrations/20261203120000_seat_sets.sql"),
    "utf8",
  );
  it("mode list and name length equal the TS constants", () => {
    const m = /check \(mode in \(([^)]*)\)\)/.exec(sql)!;
    const modes = [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect(modes).toEqual([...SEAT_SET_MODES]);
    expect(sql).toContain(`char_length(name) <= ${SEAT_SET_LIMITS.name}`);
  });
});
