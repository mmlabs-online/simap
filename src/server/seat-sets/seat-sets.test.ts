import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { emptySetArt } from "@/lib/seat-sets/art";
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
    const query = async (text: string) => ({ rows: /seat_set_art/.test(text) ? [] : [row] });
    const r = await listSeatSets({ query }, newOrg().scope);
    expect(r.value.sets).toEqual([
      {
        id: "i",
        name: "Chairs",
        mode: "chair",
        deskKey: null,
        chairKey: "chair.office",
        hidden: true,
        isDefault: false,
        art: emptySetArt(),
      },
    ]);
  });

  it("attaches art from rows to its set; the art query is scoped by $1 and bound to the scope org; none without sets", async () => {
    const mk = (id: string) => ({
      id,
      name: id,
      mode: "desk_chair",
      desk_key: "desk.single",
      chair_key: "chair.office",
      hidden: false,
      is_default: false,
    });
    const o = newOrg();
    const query = vi.fn(async (text: string) =>
      /seat_set_art/.test(text)
        ? { rows: [{ seat_set_id: "a", role: "desk", dir: "n", file: "f", version: 2 }] }
        : { rows: [mk("a"), mk("b")] },
    );
    const r = await listSeatSets({ query }, o.scope);
    expect(r.value.sets[0]!.art!.desk.n).toEqual({ hasImage: true, imageVersion: 2 });
    expect(r.value.sets[1]!.art).toEqual(emptySetArt());
    const [sql, values] = query.mock.calls[1] as unknown as [string, unknown[]];
    expect(sql).toMatch(/where org_id = \$1 and seat_set_id = any\(\$2::uuid\[\]\)/);
    expect(values).toEqual([o.orgId, ["a", "b"]]);

    const none = vi.fn(async () => ({ rows: [] }));
    await listSeatSets({ query: none }, o.scope);
    expect(none).toHaveBeenCalledTimes(1);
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
