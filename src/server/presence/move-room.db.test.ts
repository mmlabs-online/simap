import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type PositionEntry,
  type Positions,
} from "@/server/realtime/positions";
import { moveRoom } from "./presence";

// SIM-228.2: move room (PRE-16): lobby <-> seat room, lobby -> lobby, refusals, idempotence, locks, org scope.
let pool: pg.Pool;
const NOW = new Date();
const TODAY = workDateUtc7(NOW);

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
const plant = (orgId: string, room: string) =>
  pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, 0, 0, 0, 'plant.large')`,
    [orgId, room],
  );

/** Org with lobbies L1, L2, seat rooms R1 (x: seq 2 then 1, y: seq 3) and R2 (x), members x, y. Points are on. */
async function world() {
  const o = newOrg();
  await pool.query("select map_items_seed($1)", [o.orgId]);
  await pool.query(
    "insert into points_settings (org_id, enabled, checkin_on) values ($1, true, true)",
    [o.orgId],
  );
  const l1 = await lobbyIn(o.orgId, "L1");
  const l2 = await lobbyIn(o.orgId, "L2");
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 3 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const [x, y] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
  const x2 = await addSeat(pool, o.orgId, r1, "R1", 2, { occupantId: x });
  const x1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  const y3 = await addSeat(pool, o.orgId, r1, "R1", 3, { occupantId: y });
  const xr2 = await addSeat(pool, o.orgId, r2, "R2", 1, { occupantId: x });
  return {
    ...o,
    l1,
    l2,
    r1,
    r2,
    x,
    y,
    x1,
    x2,
    y3,
    xr2,
    xSub: await subOf(x),
    ySub: await subOf(y),
  };
}
type W = Awaited<ReturnType<typeof world>>;

const checkedIn = async (
  orgId: string,
  member: string,
  room: string,
  seat: string | null,
  source = "self",
) =>
  (
    await one(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, $3, $4, $5::date, now() - interval '1 minute', $6) returning id`,
      [orgId, member, seat, room, TODAY, source],
    )
  ).id as string;
const row = (id: string) => one("select * from presence where id = $1", [id]);
const audits = (orgId: string) =>
  pool
    .query(
      "select entity_id, meta from audit_log where org_id = $1 and action = 'presence.move_room'",
      [orgId],
    )
    .then((r) => r.rows);
const ledger = (orgId: string) => count("points_ledger where org_id = $1", [orgId]);
const auditAll = (orgId: string) => count("audit_log where org_id = $1", [orgId]);

const positionDeps = (): Positions => ({
  store: createPositionStore({ now: () => Date.now() }),
  limiter: createMoveLimiter({ now: () => Date.now() }),
  grids: createGridCache(),
});
const entry = (memberId: string): PositionEntry => ({
  memberId,
  x: 1,
  y: 1,
  sit: false,
  workDate: TODAY,
  layoutVersion: 1,
  gridKey: "k",
  presence: {} as never,
  updatedAt: Date.now(),
  heldSince: Date.now(),
});

