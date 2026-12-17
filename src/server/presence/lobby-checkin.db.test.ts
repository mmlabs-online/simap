import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { updateRoom } from "@/server/rooms/rooms";
import { checkIn, checkOut, getMyPresence } from "./presence";

// SIM-228: a seatless check-in to a lobby (PRE-16): refusals, idempotence, reopen, spawn space, org scope.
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
const door = (orgId: string, room: string, x: number, y: number) =>
  pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, $3, $4, 0, 'door')`,
    [orgId, room, x, y],
  );

async function world() {
  const o = newOrg();
  await pool.query("select map_items_seed($1)", [o.orgId]);
  await pool.query(
    "insert into points_settings (org_id, enabled, checkin_on) values ($1, true, true)",
    [o.orgId],
  );
  const lobby = await lobbyIn(o.orgId, "L1");
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const y = await addMember(pool, o.orgId);
  const x = await addMember(pool, o.orgId);
  const s1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  return { ...o, lobby, r1, x, y, s1, xSub: await subOf(x), ySub: await subOf(y) };
}

const presenceRows = (orgId: string) => count("presence where org_id = $1", [orgId]);
const audits = (orgId: string) => count("audit_log where org_id = $1", [orgId]);
const ledger = (orgId: string) => count("points_ledger where org_id = $1", [orgId]);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("lobby check-in (db)", () => {
  it("C1 seatless User checks in to an open lobby: seat null, room set, audit seat null, checkin ledger row; second call writes nothing", async () => {
    const w = await world();
    const r = await checkIn(pool, w.scope, w.ySub, w.lobby, NOW);
    expect(r).toMatchObject({
      ok: true,
      value: { roomId: w.lobby, roomCode: "L1", seatId: null, seatCode: null, source: "self" },
    });
    const row = await one("select * from presence where member_id = $1", [w.y]);
    expect(row).toMatchObject({ room_id: w.lobby, seat_id: null, source: "self" });
    expect((await getMyPresence(pool, w.scope, w.ySub, NOW)).presence).toMatchObject({
      roomId: w.lobby,
      seatId: null,
    });
    const audit = await one(
      "select meta from audit_log where org_id = $1 and action = 'presence.check_in'",
      [w.orgId],
    );
    expect(audit.meta).toMatchObject({ room: "L1", seat: null, reopened: false });
    expect(await count("points_ledger where org_id = $1 and source = 'checkin'", [w.orgId])).toBe(
      1,
    );
    const [p, a, l] = [await presenceRows(w.orgId), await audits(w.orgId), await ledger(w.orgId)];
    const again = await checkIn(pool, w.scope, w.ySub, w.lobby, NOW);
    expect(again).toEqual(r);
    expect([await presenceRows(w.orgId), await audits(w.orgId), await ledger(w.orgId)]).toEqual([
      p,
      a,
      l,
    ]);
  });

  it("C2 a member with a seat elsewhere may check in to a lobby (OQ-284)", async () => {
    const w = await world();
    const r = await checkIn(pool, w.scope, w.xSub, w.lobby, NOW);
    expect(r).toMatchObject({ ok: true, value: { roomId: w.lobby, seatId: null } });
    expect(
      (await one("select seat_id, room_id from presence where member_id = $1", [w.x])).seat_id,
    ).toBeNull();
  });

  it("C3 seat check-in active, lobby check-in is 409 already_checked_in {room}; and the other way round", async () => {
    const w = await world();
    expect(await checkIn(pool, w.scope, w.xSub, w.r1, NOW)).toMatchObject({ ok: true });
    expect(await checkIn(pool, w.scope, w.xSub, w.lobby, NOW)).toEqual({
      ok: false,
      status: 409,
      code: "already_checked_in",
      room: "R1",
    });
    await checkOut(pool, w.scope, w.xSub, NOW);
    await pool.query("delete from presence where member_id = $1", [w.x]);
    expect(await checkIn(pool, w.scope, w.xSub, w.lobby, NOW)).toMatchObject({ ok: true });
    expect(await checkIn(pool, w.scope, w.xSub, w.r1, NOW)).toEqual({
      ok: false,
      status: 409,
      code: "already_checked_in",
      room: "L1",
    });
  });

  it("C4 disabled lobby is 422 room_disabled", async () => {
    const w = await world();
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      w.lobby,
      w.x,
    ]);
    expect(await checkIn(pool, w.scope, w.ySub, w.lobby, NOW)).toEqual({
      ok: false,
      status: 422,
      code: "room_disabled",
    });
    expect(await presenceRows(w.orgId)).toBe(0);
  });

  it("C5 lobby with no door and no free tile is 409 lobby_no_space, nothing written; with a door it succeeds", async () => {
    const w = await world();
    const tight = await lobbyIn(w.orgId, "L2", [1, 1]);
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 0, 0, 0, 'plant.large')`,
      [w.orgId, tight],
    );
    expect(await checkIn(pool, w.scope, w.ySub, tight, NOW)).toEqual({
      ok: false,
      status: 409,
      code: "lobby_no_space",
    });
    expect([await presenceRows(w.orgId), await audits(w.orgId), await ledger(w.orgId)]).toEqual([
      0, 0, 0,
    ]);
    const open = await lobbyIn(w.orgId, "L3");
    await door(w.orgId, open, 0, 0);
    expect(await checkIn(pool, w.scope, w.ySub, open, NOW)).toMatchObject({
      ok: true,
      value: { roomId: open },
    });
  });

  it("C6 super_admin access and a sub with no member row are 422 not_allowed on a lobby; no member row on a seat room stays no_linked_member", async () => {
    const w = await world();
    const refused = { ok: false, status: 422, code: "not_allowed" };
    expect(await checkIn(pool, w.scope, w.ySub, w.lobby, NOW, "super_admin")).toEqual(refused);
    expect(await checkIn(pool, w.scope, randomUUID(), w.lobby, NOW)).toEqual(refused);
    expect(await checkIn(pool, w.scope, randomUUID(), w.r1, NOW)).toEqual({
      ok: false,
      status: 422,
      code: "no_linked_member",
    });
    expect(await presenceRows(w.orgId)).toBe(0);
  });

  it("C7 check out then check in to the lobby again: same row reopened, room_id lobby, seat_id null, no second ledger row", async () => {
    const w = await world();
    await checkIn(pool, w.scope, w.ySub, w.lobby, NOW);
    const first = await one("select id from presence where member_id = $1", [w.y]);
    const l = await ledger(w.orgId);
    await checkOut(pool, w.scope, w.ySub, new Date(NOW.getTime() + 1000));
    const r = await checkIn(pool, w.scope, w.ySub, w.lobby, new Date(NOW.getTime() + 2000));
    expect(r).toMatchObject({ ok: true, value: { roomId: w.lobby, seatId: null } });
    const rows = (await pool.query("select * from presence where member_id = $1", [w.y])).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.id, room_id: w.lobby, seat_id: null });
    expect(rows[0].checked_out_at).toBeNull();
    expect(await ledger(w.orgId)).toBe(l);
  });

  it("C8 a seat-room row reopened into a lobby gets seat_id null; a lobby row reopened into a seat room gets both seat and room", async () => {
    const w = await world();
    await checkIn(pool, w.scope, w.xSub, w.r1, NOW);
    await checkOut(pool, w.scope, w.xSub, new Date(NOW.getTime() + 1000));
    await checkIn(pool, w.scope, w.xSub, w.lobby, new Date(NOW.getTime() + 2000));
    let row = await one("select * from presence where member_id = $1", [w.x]);
    expect(row).toMatchObject({ room_id: w.lobby, seat_id: null });
    await checkOut(pool, w.scope, w.xSub, new Date(NOW.getTime() + 3000));
    await checkIn(pool, w.scope, w.xSub, w.r1, new Date(NOW.getTime() + 4000));
    row = await one("select * from presence where member_id = $1", [w.x]);
    expect(row).toMatchObject({ room_id: w.r1, seat_id: w.s1 });
    expect(await count("presence where member_id = $1", [w.x])).toBe(1);
  });

  it("C9 another org's lobby is 404; nothing written", async () => {
    const w = await world();
    const other = newOrg();
    const foreign = await lobbyIn(other.orgId, "L1");
    expect(await checkIn(pool, w.scope, w.ySub, foreign, NOW)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await presenceRows(w.orgId)).toBe(0);
    expect(await presenceRows(other.orgId)).toBe(0);
  });

  it("C10 after an unmark, a check-in to the former lobby is 422 no_seat_in_room", async () => {
    const w = await world();
    await checkIn(pool, w.scope, w.ySub, w.lobby, NOW);
    await updateRoom(pool, w.scope, randomUUID(), w.lobby, { lobby: false });
    expect(await checkIn(pool, w.scope, w.ySub, w.lobby, NOW)).toEqual({
      ok: false,
      status: 422,
      code: "no_seat_in_room",
    });
  });

  it("C11 no cap: 5 members check in to a 1x1 lobby with one free tile", async () => {
    const w = await world();
    const tiny = await lobbyIn(w.orgId, "L2", [1, 1]);
    for (let i = 0; i < 5; i++) {
      const sub = await subOf(await addMember(pool, w.orgId));
      expect(await checkIn(pool, w.scope, sub, tiny, NOW)).toMatchObject({ ok: true });
    }
    expect(await count("presence where room_id = $1", [tiny])).toBe(5);
  });
});
