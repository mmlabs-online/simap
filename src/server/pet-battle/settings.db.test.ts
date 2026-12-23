import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PetBattleSettings } from "@/lib/pet-battle/settings";
import { addRoom, assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { listArenas, readPetBattleView, savePetBattleSettings } from "./settings";

// SIM-263: the pet battle settings service against a real database.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const PUT: PetBattleSettings = { enabled: true, maxStake: 30, dailyStakeCap: 60 };
const ACTOR = "11111111-1111-4111-8111-111111111111";

type Org = ReturnType<typeof newOrg>;
const setup = async (points = true) => {
  const o = newOrg();
  await enablePoints(pool, o.orgId, points);
  return o;
};
const save = (o: Org, put: Partial<PetBattleSettings> = {}) =>
  savePetBattleSettings(pool, o.scope, ACTOR, { ...PUT, ...put });
const row = async (orgId: string) =>
  (await pool.query("select * from pet_battle_settings where org_id = $1", [orgId])).rows[0];
const audits = async (orgId: string) =>
  (
    await pool.query(
      "select action, entity, entity_id, actor_sub, meta from audit_log where org_id = $1 and action = 'pet_battle.settings_update' order by created_at",
      [orgId],
    )
  ).rows;

async function fixture(o: Org, roomId: string, key: string, x = 0) {
  await pool.query("select map_items_seed($1)", [o.orgId]);
  await pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, $3, 0, 0, $4)`,
    [o.orgId, roomId, x, key],
  );
}
const roomWith = async (o: Org, code: string, key: string) => {
  const roomId = await addRoom(pool, o.orgId, code);
  await fixture(o, roomId, key);
  return roomId;
};

describe("readPetBattleView (db)", () => {
  it("no row: the defaults, pointsOn false, no arenas", async () => {
    const o = newOrg();
    expect(await readPetBattleView(pool, o.scope, "admin")).toEqual({
      settings: { enabled: false, maxStake: 20, dailyStakeCap: 50 },
      pointsOn: false,
      arenas: [],
    });
  });
});

describe("save and audit (db)", () => {
  it("audits old and new: the defaults first, then only the changed field; no change writes nothing", async () => {
    const o = await setup();
    expect(await save(o)).toEqual({ ok: true });
    expect(await row(o.orgId)).toMatchObject({
      enabled: true,
      max_stake: 30,
      daily_stake_cap: 60,
      updated_by: ACTOR,
    });
    expect(await audits(o.orgId)).toEqual([
      {
        action: "pet_battle.settings_update",
        entity: "pet_battle_settings",
        entity_id: null,
        actor_sub: ACTOR,
        meta: {
          changed: {
            enabled: { old: false, new: true },
            maxStake: { old: 20, new: 30 },
            dailyStakeCap: { old: 50, new: 60 },
          },
        },
      },
    ]);
    await save(o, { dailyStakeCap: 90 });
    const after = await audits(o.orgId);
    expect(after).toHaveLength(2);
    expect(after[1].meta).toEqual({ changed: { dailyStakeCap: { old: 60, new: 90 } } });

    const before = await row(o.orgId);
    expect(await save(o, { dailyStakeCap: 90 })).toEqual({ ok: true });
    expect(await row(o.orgId)).toEqual(before);
    expect(await audits(o.orgId)).toHaveLength(2);
  });

  it("saving the defaults with no row writes no row and no audit", async () => {
    const o = await setup();
    await save(o, { enabled: false, maxStake: 20, dailyStakeCap: 50 });
    expect(await row(o.orgId)).toBeUndefined();
    expect(await audits(o.orgId)).toHaveLength(0);
  });
});

describe("points off (db)", () => {
  it("turning battles on is refused and nothing is written", async () => {
    const o = await setup(false);
    expect(await save(o)).toEqual({ ok: false, code: "points_off" });
    expect(await row(o.orgId)).toBeUndefined();
    expect(await audits(o.orgId)).toHaveLength(0);
  });

  it("stored on: a new limit saves and stays on; turning off is allowed", async () => {
    const o = await setup();
    await save(o);
    await enablePoints(pool, o.orgId, false);
    expect(await save(o, { maxStake: 40 })).toEqual({ ok: true });
    expect(await row(o.orgId)).toMatchObject({ enabled: true, max_stake: 40 });
    expect(await save(o, { enabled: false, maxStake: 40 })).toEqual({ ok: true });
    expect((await row(o.orgId)).enabled).toBe(false);
  });
});

describe("two first saves in parallel (db)", () => {
  it("the second waits for the first and audits its values as old", async () => {
    const o = await setup();
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.pet_battle_settings:' || $1::uuid::text, 0))",
        [o.orgId],
      );
      let done = false;
      const second = save(o, { maxStake: 40 }).then((r) => {
        done = true;
        return r;
      });
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      expect(done).toBe(false);
      await c.query(
        "insert into pet_battle_settings (org_id, enabled, max_stake, daily_stake_cap, updated_by) values ($1, true, 30, 60, $2)",
        [o.orgId, randomUUID()],
      );
      await c.query("commit");
      expect(await second).toEqual({ ok: true });
      expect((await audits(o.orgId))[0].meta).toEqual({
        changed: { maxStake: { old: 30, new: 40 } },
      });
    } finally {
      c.release();
    }
  });
});

describe("arenas (db)", () => {
  it("rooms ordered by code, a disabled one flagged and hidden from a User, a kiosk-only room absent", async () => {
    const o = newOrg();
    await roomWith(o, "C401", "arena.pet");
    const disabled = await roomWith(o, "C210", "arena.pet");
    await roomWith(o, "C302", "kiosk.lottery");
    await pool.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [
      disabled,
    ]);
    const enabled = { roomCode: "C401", roomName: "Room C401", roomDisabled: false };
    const all = [{ roomCode: "C210", roomName: "Room C210", roomDisabled: true }, enabled];
    expect(await listArenas(pool, o.scope, "admin")).toEqual(all);
    expect(await listArenas(pool, o.scope, "manager")).toEqual(all);
    expect(await listArenas(pool, o.scope, "user")).toEqual([enabled]);
    expect((await readPetBattleView(pool, o.scope, "user")).arenas).toEqual([enabled]);
  });
});

describe("org scope (db)", () => {
  it("another org's settings and arenas never appear and are not changed", async () => {
    const other = await setup();
    await save(other, { maxStake: 7, dailyStakeCap: 8 });
    await roomWith(other, "C302", "arena.pet");
    const before = await row(other.orgId);

    const o = await setup();
    expect(await readPetBattleView(pool, o.scope, "admin")).toEqual({
      settings: { enabled: false, maxStake: 20, dailyStakeCap: 50 },
      pointsOn: true,
      arenas: [],
    });
    await save(o);
    expect(await row(other.orgId)).toEqual(before);
    expect(await audits(other.orgId)).toHaveLength(1);
  });
});