const move = (w: W, sub: string, room: string, deps?: Positions) =>
  moveRoom(pool, w.scope, sub, room, NOW, "member", deps);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("move room (db)", () => {
  it("M1 lobby -> seat room lands on the lowest seq seat; time, source and status kept; no points; one audit; both rooms signalled", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.x, w.l1, null, "provider");
    await pool.query("update presence set status_key = 'focus' where id = $1", [id]);
    const before = await row(id);
    const l = await ledger(w.orgId);
    const listener = await pool.connect();
    const got: string[] = [];
    listener.on("notification", (n) => got.push(n.payload ?? ""));
    await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
    try {
      const r = await move(w, w.xSub, w.r1);
      expect(r).toMatchObject({
        ok: true,
        value: {
          roomId: w.r1,
          roomCode: "R1",
          seatId: w.x1,
          seatCode: "R1-01",
          source: "provider",
        },
      });
      await one("select 1", []);
      await new Promise((res) => setTimeout(res, 100));
    } finally {
      listener.release();
    }
    expect(got.some((p) => p.includes(w.l1))).toBe(true);
    expect(got.some((p) => p.includes(w.r1))).toBe(true);
    const after = await row(id);
    expect(after).toMatchObject({ room_id: w.r1, seat_id: w.x1, source: "provider" });
    expect(after.checked_in_at).toEqual(before.checked_in_at);
    expect(after.status_key).toBe("focus");
    expect(await ledger(w.orgId)).toBe(l);
    const a = await audits(w.orgId);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      entity_id: id,
      meta: { from: "L1", to: "R1", fromSeat: null, toSeat: "R1-01" },
    });
  });

  it("M2 seat room -> lobby clears the seat, keeps row, time and source; no points; one audit", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.x, w.r1, w.x1, "provider");
    const before = await row(id);
    const l = await ledger(w.orgId);
    const r = await move(w, w.xSub, w.l1);
    expect(r).toMatchObject({
      ok: true,
      value: { roomId: w.l1, roomCode: "L1", seatId: null, seatCode: null, source: "provider" },
    });
    const after = await row(id);
    expect(after).toMatchObject({ id, room_id: w.l1, seat_id: null, source: "provider" });
    expect(after.checked_in_at).toEqual(before.checked_in_at);
    expect(await count("presence where member_id = $1", [w.x])).toBe(1);
    expect(await ledger(w.orgId)).toBe(l);
    expect((await audits(w.orgId))[0]).toMatchObject({
      meta: { from: "R1", to: "L1", fromSeat: "R1-01", toSeat: null },
    });
  });

  it("M3 lobby -> lobby", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.y, w.l1, null);
    expect(await move(w, w.ySub, w.l2)).toMatchObject({ ok: true, value: { roomId: w.l2 } });
    expect(await row(id)).toMatchObject({ room_id: w.l2, seat_id: null });
    expect(await audits(w.orgId)).toHaveLength(1);
  });

  it("M4 same room twice writes nothing (updated_at and audit unchanged)", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.x, w.l1, null);
    const first = await move(w, w.xSub, w.r1);
    expect(first.ok).toBe(true);
    const before = await row(id);
    const again = await move(w, w.xSub, w.r1);
    expect(again).toEqual(first);
    expect((await row(id)).updated_at).toEqual(before.updated_at);
    expect(await audits(w.orgId)).toHaveLength(1);
  });

  it("M5 no active check-in is 409 not_checked_in, also with an unknown room", async () => {
    const w = await world();
    const refused = { ok: false, status: 409, code: "not_checked_in" };
    expect(await move(w, w.xSub, w.r1)).toEqual(refused);
    expect(await move(w, w.xSub, randomUUID())).toEqual(refused);
    expect(await auditAll(w.orgId)).toBe(0);
  });

  it("M6 seat room -> other seat room is 409 already_checked_in with the current room", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.x, w.r1, w.x1);
    expect(await move(w, w.xSub, w.r2)).toEqual({
      ok: false,
      status: 409,
      code: "already_checked_in",
      room: "R1",
    });
    expect(await row(id)).toMatchObject({ room_id: w.r1, seat_id: w.x1 });
    expect(await auditAll(w.orgId)).toBe(0);
  });

  it("M7 lobby -> seat room with no seat of the member is 422 no_seat_in_room", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.y, w.l1, null);
    expect(await move(w, w.ySub, w.r2)).toEqual({
      ok: false,
      status: 422,
      code: "no_seat_in_room",
    });
    expect(await row(id)).toMatchObject({ room_id: w.l1, seat_id: null });
    expect(await auditAll(w.orgId)).toBe(0);
  });

  it("M8 disabled target is 422 room_disabled; a full lobby is 409 lobby_no_space; nothing written", async () => {
    const w = await world();
    const id = await checkedIn(w.orgId, w.x, w.l1, null);
    const r3 = await addRoom(pool, w.orgId, "R3");
    await pool.query(
      "update rooms set disabled_at = now(), disabled_by = 'x' where id in ($1, $2)",
      [r3, w.l2],
    );
    const disabled = { ok: false, status: 422, code: "room_disabled" };
    expect(await move(w, w.xSub, r3)).toEqual(disabled);
    expect(await move(w, w.xSub, w.l2)).toEqual(disabled);
    const tight = await lobbyIn(w.orgId, "L3", [1, 1]);
    await plant(w.orgId, tight);
    expect(await move(w, w.xSub, tight)).toEqual({
      ok: false,
      status: 409,
      code: "lobby_no_space",
    });
    expect(await row(id)).toMatchObject({ room_id: w.l1, seat_id: null });
    expect(await auditAll(w.orgId)).toBe(0);
  });

  it("M9 super_admin access and a sub with no member row are 422 not_allowed; nothing written", async () => {
    const w = await world();
    await checkedIn(w.orgId, w.x, w.l1, null);
    const refused = { ok: false, status: 422, code: "not_allowed" };
    expect(await moveRoom(pool, w.scope, w.xSub, w.r1, NOW, "super_admin")).toEqual(refused);
    expect(await move(w, randomUUID(), w.r1)).toEqual(refused);
    expect(await auditAll(w.orgId)).toBe(0);
  });

  it("M10 opposite moves across the same two rooms do not deadlock", async () => {
    const w = await world();
    await checkedIn(w.orgId, w.x, w.l1, null);
    await checkedIn(w.orgId, w.y, w.l2, null);
    for (let i = 0; i < 10; i++) {
      const [a, b] = i % 2 === 0 ? [w.l2, w.l1] : [w.l1, w.l2];
      const rs = await Promise.all([move(w, w.xSub, a), move(w, w.ySub, b)]);
      expect(rs.every((r) => r.ok)).toBe(true);
    }
    // x in a lobby -> R1 while y in R1 -> a lobby (both hold seats in R1).
    await pool.query("delete from presence where org_id = $1", [w.orgId]);
    await checkedIn(w.orgId, w.x, w.l1, null);
    await checkedIn(w.orgId, w.y, w.r1, w.y3);
    for (let i = 0; i < 10; i++) {
      const rs = await Promise.all([
        move(w, w.xSub, i % 2 === 0 ? w.r1 : w.l1),
        move(w, w.ySub, i % 2 === 0 ? w.l1 : w.r1),
      ]);
      expect(rs.every((r) => r.ok)).toBe(true);
    }
  });

  it("M11 another org's room is 404 not_found and nothing is written", async () => {
    const a = await world();
    const b = await world();
    const id = await checkedIn(a.orgId, a.x, a.l1, null);
    expect(await move(a, a.xSub, b.r1)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await move(a, a.xSub, b.l2)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await row(id)).toMatchObject({ room_id: a.l1 });
    expect([await auditAll(a.orgId), await auditAll(b.orgId)]).toEqual([0, 0]);
  });

  it("M12 a move clears the stored position of the old room; a refused move keeps it", async () => {
    const w = await world();
    await checkedIn(w.orgId, w.x, w.l1, null);
    const deps = positionDeps();
    deps.store.set(w.orgId, w.l1, entry(w.x));
    expect(await move(w, w.xSub, randomUUID(), deps)).toMatchObject({ ok: false, status: 404 });
    expect(deps.store.get(w.orgId, w.l1, w.x)).not.toBeNull();
    expect(await move(w, w.xSub, w.r1, deps)).toMatchObject({ ok: true });
    expect(deps.store.get(w.orgId, w.l1, w.x)).toBeNull();
  });
});
