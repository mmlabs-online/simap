import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import type { TxClient, TxPool } from "@/server/db/tx";
import { loadAiRoomContext } from "@/server/layout-ai/context";
import { readLayoutRows } from "./layout";
import { saveRoomSize } from "./resize";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const SUB = randomUUID();
const run = (sql: string, v: unknown[] = []) => pool.query(sql, v);
const one = async (sql: string, v: unknown[] = []) => (await run(sql, v)).rows[0];

type Zone = { sprite: string; x: number; y: number; w: number; h: number };

/** A saved room (or an unsaved one when `grid` is null) with the org catalog seeded. */
async function room(grid: { w: number; h: number; version?: number } | null, floors?: Zone[]) {
  const o = newOrg();
  const roomId = await addRoom(pool, o.orgId, "C302");
  await run("select map_items_seed($1)", [o.orgId]);
  await run("select seat_sets_seed($1)", [o.orgId]);
  if (grid) {
    await run("update rooms set grid_w = $2, grid_h = $3, layout_version = $4 where id = $1", [
      roomId,
      grid.w,
      grid.h,
      grid.version ?? 3,
    ]);
  }
  if (floors) {
    await run("update rooms set floor_zones = $2::jsonb where id = $1", [
      roomId,
      JSON.stringify(floors),
    ]);
  }
  return { ...o, roomId };
}
const place = (seatId: string, key: string, x: number, y: number, r = 0) =>
  run(
    "update seats set tile_x = $2, tile_y = $3, tile_rotation = $4, sprite_key = $5 where id = $1",
    [seatId, x, y, r, key],
  );
const fixture = (orgId: string, roomId: string, key: string, x: number, y: number) =>
  run(
    `insert into layout_fixtures (org_id, room_id, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, $3, $4, 0, $5)`,
    [orgId, roomId, x, y, key],
  );
const state = (roomId: string) =>
  one("select grid_w, grid_h, layout_version, floor_zones, updated_at from rooms where id = $1", [
    roomId,
  ]);
const audits = async (orgId: string) =>
  (
    await run(
      "select entity, entity_id, meta from audit_log where org_id = $1 and action = 'room.layout_resize'",
      [orgId],
    )
  ).rows;
type R = Awaited<ReturnType<typeof room>>;
const put = (r: R, w: number, h: number, baseVersion: number) =>
  saveRoomSize(pool, r.scope, SUB, r.roomId, { w, h, baseVersion });

/** A room with a rotated seat, a chair-only seat and a 2x1 fixture. */
async function furnished() {
  const r = await room({ w: 20, h: 20, version: 3 });
  const a = await addSeat(pool, r.orgId, r.roomId, "C302", 1);
  await place(a, "desk.single", 4, 2, 90);
  const b = await addSeat(pool, r.orgId, r.roomId, "C302", 2);
  const set = await one(
    `insert into seat_sets (org_id, name, mode, desk_key, chair_key)
     values ($1, 'Chair only', 'chair', null, 'chair.office') returning id`,
    [r.orgId],
  );
  await run("update seats set seat_set_id = $2 where id = $1", [b, set.id]);
  await place(b, "chair.office", 9, 6, 0);
  await fixture(r.orgId, r.roomId, "table.coffee", 12, 10);
  return r;
}

