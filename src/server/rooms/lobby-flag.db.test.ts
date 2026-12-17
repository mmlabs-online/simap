import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { LayoutSaveValue } from "@/lib/sprites/layout";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { saveRoomLayout } from "@/server/layout/save";
import { addSeats } from "@/server/seats/seats";
import { createRoom, deleteRoom, updateRoom } from "./rooms";

// SIM-228: the lobby flag (PRE-16), the seat guards and the system ends on unmark and delete.
let pool: pg.Pool;
const TODAY = workDateUtc7(new Date());
const actor = () => randomUUID();

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const audits = (orgId: string, action: string) =>
  pool
    .query("select entity_id, meta from audit_log where org_id = $1 and action = $2", [
      orgId,
      action,
    ])
    .then((r) => r.rows);
const lobbyOf = async (id: string) =>
  (await one("select lobby from rooms where id = $1", [id])).lobby as boolean;

const checkedIn = async (orgId: string, member: string, room: string) =>
  (
    await one(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, null, $3, $4::date, now(), 'self') returning id`,
      [orgId, member, room, TODAY],
    )
  ).id as string;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("lobby flag (db)", () => {
  it("F1 Admin marks a seatless room: lobby true, one room.lobby audit {from:false,to:true}; marking again writes no audit", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "L1");
    const r = await updateRoom(pool, o.scope, actor(), room, { lobby: true });
    expect(r).toMatchObject({ ok: true, value: { id: room, lobby: true } });
    expect(await lobbyOf(room)).toBe(true);
    const a = await audits(o.orgId, "room.lobby");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({ from: false, to: true });
    expect(await updateRoom(pool, o.scope, actor(), room, { lobby: true })).toMatchObject({
      ok: true,
    });
    expect(await audits(o.orgId, "room.lobby")).toHaveLength(1);
    expect(await audits(o.orgId, "room.update")).toHaveLength(0);
  });

  it("F2 marking a room with a seat is 409 room_has_seats; flag and audit unchanged", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
    await addSeat(pool, o.orgId, room, "R1", 1);
    const r = await updateRoom(pool, o.scope, actor(), room, { lobby: true });
    expect(r).toEqual({ ok: false, status: 409, code: "room_has_seats" });
    expect(await lobbyOf(room)).toBe(false);
    expect(await count("audit_log where org_id = $1", [o.orgId])).toBe(0);
  });

  it("F3 unmarking a lobby with two active check-ins ends both by system (reason lobby_unmarked), audits room.lobby", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "L1");
    await pool.query("update rooms set lobby = true where id = $1", [room]);
    const [m1, m2] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
    const [p1, p2] = [await checkedIn(o.orgId, m1, room), await checkedIn(o.orgId, m2, room)];
    const r = await updateRoom(pool, o.scope, actor(), room, { lobby: false });
    expect(r).toMatchObject({ ok: true, value: { lobby: false } });
    for (const p of [p1, p2]) {
      const row = await one("select checked_out_at, checked_out_by from presence where id = $1", [
        p,
      ]);
      expect(row.checked_out_at).not.toBeNull();
      expect(row.checked_out_by).toBe("system");
    }
    const ended = await audits(o.orgId, "presence.system_check_out");
    expect(ended).toHaveLength(2);
    expect(ended.every((a) => a.meta.reason === "lobby_unmarked")).toBe(true);
    expect(await audits(o.orgId, "room.lobby")).toHaveLength(1);
  });

  it("F4 addSeats into a lobby is 422 lobby_no_seats; no seat row, seat_counter unchanged", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "L1");
    await pool.query("update rooms set lobby = true where id = $1", [room]);
    const r = await addSeats(pool, o.scope, actor(), room, 2);
    expect(r).toEqual({ ok: false, status: 422, code: "lobby_no_seats" });
    expect(await count("seats where org_id = $1", [o.orgId])).toBe(0);
    expect((await one("select seat_counter from rooms where id = $1", [room])).seat_counter).toBe(
      0,
    );
  });

  it("F5 layout save of a lobby with fixtures only succeeds; with a seat in the body it is 422 lobby_no_seats", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "L1");
    await pool.query("update rooms set lobby = true where id = $1", [room]);
    const base: LayoutSaveValue = {
      baseVersion: 0,
      w: 12,
      h: 8,
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 6, h: 4 }],
      seats: [],
      fixtures: [{ sprite: "plant.large", x: 10, y: 5, rotation: 0 }],
    };
    const bad = {
      ...base,
      seats: [{ id: randomUUID(), sprite: "desk.single", x: 2, y: 2, rotation: 0 as const }],
    };
    expect(await saveRoomLayout(pool, o.scope, randomUUID(), room, bad)).toEqual({
      ok: false,
      status: 422,
      code: "lobby_no_seats",
    });
    expect(await saveRoomLayout(pool, o.scope, randomUUID(), room, base)).toMatchObject({
      ok: true,
    });
  });

  it("F6 PATCH lobby on another org's room is 404; nothing written", async () => {
    const a = newOrg();
    const b = newOrg();
    const room = await addRoom(pool, b.orgId, "L1");
    const r = await updateRoom(pool, a.scope, actor(), room, { lobby: true });
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await lobbyOf(room)).toBe(false);
    expect(await count("audit_log where org_id in ($1, $2)", [a.orgId, b.orgId])).toBe(0);
  });

  it("F7 unforced delete of a lobby with an active check-in ends it with reason room_deleted", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "L1");
    await pool.query("update rooms set lobby = true where id = $1", [room]);
    const m = await addMember(pool, o.orgId);
    const p = await checkedIn(o.orgId, m, room);
    expect(await deleteRoom(pool, o.scope, actor(), room, false)).toMatchObject({ ok: true });
    expect(await count("rooms where id = $1", [room])).toBe(0);
    const ended = await audits(o.orgId, "presence.system_check_out");
    expect(ended).toHaveLength(1);
    expect(ended[0].entity_id).toBe(p);
    expect(ended[0].meta.reason).toBe("room_deleted");
  });

  it("F8 a room created through the API path is not a lobby", async () => {
    const o = newOrg();
    const r = await createRoom(pool, o.scope, actor(), {
      code: "N1",
      name: "New",
      description: null,
      floor: null,
    });
    expect(r).toMatchObject({ ok: true, value: { lobby: false } });
    expect(await lobbyOf(r.ok ? r.value.id : "")).toBe(false);
  });
});
