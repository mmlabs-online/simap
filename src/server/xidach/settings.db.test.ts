import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addRoom, assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { listXidachTables, readXidachSettingsView, saveXidachSettings } from "./settings";

// SIM-282: the xì dách settings service against a real database.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const ACTOR = "11111111-1111-4111-8111-111111111111";

type Org = ReturnType<typeof newOrg>;
const setup = async (points = true) => {
  const o = newOrg();
  await enablePoints(pool, o.orgId, points);
  return o;
};
const save = (o: Org, enabled: boolean) => saveXidachSettings(pool, o.scope, ACTOR, enabled, true);
const row = async (orgId: string) =>
  (await pool.query("select * from xidach_settings where org_id = $1", [orgId])).rows[0];
const seedOn = (orgId: string) =>
  pool.query("insert into xidach_settings (org_id, enabled, updated_by) values ($1, true, $2)", [
    orgId,
    ACTOR,
  ]);
const audits = async (orgId: string) =>
  (
    await pool.query(
      "select action, entity, entity_id, actor_sub, meta from audit_log where org_id = $1 and action = 'xidach.settings_update' order by created_at",
      [orgId],
    )
  ).rows;

async function roomWith(o: Org, code: string, key: string, count = 1) {
  const roomId = await addRoom(pool, o.orgId, code);
  await pool.query("select map_items_seed($1)", [o.orgId]);
  for (let i = 0; i < count; i++) {
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, $3, 0, 0, $4)`,
      [o.orgId, roomId, i * 4, key],
    );
  }
  return roomId;
}

const OFF = { enabled: false, pointsOn: false, eventRunning: false, tables: [] };

describe("defaults (db)", () => {
  it("no row: off, pointsOn false, no event, no tables", async () => {
    const o = newOrg();
    expect(await readXidachSettingsView(pool, o.scope, "admin")).toEqual(OFF);
  });
});

describe("not available (db)", () => {
  it("turning on is refused with points on and off, nothing written", async () => {
    for (const points of [true, false]) {
      const o = await setup(points);
      expect(await saveXidachSettings(pool, o.scope, ACTOR, true, false)).toEqual({
        ok: false,
        code: "not_allowed",
      });
      expect(await row(o.orgId)).toBeUndefined();
      expect(await audits(o.orgId)).toHaveLength(0);
    }
  });

  it("a game already on can be turned off, with one audit row", async () => {
    const o = await setup();
    await seedOn(o.orgId);
    expect(await saveXidachSettings(pool, o.scope, ACTOR, false, false)).toEqual({ ok: true });
    expect((await row(o.orgId)).enabled).toBe(false);
    expect(await audits(o.orgId)).toHaveLength(1);
  });
});

describe("the default flag (db)", () => {
  it("turning on works with one audit row, and gives points_off with cookies off", async () => {
    const o = await setup();
    expect(await saveXidachSettings(pool, o.scope, ACTOR, true)).toEqual({ ok: true });
    expect((await row(o.orgId)).enabled).toBe(true);
    expect(await audits(o.orgId)).toHaveLength(1);

    const off = await setup(false);
    expect(await saveXidachSettings(pool, off.scope, ACTOR, true)).toEqual({
      ok: false,
      code: "points_off",
    });
    expect(await row(off.orgId)).toBeUndefined();
  });
});

describe("save and audit (db)", () => {
  it("on then off audits old and new; no change writes nothing", async () => {
    const o = await setup();
    expect(await save(o, false)).toEqual({ ok: true });
    expect(await row(o.orgId)).toBeUndefined();

    expect(await save(o, true)).toEqual({ ok: true });
    expect(await row(o.orgId)).toMatchObject({ enabled: true, updated_by: ACTOR });
    const before = await row(o.orgId);
    expect(await save(o, true)).toEqual({ ok: true });
    expect(await row(o.orgId)).toEqual(before);
    expect(await audits(o.orgId)).toEqual([
      {
        action: "xidach.settings_update",
        entity: "xidach_settings",
        entity_id: null,
        actor_sub: ACTOR,
        meta: { changed: { enabled: { old: false, new: true } } },
      },
    ]);

    expect(await save(o, false)).toEqual({ ok: true });
    const after = await audits(o.orgId);
    expect(after).toHaveLength(2);
    expect(after[1].meta).toEqual({ changed: { enabled: { old: true, new: false } } });
  });
});

describe("points off (db)", () => {
  it("turning on is refused and nothing is written; turning off is allowed", async () => {
    const o = await setup(false);
    expect(await save(o, true)).toEqual({ ok: false, code: "points_off" });
    expect(await row(o.orgId)).toBeUndefined();
    expect(await audits(o.orgId)).toHaveLength(0);
    await seedOn(o.orgId);
    expect(await save(o, false)).toEqual({ ok: true });
    expect((await row(o.orgId)).enabled).toBe(false);
  });
});

describe("two saves in parallel (db)", () => {
  it("the second waits for the first; both ask for on and there is one audit row", async () => {
    const o = await setup();
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.xidach_settings:' || $1::uuid::text, 0))",
        [o.orgId],
      );
      let done = false;
      const second = save(o, true).then((r) => {
        done = true;
        return r;
      });
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      expect(done).toBe(false);
      await c.query(
        "insert into xidach_settings (org_id, enabled, updated_by) values ($1, true, $2)",
        [o.orgId, randomUUID()],
      );
      await c.query("commit");
      expect(await second).toEqual({ ok: true });
      // The first save here is raw SQL (no audit), so the second, seeing "on", must add none.
      expect(await audits(o.orgId)).toHaveLength(0);
    } finally {
      c.release();
    }
    const p = await setup();
    expect(await Promise.all([save(p, true), save(p, true)])).toEqual([{ ok: true }, { ok: true }]);
    expect(await audits(p.orgId)).toHaveLength(1);
  });
});

describe("tables (db)", () => {
  it("ordered by code, listed once; a disabled room flagged and hidden from a User; an arena room absent", async () => {
    const o = newOrg();
    await roomWith(o, "C401", "table.xidach", 2);
    const disabled = await roomWith(o, "C210", "table.xidach");
    await roomWith(o, "C302", "arena.pet");
    await pool.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [
      disabled,
    ]);
    const enabled = { roomCode: "C401", roomName: "Room C401", roomDisabled: false, small: true };
    const all = [
      { roomCode: "C210", roomName: "Room C210", roomDisabled: true, small: true },
      enabled,
    ];
    expect(await listXidachTables(pool, o.scope, "admin")).toEqual(all);
    expect(await listXidachTables(pool, o.scope, "manager")).toEqual(all);
    expect(await listXidachTables(pool, o.scope, "user")).toEqual([enabled]);
    expect((await readXidachSettingsView(pool, o.scope, "user")).tables).toEqual([enabled]);
  });
});

describe("tables, old and large (SIM-302, db)", () => {
  it("`small` marks the rooms with the old table; a room is listed once", async () => {
    const o = newOrg();
    await roomWith(o, "C302", "table.xidach");
    await roomWith(o, "C401", "table.xidach.large");
    // A room with both, stored before the limit counted them together.
    const both = await roomWith(o, "C501", "table.xidach");
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 4, 0, 0, 'table.xidach.large')`,
      [o.orgId, both],
    );
    const tables = await listXidachTables(pool, o.scope, "admin");
    expect(tables.map((t) => [t.roomCode, t.small])).toEqual([
      ["C302", true],
      ["C401", false],
      ["C501", true],
    ]);
  });
});

describe("event (db)", () => {
  it("a stored event ranking gives eventRunning, with points on or off", async () => {
    for (const points of [true, false]) {
      const o = await setup(points);
      await pool.query("update points_settings set event_ranking_on = true where org_id = $1", [
        o.orgId,
      ]);
      expect((await readXidachSettingsView(pool, o.scope, "user")).eventRunning).toBe(true);
    }
  });
});

describe("org scope (db)", () => {
  it("another org's row, tables and audit rows never appear and never change", async () => {
    const other = await setup();
    await save(other, true);
    await roomWith(other, "C302", "table.xidach");
    const before = await row(other.orgId);

    const o = await setup();
    expect(await readXidachSettingsView(pool, o.scope, "admin")).toEqual({
      ...OFF,
      pointsOn: true,
    });
    await save(o, true);
    await save(o, false);
    expect(await row(other.orgId)).toEqual(before);
    expect(await audits(other.orgId)).toHaveLength(1);
  });
});