describe("saveRoomSize (D116)", () => {
  it("grow: grid saved, version +1, one room.layout_resize audit row with meta {code, from, to, version}", async () => {
    const r = await room({ w: 10, h: 8, version: 3 });
    const out = await put(r, 14, 9, 3);
    expect(out).toEqual({ ok: true, value: { w: 14, h: 9, layoutVersion: 4, changed: true } });
    const s = await state(r.roomId);
    expect([s.grid_w, s.grid_h, s.layout_version]).toEqual([14, 9, 4]);
    const a = await audits(r.orgId);
    expect(a).toHaveLength(1);
    expect(a[0].entity).toBe("room");
    expect(a[0].entity_id).toBe(r.roomId);
    expect(a[0].meta).toEqual({ code: "C302", from: "10x8", to: "14x9", version: 4 });
  });

  it("shrink to exactly the minimum is accepted; one below in w, and separately in h, is refused with min", async () => {
    const r = await furnished();
    const ctx = (await loadAiRoomContext(pool, r.scope, SUB, r.roomId))!;
    const { w, h } = ctx.min;
    expect(w).toBeGreaterThan(1);
    expect(h).toBeGreaterThan(1);
    const before = await state(r.roomId);
    expect(await put(r, w - 1, 20, 3)).toEqual({
      ok: false,
      status: 409,
      code: "layout_out_of_bounds",
      min: { w, h },
    });
    expect(await put(r, 20, h - 1, 3)).toEqual({
      ok: false,
      status: 409,
      code: "layout_out_of_bounds",
      min: { w, h },
    });
    expect(await state(r.roomId)).toEqual(before);
    expect(await audits(r.orgId)).toHaveLength(0);
    expect(await put(r, w, h, 3)).toEqual({
      ok: true,
      value: { w, h, layoutVersion: 4, changed: true },
    });
  });

  it("min equals loadAiRoomContext(...).min for the same room", async () => {
    const r = await furnished();
    const ctx = (await loadAiRoomContext(pool, r.scope, SUB, r.roomId))!;
    const out = await put(r, 1, 1, 3);
    expect(out).toMatchObject({ ok: false, code: "layout_out_of_bounds", min: ctx.min });
  });

  it("stale baseVersion is layout_stale and writes nothing; a retry of a successful PUT is stale too", async () => {
    const r = await room({ w: 10, h: 8, version: 3 });
    const before = await state(r.roomId);
    expect(await put(r, 12, 8, 2)).toEqual({ ok: false, status: 409, code: "layout_stale" });
    expect(await state(r.roomId)).toEqual(before);
    expect(await audits(r.orgId)).toHaveLength(0);
    expect((await put(r, 12, 8, 3)).ok).toBe(true);
    expect(await put(r, 12, 8, 3)).toEqual({ ok: false, status: 409, code: "layout_stale" });
    expect(await audits(r.orgId)).toHaveLength(1);
  });

  it("same size: changed:false, version, updated_at and audit count unchanged", async () => {
    const r = await room({ w: 10, h: 8, version: 3 });
    const before = await state(r.roomId);
    expect(await put(r, 10, 8, 3)).toEqual({
      ok: true,
      value: { w: 10, h: 8, layoutVersion: 3, changed: false },
    });
    expect(await state(r.roomId)).toEqual(before);
    expect(await audits(r.orgId)).toHaveLength(0);
  });

  it("same size on a stored grid that reads as unsaved is not a no-op: refused, nothing written", async () => {
    const r = await room({ w: 100, h: 100, version: 3 });
    const before = await state(r.roomId);
    expect(await put(r, 100, 100, 3)).toMatchObject({
      ok: false,
      status: 409,
      code: "layout_out_of_bounds",
    });
    expect(await state(r.roomId)).toEqual(before);
  });

  it("floor_zones: full-room zone stretched, partial clipped, outside zone dropped", async () => {
    const r = await room({ w: 10, h: 8 }, [
      { sprite: "floor.wood", x: 0, y: 0, w: 10, h: 8 },
      { sprite: "floor.wood", x: 4, y: 4, w: 5, h: 4 },
      { sprite: "floor.wood", x: 8, y: 0, w: 2, h: 2 },
    ]);
    expect((await put(r, 6, 6, 3)).ok).toBe(true);
    expect((await state(r.roomId)).floor_zones).toEqual([
      { sprite: "floor.wood", x: 0, y: 0, w: 6, h: 6 },
      { sprite: "floor.wood", x: 4, y: 4, w: 2, h: 2 },
    ]);
    expect((await put(r, 9, 7, 4)).ok).toBe(true);
    expect((await state(r.roomId)).floor_zones[0]).toEqual({
      sprite: "floor.wood",
      x: 0,
      y: 0,
      w: 9,
      h: 7,
    });
  });

  it("floor cap exceeded after shrink: 409 without min, nothing written", async () => {
    // 400 + 4 x 100 = 800 cells at the cap of 2 x 20 x 20; the shrink stretches only the full zone.
    const corner = { sprite: "floor.wood", x: 0, y: 0, w: 10, h: 10 };
    const r = await room({ w: 20, h: 20 }, [
      { sprite: "floor.wood", x: 0, y: 0, w: 20, h: 20 },
      corner,
      corner,
      corner,
      corner,
    ]);
    const before = await state(r.roomId);
    const out = await put(r, 10, 10, 3);
    expect(out).toEqual({ ok: false, status: 409, code: "layout_out_of_bounds" });
    expect(out).not.toHaveProperty("min");
    expect(await state(r.roomId)).toEqual(before);
    expect(await audits(r.orgId)).toHaveLength(0);
  });

  it("unsaved room: grid saved at w x h, floor_zones unchanged, audit from null, then reads as saved", async () => {
    const r = await room(null);
    const zones = [{ sprite: "floor.wood", x: 0, y: 0, w: 3, h: 3 }];
    await run("update rooms set floor_zones = $2::jsonb where id = $1", [
      r.roomId,
      JSON.stringify(zones),
    ]);
    expect(await put(r, 12, 9, 0)).toEqual({
      ok: true,
      value: { w: 12, h: 9, layoutVersion: 1, changed: true },
    });
    expect((await state(r.roomId)).floor_zones).toEqual(zones);
    const a = await audits(r.orgId);
    expect(a[0].meta).toEqual({ code: "C302", from: null, to: "12x9", version: 1 });
    const c = await pool.connect();
    try {
      const read = await readLayoutRows(c, r.scope, SUB, r.roomId, "admin");
      expect(read?.saved).toBe(true);
      expect([read?.layout.w, read?.layout.h]).toEqual([12, 9]);
    } finally {
      c.release();
    }
  });

  it("another org's room and an unknown id are 404; nothing is written", async () => {
    const a = await room({ w: 10, h: 8 });
    const b = await room({ w: 10, h: 8 });
    const before = await state(b.roomId);
    const out = await saveRoomSize(pool, a.scope, SUB, b.roomId, { w: 12, h: 8, baseVersion: 3 });
    expect(out).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await state(b.roomId)).toEqual(before);
    expect(await audits(b.orgId)).toHaveLength(0);
    expect(
      await saveRoomSize(pool, a.scope, SUB, randomUUID(), { w: 12, h: 8, baseVersion: 3 }),
    ).toEqual({ ok: false, status: 404, code: "not_found" });
  });

  it("a failing audit insert rolls the room update back", async () => {
    const zones = [{ sprite: "floor.wood", x: 0, y: 0, w: 10, h: 8 }];
    const r = await room({ w: 10, h: 8 }, zones);
    const before = await state(r.roomId);
    const failing: TxPool = {
      async connect(): Promise<TxClient> {
        const c = await pool.connect();
        return {
          query: async (text, values) => {
            if (text.includes("insert into audit_log")) throw new Error("audit down");
            return c.query(text, values);
          },
          release: () => c.release(),
        };
      },
    };
    await expect(
      saveRoomSize(failing, r.scope, SUB, r.roomId, { w: 12, h: 9, baseVersion: 3 }),
    ).rejects.toThrow("audit down");
    expect(await state(r.roomId)).toEqual(before);
  });

  it("a held AI lease does not block the PUT", async () => {
    const r = await room({ w: 10, h: 8 });
    await run(
      `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, expires_at)
       values ($1, $2, $3, $4, now() + interval '5 minutes')`,
      [r.orgId, r.roomId, randomUUID(), SUB],
    );
    expect((await put(r, 11, 8, 3)).ok).toBe(true);
  });
});
