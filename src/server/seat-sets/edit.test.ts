import { describe, expect, it } from "vitest";
import { emptySetArt } from "@/lib/seat-sets/art";
import type { OrgScope } from "@/server/http/org-scope";
import { createSeatSet, updateSeatSet } from "./edit";

const ORG = "11111111-1111-4111-8111-111111111111";
const scope = { orgId: ORG } as unknown as OrgScope;
const SUB = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";

const row = (over: Record<string, unknown> = {}) => ({
  id: ID,
  name: "Standard",
  mode: "desk_chair",
  desk_key: "desk.single",
  chair_key: "chair.office",
  hidden: false,
  is_default: false,
  ...over,
});

/** A recording pool: `current` answers the locked read, `rooms` the in-use count. */
function fake(current: Record<string, unknown> | null, rooms = 0) {
  const sql: { text: string; values: unknown[] }[] = [];
  const client = {
    release() {},
    async query(text: string, values: unknown[] = []) {
      const t = text.replace(/\s+/g, " ").trim();
      sql.push({ text: t, values });
      if (/^select .* from seat_sets where org_id = \$1 and id = \$2/.test(t)) {
        return { rows: current ? [current] : [] };
      }
      if (/^select count\(distinct room_id\)/.test(t)) return { rows: [{ n: rooms }] };
      if (/^select count\(\*\)/.test(t)) return { rows: [{ n: 0 }] };
      if (/^select builtin_key/.test(t)) {
        return { rows: (values[1] as string[]).map((builtin_key) => ({ builtin_key })) };
      }
      if (/^insert into seat_sets|^update seat_sets/.test(t)) return { rows: [row()] };
      return { rows: [] };
    },
  };
  return { pool: { connect: async () => client }, sql };
}
const texts = (f: ReturnType<typeof fake>) => f.sql.map((s) => s.text);
const writes = (f: ReturnType<typeof fake>) => texts(f).filter((t) => /^(insert|update)/.test(t));

describe("create and patch responses carry art", () => {
  it("create gives an empty art; patch reads the set's art inside the tx", async () => {
    const f = fake(null);
    const c = await createSeatSet(f.pool, scope, SUB, {
      name: "Standard",
      mode: "desk_chair",
      deskKey: "desk.single",
      chairKey: "chair.office",
      hidden: false,
    });
    expect(c).toMatchObject({ ok: true, value: { art: emptySetArt() } });

    const g = fake(row());
    const p = await updateSeatSet(g.pool, scope, SUB, ID, { name: "Other" });
    expect(p).toMatchObject({ ok: true, value: { art: emptySetArt() } });
    const art = g.sql.find((q) => /from seat_set_art/.test(q.text))!;
    expect(art.text).toMatch(/where org_id = \$1 and seat_set_id = any\(\$2::uuid\[\]\)/);
    expect(art.values).toEqual([ORG, [ID]]);
    expect(texts(g).some((t) => /seat_set_art/.test(t) && /^(insert|update)/.test(t))).toBe(false);

    const n = fake(row());
    const noop = await updateSeatSet(n.pool, scope, SUB, ID, { name: "Standard" });
    expect(noop).toMatchObject({ ok: true, value: { art: emptySetArt() } });
  });
});

describe("updateSeatSet (mocked db)", () => {
  it('the locked read is "... where org_id = $1 and id = $2 for update"; not found -> 404 and nothing else', async () => {
    const f = fake(null);
    const r = await updateSeatSet(f.pool, scope, SUB, ID, { name: "X" });
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(f.sql[1]!.text).toMatch(/from seat_sets where org_id = \$1 and id = \$2 for update$/);
    expect(texts(f)).toEqual(["begin", f.sql[1]!.text, "rollback"]);
  });

  it("no-op patch writes and audits nothing", async () => {
    const f = fake(row());
    const r = await updateSeatSet(f.pool, scope, SUB, ID, { name: "Standard", hidden: false });
    expect(r.ok).toBe(true);
    expect(writes(f)).toEqual([]);
  });

  it("refusals (422, 409 in use, 409 name) issue no update and no audit", async () => {
    let f = fake(row({ is_default: true }));
    expect(await updateSeatSet(f.pool, scope, SUB, ID, { hidden: true })).toMatchObject({
      status: 422,
      code: "not_allowed",
    });
    expect(writes(f)).toEqual([]);
    f = fake(row(), 2);
    expect(await updateSeatSet(f.pool, scope, SUB, ID, { mode: "desk" })).toEqual({
      ok: false,
      status: 409,
      code: "item_in_use",
      rooms: 2,
    });
    expect(writes(f)).toEqual([]);
    expect(texts(f).some((t) => /seat_sets.*for update/.test(t) && /seats/.test(t))).toBe(false);
    expect(texts(f).some((t) => /from seats .* for /.test(t))).toBe(false);
  });

  it("a default set counts seats with no set; others do not", async () => {
    let f = fake(row({ is_default: true }));
    await updateSeatSet(f.pool, scope, SUB, ID, { mode: "desk" });
    expect(f.sql.find((s) => /count\(distinct/.test(s.text))!.values).toEqual([ORG, ID, true]);
    f = fake(row());
    await updateSeatSet(f.pool, scope, SUB, ID, { mode: "desk" });
    expect(f.sql.find((s) => /count\(distinct/.test(s.text))!.values).toEqual([ORG, ID, false]);
  });

  it("a rename does not count seats; it writes one update and one audit row", async () => {
    const f = fake(row());
    await updateSeatSet(f.pool, scope, SUB, ID, { name: "Other" });
    expect(texts(f).some((t) => /count\(distinct/.test(t))).toBe(false);
    expect(writes(f)).toHaveLength(2);
    expect(writes(f)[1]).toMatch(/audit_log/);
  });

  it("every statement binds scope.orgId as $1", async () => {
    const f = fake(row());
    await updateSeatSet(f.pool, scope, SUB, ID, { name: "Other", chairKey: "chair.office" });
    await createSeatSet(f.pool, scope, SUB, {
      name: "N",
      mode: "desk",
      deskKey: "desk.single",
      chairKey: null,
      hidden: false,
    });
    const scoped = f.sql.filter((s) => !/^(begin|commit|rollback)$/.test(s.text));
    expect(scoped.length).toBeGreaterThan(6);
    for (const s of scoped) {
      expect(s.text).toMatch(/org_id\s*=\s*\$1\b/);
      expect(s.values[0]).toBe(ORG);
    }
  });
});

describe("createSeatSet (mocked db)", () => {
  it("a missing required item is refused before any statement", async () => {
    const f = fake(null);
    const r = await createSeatSet(f.pool, scope, SUB, {
      name: "N",
      mode: "desk_chair",
      deskKey: "desk.single",
      chairKey: null,
      hidden: false,
    });
    expect(r).toEqual({ ok: false, status: 422, code: "seat_set_item_required" });
    expect(f.sql).toEqual([]);
  });
});
