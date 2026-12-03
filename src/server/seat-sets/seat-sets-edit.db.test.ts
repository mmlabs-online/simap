import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SeatSetCreateValue } from "@/lib/seat-sets/types";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { createSeatSet, updateSeatSet } from "./edit";
import { listSeatSets } from "./seat-sets";

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg>;

const SUB = randomUUID();
const run = (sql: string, values: unknown[] = []) => pool.query(sql, values);
const one = async (sql: string, values: unknown[] = []) => (await run(sql, values)).rows[0];

async function seeded(): Promise<Org> {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
}
const full = (name: string, over: Partial<SeatSetCreateValue> = {}): SeatSetCreateValue => ({
  name,
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  ...over,
});
const create = (o: Org, v: SeatSetCreateValue) => createSeatSet(pool, o.scope, SUB, v);
const upd = (o: Org, id: string, p: Parameters<typeof updateSeatSet>[4]) =>
  updateSeatSet(pool, o.scope, SUB, id, p);
function ok<T>(r: { ok: true; value: T } | { ok: false }): T {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value;
}
const audits = (o: Org) =>
  run(
    "select action, entity, entity_id, meta from audit_log where org_id = $1 order by created_at",
    [o.orgId],
  ).then((r) => r.rows);
const defaultId = async (o: Org): Promise<string> =>
  (await one("select id from seat_sets where org_id = $1 and is_default", [o.orgId])).id;
