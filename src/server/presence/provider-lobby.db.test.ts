import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { applyProviderCheckIn } from "./presence";

// SIM-228.2: a provider check-in of a member with no seat anywhere goes to the default lobby (PRE-04, OQ-281).
let pool: pg.Pool;
const NOW = new Date();

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const subOf = async (id: string) =>
  (await one("select sub from members where id = $1", [id])).sub as string;

async function lobbyIn(orgId: string, code: string, grid: [number, number] = [4, 3]) {
  const id = await addRoom(pool, orgId, code);
  await pool.query("update rooms set lobby = true, grid_w = $2, grid_h = $3 where id = $1", [
    id,
    ...grid,
  ]);
  return id;
}

/** Org with a seat room R1 (x holds R1-01), a seat room R2 (nobody), member y with no seat. Points are on. */
async function world() {
  const o = newOrg();
  await pool.query("select map_items_seed($1)", [o.orgId]);
  await pool.query(
    "insert into points_settings (org_id, enabled, checkin_on) values ($1, true, true)",
    [o.orgId],
  );
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const r2 = await addRoom(pool, o.orgId, "R2");
  const [x, y] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
  await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  return { ...o, r1, r2, x, y, xSub: await subOf(x), ySub: await subOf(y) };
}
type W = Awaited<ReturnType<typeof world>>;

const apply = (w: W, sub: string, roomCode: string) =>
  applyProviderCheckIn(
    pool,
    w.scope,
    { member: { kind: "sub", value: sub }, roomCode },
    NOW,
    NOW,
    "test",
  );
const rows = (orgId: string) => count("presence where org_id = $1", [orgId]);
const audits = (orgId: string) => count("audit_log where org_id = $1", [orgId]);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("provider lobby fallback (db)", () => {
  it("P1 a member with no seat anywhere goes to the first open lobby by code", async () => {
    const w = await world();
    const lb = await lobbyIn(w.orgId, "LB");
    const la = await lobbyIn(w.orgId, "LA");
    expect(await apply(w, w.ySub, "R1")).toBe("applied");
    const p = await one("select * from presence where member_id = $1", [w.y]);
    expect(p).toMatchObject({ room_id: la, seat_id: null, source: "provider" });
    expect(p.room_id).not.toBe(lb);
    const a = await one(
      "select meta from audit_log where org_id = $1 and action = 'presence.check_in'",
      [w.orgId],
    );
    expect(a.meta).toMatchObject({ room: "LA", seat: null, source: "provider" });
    expect(await count("points_ledger where org_id = $1 and source = 'checkin'", [w.orgId])).toBe(
      1,
    );
  });

  it("P2 disabled lobbies are skipped; no open lobby is skip_no_seat and writes nothing", async () => {
    const w = await world();
    const la = await lobbyIn(w.orgId, "LA");
    await pool.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [la]);
    const lb = await lobbyIn(w.orgId, "LB");
    expect(await apply(w, w.ySub, "R1")).toBe("applied");
    expect((await one("select room_id from presence where member_id = $1", [w.y])).room_id).toBe(
      lb,
    );
    await pool.query("delete from presence where org_id = $1", [w.orgId]);
    await pool.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [lb]);
    const [a0, l0] = [
      await audits(w.orgId),
      await count("points_ledger where org_id = $1", [w.orgId]),
    ];
    expect(await apply(w, w.ySub, "R1")).toBe("skip_no_seat");
    expect(await rows(w.orgId)).toBe(0);
    expect([
      await audits(w.orgId),
      await count("points_ledger where org_id = $1", [w.orgId]),
    ]).toEqual([a0, l0]);
  });

  it("P3 a member with a seat elsewhere stays skip_no_seat even with an open lobby", async () => {
    const w = await world();
    await lobbyIn(w.orgId, "LA");
    expect(await apply(w, w.xSub, "R2")).toBe("skip_no_seat");
    expect(await rows(w.orgId)).toBe(0);
  });

  it("P4 a provider entry naming a lobby checks in there, also for a member with seats", async () => {
    const w = await world();
    const lb = await lobbyIn(w.orgId, "LB");
    await lobbyIn(w.orgId, "LA");
    expect(await apply(w, w.xSub, "LB")).toBe("applied");
    expect(await one("select * from presence where member_id = $1", [w.x])).toMatchObject({
      room_id: lb,
      seat_id: null,
      source: "provider",
    });
  });

  it("P5 a lobby with no free tile is skip_no_seat, for the first lobby and for a named lobby", async () => {
    const w = await world();
    const tight = await lobbyIn(w.orgId, "LA", [1, 1]);
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 0, 0, 0, 'plant.large')`,
      [w.orgId, tight],
    );
    await lobbyIn(w.orgId, "LB");
    expect(await apply(w, w.ySub, "R1")).toBe("skip_no_seat");
    expect(await apply(w, w.ySub, "LA")).toBe("skip_no_seat");
    expect(await rows(w.orgId)).toBe(0);
  });

  it("P6 a seatless member already active in a lobby is skip_active; applying twice writes one row", async () => {
    const w = await world();
    await lobbyIn(w.orgId, "LA");
    expect(await apply(w, w.ySub, "R1")).toBe("applied");
    expect(await apply(w, w.ySub, "R1")).toBe("skip_active");
    expect(await rows(w.orgId)).toBe(1);
    expect(await audits(w.orgId)).toBe(1);
  });

  it("P7 another org's open lobby is never used", async () => {
    const a = await world();
    const b = await world();
    await lobbyIn(b.orgId, "LA");
    expect(await apply(a, a.ySub, "R1")).toBe("skip_no_seat");
    expect(await rows(a.orgId)).toBe(0);
    expect(await rows(b.orgId)).toBe(0);
  });
});