const rowOf = (id: string) => one("select * from seat_sets where id = $1", [id]);
const seatIn = async (o: Org, code: string, setId: string | null, unplaced = false) => {
  const room = await addRoom(pool, o.orgId, code);
  const seat = await addSeat(pool, o.orgId, room, code, 1);
  await run("update seats set seat_set_id = $2 where id = $1", [seat, setId]);
  return { room, seat, unplaced };
};

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("seat set edits (db)", () => {
  it("create desk_chair, desk-only, chair-only -> DTOs, isDefault false, one audit row each", async () => {
    const o = await seeded();
    const a = ok(await create(o, full("A")));
    const b = ok(await create(o, full("B", { mode: "desk", chairKey: null })));
    const c = ok(await create(o, full("C", { mode: "chair", deskKey: null, hidden: true })));
    expect([a.isDefault, b.isDefault, c.isDefault]).toEqual([false, false, false]);
    expect(b).toMatchObject({ mode: "desk", deskKey: "desk.single", chairKey: null });
    expect(c).toMatchObject({ mode: "chair", deskKey: null, hidden: true });
    const log = (await audits(o)).filter((r) => r.action === "seat_set.create");
    expect(log.map((r) => r.entity_id)).toEqual([a.id, b.id, c.id]);
    const names = (await listSeatSets(pool, o.scope)).value.sets.map((s) => s.name);
    expect(names).toEqual(["Standard", "A", "B", "C"]);
  });

  it("name taken on create and rename; renaming to own name in other case is fine", async () => {
    const o = await seeded();
    expect(await create(o, full("  standard "))).toMatchObject({
      status: 409,
      code: "seat_set_name_taken",
    });
    expect(await create(o, full("STANDARD"))).toMatchObject({ code: "seat_set_name_taken" });
    const a = ok(await create(o, full("Alpha")));
    expect(await upd(o, a.id, { name: "standard" })).toMatchObject({ code: "seat_set_name_taken" });
    expect(ok(await upd(o, a.id, { name: "ALPHA" })).name).toBe("ALPHA");
    expect(await create(newOrg(), full("x"))).toBeTruthy();
  });

  it("missing item -> 422 required; wrong group/size/unknown/other-org-only key -> 422 invalid", async () => {
    const o = await seeded();
    expect(await create(o, full("N", { chairKey: null }))).toMatchObject({
      status: 422,
      code: "seat_set_item_required",
    });
    for (const deskKey of ["chair.office", "plant.large", "nope.nothing"]) {
      expect(await create(o, full("N", { deskKey }))).toMatchObject({
        status: 422,
        code: "seat_set_item_invalid",
      });
    }
    expect(await create(o, full("N", { chairKey: "desk.single" }))).toMatchObject({
      code: "seat_set_item_invalid",
    });
    expect((await listSeatSets(pool, o.scope)).value.sets).toHaveLength(1);
  });

  it("used set (2 rooms, one seat unplaced): mode change -> 409 rooms 2; row unchanged, no audit", async () => {
    const o = await seeded();
    const s = ok(await create(o, full("Used")));
    await seatIn(o, "R1", s.id);
    const r2 = await seatIn(o, "R2", s.id);
    await run(
      "insert into seats (org_id, room_id, seq, code, seat_set_id) values ($1,$2,2,'R2-02',$3)",
      [o.orgId, r2.room, s.id],
    );
    expect(await upd(o, s.id, { mode: "desk" })).toEqual({
      ok: false,
      status: 409,
      code: "item_in_use",
      rooms: 2,
    });
    expect(await upd(o, s.id, { mode: "chair" })).toMatchObject({
      code: "item_in_use",
      rooms: 2,
    });
    expect(await rowOf(s.id)).toMatchObject({ mode: "desk_chair", desk_key: "desk.single" });
    expect((await audits(o)).filter((r) => r.action === "seat_set.update")).toEqual([]);
  });

  it("used set: rename, chair swap, hide, show -> 200, one update audit row each", async () => {
    const o = await seeded();
    const s = ok(await create(o, full("Used")));
    await seatIn(o, "R1", s.id);
    expect(ok(await upd(o, s.id, { name: "Used 2" })).name).toBe("Used 2");
    expect(ok(await upd(o, s.id, { chairKey: "chair.office" })).chairKey).toBe("chair.office");
    expect(ok(await upd(o, s.id, { hidden: true })).hidden).toBe(true);
    expect(ok(await upd(o, s.id, { hidden: false })).hidden).toBe(false);
    const log = (await audits(o)).filter((r) => r.action === "seat_set.update");
    expect(log).toHaveLength(3);
    expect(log[0]!.meta).toMatchObject({
      fields: ["name"],
      name: { from: "Used", to: "Used 2" },
    });
    expect(log[0]!.entity_id).toBe(s.id);
  });

  it("unused set: mode desk_chair -> chair clears deskKey; then desk needs deskKey", async () => {
    const o = await seeded();
    const s = ok(await create(o, full("U")));
    expect(ok(await upd(o, s.id, { mode: "chair" }))).toMatchObject({
      deskKey: null,
      chairKey: "chair.office",
    });
    expect(await upd(o, s.id, { mode: "desk" })).toMatchObject({ code: "seat_set_item_required" });
    expect(ok(await upd(o, s.id, { mode: "desk", deskKey: "desk.single" }))).toMatchObject({
      mode: "desk",
      chairKey: null,
    });
  });

  it("default Standard: hide -> 422 not_allowed, rename ok; seats with no set count as using it", async () => {
    const o = await seeded();
    const id = await defaultId(o);
    expect(await upd(o, id, { hidden: true })).toMatchObject({ status: 422, code: "not_allowed" });
    expect(ok(await upd(o, id, { name: "Standard desk" })).isDefault).toBe(true);
    expect((await audits(o)).filter((r) => r.action === "seat_set.update")).toHaveLength(1);
    const room = await addRoom(pool, o.orgId, "R1");
    const seat = await addSeat(pool, o.orgId, room, "R1", 1);
    await run("update seats set seat_set_id = null where id = $1", [seat]);
    expect(await upd(o, id, { mode: "desk" })).toMatchObject({ code: "item_in_use", rooms: 1 });
  });

  it("id of another org -> 404, its row unchanged; list is own org only", async () => {
    const a = await seeded();
    const b = await seeded();
    const idB = await defaultId(b);
    expect(await upd(a, idB, { name: "Hijack" })).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect((await rowOf(idB)).name).toBe("Standard");
    const sets = (await listSeatSets(pool, a.scope)).value.sets;
    expect(sets.map((s) => s.id)).not.toContain(idB);
    expect(await upd(a, randomUUID(), { name: "x" })).toMatchObject({ status: 404 });
  });

  it("create when the org has 200 sets -> 409 seat_set_limit", async () => {
    const o = await seeded();
    await run(
      `insert into seat_sets (org_id, name, mode, desk_key, chair_key)
       select $1, 'S' || g, 'desk_chair', 'desk.single', 'chair.office' from generate_series(1, 199) g`,
      [o.orgId],
    );
    expect(await create(o, full("Over"))).toMatchObject({ status: 409, code: "seat_set_limit" });
  });
});
