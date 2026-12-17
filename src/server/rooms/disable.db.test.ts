import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { validateRoomPatch } from "@/lib/validate/room";
import {
  addDevice,
  addMember,
  addPendingRequest,
  addRoom,
  addSeat,
  assertTestDb,
  newOrg,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";
import { disableRoom, enableRoom, getDisableImpact } from "./disable";
import { deleteRoom, listRooms, updateRoom } from "./rooms";
import { getPlayback } from "@/server/music/playback-store";
import { listMessages, markRead, postMessage, deleteMessage } from "@/server/chat/chat";
import { getDashboard } from "@/server/dashboard/dashboard";
import { exportRows } from "@/server/export/export";
import { getRoomLayout } from "@/server/layout/layout";
import { listRoomPresence } from "@/server/presence/read";
import { roomInOrg } from "@/server/realtime/room";
import { search } from "@/server/search/search";
import { parseSearchQuery } from "@/lib/validate/search-query";
import { placeDevice } from "@/server/devices/devices";
import { deactivateMember } from "@/server/members/manage";
import { applyProviderCheckIn, checkIn, moveSeat } from "@/server/presence/presence";
import { approveRequest, createRequest } from "@/server/requests/requests";
import { addSeats, getSeat, listRoomSeats, setOccupant } from "@/server/seats/seats";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const count = async (sql: string, values: unknown[]) =>
  (await pool.query(sql, values)).rows[0].n as number;
const auditCount = (orgId: string, action: string) =>
  count("select count(*)::int as n from audit_log where org_id = $1 and action = $2", [
    orgId,
    action,
  ]);
const subOf = async (memberId: string) =>
  (await pool.query("select sub from members where id = $1", [memberId])).rows[0].sub as string;

/** An org with one room: seat 1 occupied by `m1` (primary device + secondary), seat 2 empty with a pending request. */
async function occupiedRoom() {
  const o = newOrg();
  const admin = await addMember(pool, o.orgId);
  const m1 = await addMember(pool, o.orgId);
  const m2 = await addMember(pool, o.orgId);
  const roomId = await addRoom(pool, o.orgId, "D01", { seatCounter: 2 });
  const seat1 = await addSeat(pool, o.orgId, roomId, "D01", 1, { occupantId: m1 });
  const seat2 = await addSeat(pool, o.orgId, roomId, "D01", 2);
  const primary = await addDevice(pool, o.orgId, m1, seat1, "primary");
  const secondary = await addDevice(pool, o.orgId, m1, seat1, "secondary");
  const request = await addPendingRequest(pool, o.orgId, seat2, m2);
  await pool.query(
    `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
     values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self')`,
    [o.orgId, m1, seat1, workDateUtc7(new Date())],
  );
  await pool.query(
    "insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, 'hi')",
    [o.orgId, roomId, m1],
  );
  await pool.query(
    "insert into chat_read (org_id, member_id, room_id, last_read_id) values ($1, $2, $3, 1)",
    [o.orgId, m2, roomId],
  );
  return { ...o, admin, m1, m2, roomId, seat1, seat2, primary, secondary, request };
}

describe("disable / enable room (db)", () => {
  it("impact counts occupied seats, members, placed devices, pending requests, check-ins", async () => {
    const f = await occupiedRoom();
    const r = await getDisableImpact(pool, f.scope, f.roomId);
    expect(r).toEqual({
      ok: true,
      value: {
        occupiedSeats: 1,
        members: 1,
        placedDevices: 2,
        pendingRequests: 1,
        activeCheckIns: 1,
      },
    });
  });

  it("disable on an occupied room: end state", async () => {
    const f = await occupiedRoom();
    const adminSub = await subOf(f.admin);
    const r = await disableRoom(pool, f.scope, adminSub, f.roomId);
    expect(r.ok && r.value.disabled).toBe(true);
    const room = (await pool.query("select * from rooms where id = $1", [f.roomId])).rows[0];
    expect(room.disabled_at).not.toBeNull();
    expect(room.disabled_by).toBe(adminSub);
    expect(
      await count(
        "select count(*)::int as n from seats where room_id = $1 and occupant_id is not null",
        [f.roomId],
      ),
    ).toBe(0);
    const devs = (
      await pool.query("select id, role, seat_id, owner_id from devices where org_id = $1", [
        f.orgId,
      ])
    ).rows;
    expect(devs).toHaveLength(2);
    for (const d of devs) {
      expect(d).toMatchObject({ role: "secondary", seat_id: null, owner_id: f.m1 });
    }
    const req = (await pool.query("select * from seat_requests where id = $1", [f.request]))
      .rows[0];
    expect(req).toMatchObject({
      status: "rejected",
      note: "Room disabled",
      decided_by_id: f.admin,
    });
    const p = (await pool.query("select checked_out_by from presence where org_id = $1", [f.orgId]))
      .rows[0];
    expect(p.checked_out_by).toBe("system");
    expect(
      await count("select count(*)::int as n from chat_message where room_id = $1", [f.roomId]),
    ).toBe(0);
    expect(
      await count("select count(*)::int as n from chat_read where room_id = $1", [f.roomId]),
    ).toBe(0);
    expect(await auditCount(f.orgId, "room.disable")).toBe(1);
    expect(await auditCount(f.orgId, "seat.unassign")).toBe(1);
    expect(await auditCount(f.orgId, "request.reject")).toBe(1);
    expect(await auditCount(f.orgId, "presence.system_check_out")).toBe(1);
    const meta = (
      await pool.query("select meta from audit_log where org_id = $1 and action = 'room.disable'", [
        f.orgId,
      ])
    ).rows[0].meta;
    expect(meta).toEqual({
      code: "D01",
      pairs: [{ seat: "D01-01", memberId: f.m1 }],
      devices: 2,
      requests: 1,
      checkIns: 1,
      chatMessages: 1,
    });
  });

  it("one seat.unassign per released seat with entity id and reason room_disabled", async () => {
    const f = await occupiedRoom();
    await pool.query("update seats set occupant_id = $2 where id = $1", [f.seat2, f.m2]);
    const r = await disableRoom(pool, f.scope, await subOf(f.admin), f.roomId);
    expect(r.ok).toBe(true);
    const rows = (
      await pool.query(
        "select entity_id, meta from audit_log where org_id = $1 and action = 'seat.unassign'",
        [f.orgId],
      )
    ).rows;
    expect(rows.map((x) => x.entity_id).sort()).toEqual([f.seat1, f.seat2].sort());
    expect(rows.every((x) => x.meta.reason === "room_disabled")).toBe(true);
  });

  it("a pending handoff is left untouched", async () => {
    const f = await occupiedRoom();
    await pool.query(
      `insert into device_handoffs (org_id, device_id, kind, from_member_id, requested_by_id, status)
       values ($1, $2, 'return', $3, $3, 'pending')`,
      [f.orgId, f.secondary, f.m1],
    );
    expect((await disableRoom(pool, f.scope, randomUUID(), f.roomId)).ok).toBe(true);
    expect(
      await count(
        "select count(*)::int as n from device_handoffs where device_id = $1 and status = 'pending'",
        [f.secondary],
      ),
    ).toBe(1);
  });

  it("a failure mid-way rolls back everything", async () => {
    const f = await occupiedRoom();
    // A trigger that fails only for this org's final rooms update, after every other statement ran.
    await pool.query(`create function disable_test_boom() returns trigger language plpgsql as $$
      begin if new.org_id = '${f.orgId}' then raise exception 'boom'; end if; return new; end $$`);
    await pool.query(
      `create trigger disable_test_boom before update of disabled_at on rooms for each row execute function disable_test_boom()`,
    );
    try {
      await expect(disableRoom(pool, f.scope, randomUUID(), f.roomId)).rejects.toThrow();
    } finally {
      await pool.query("drop trigger disable_test_boom on rooms");
      await pool.query("drop function disable_test_boom()");
    }
    expect(
      await count(
        "select count(*)::int as n from seats where room_id = $1 and occupant_id is not null",
        [f.roomId],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as n from devices where org_id = $1 and seat_id is not null",
        [f.orgId],
      ),
    ).toBe(2);
    expect(
      await count(
        "select count(*)::int as n from seat_requests where id = $1 and status = 'pending'",
        [f.request],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as n from presence where org_id = $1 and checked_out_at is null",
        [f.orgId],
      ),
    ).toBe(1);
    expect(
      await count("select count(*)::int as n from chat_message where room_id = $1", [f.roomId]),
    ).toBe(1);
    expect(
      await count("select count(*)::int as n from rooms where id = $1 and disabled_at is null", [
        f.roomId,
      ]),
    ).toBe(1);
    expect(await auditCount(f.orgId, "room.disable")).toBe(0);
  });

  it("second disable / second enable: 200, no new audit rows, updated_at unchanged", async () => {
    const f = await occupiedRoom();
    const sub = randomUUID();
    await disableRoom(pool, f.scope, sub, f.roomId);
    const t1 = (await pool.query("select updated_at from rooms where id = $1", [f.roomId])).rows[0]
      .updated_at;
    const audits = await count("select count(*)::int as n from audit_log where org_id = $1", [
      f.orgId,
    ]);
    expect((await disableRoom(pool, f.scope, sub, f.roomId)).ok).toBe(true);
    expect(
      await count("select count(*)::int as n from audit_log where org_id = $1", [f.orgId]),
    ).toBe(audits);
    expect(
      (await pool.query("select updated_at from rooms where id = $1", [f.roomId])).rows[0]
        .updated_at,
    ).toEqual(t1);
    await enableRoom(pool, f.scope, sub, f.roomId);
    const audits2 = await count("select count(*)::int as n from audit_log where org_id = $1", [
      f.orgId,
    ]);
    const t2 = (await pool.query("select updated_at from rooms where id = $1", [f.roomId])).rows[0]
      .updated_at;
    const again = await enableRoom(pool, f.scope, sub, f.roomId);
    expect(again.ok && again.value.disabled).toBe(false);
    expect(
      await count("select count(*)::int as n from audit_log where org_id = $1", [f.orgId]),
    ).toBe(audits2);
    expect(
      (await pool.query("select updated_at from rooms where id = $1", [f.roomId])).rows[0]
        .updated_at,
    ).toEqual(t2);
  });

  it("super-admin actor disables (decided_by_id null); other org's room -> 404", async () => {
    const f = await occupiedRoom();
    const other = newOrg();
    expect(await disableRoom(pool, other.scope, randomUUID(), f.roomId)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await enableRoom(pool, other.scope, randomUUID(), f.roomId)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    const sub = randomUUID();
    expect((await disableRoom(pool, f.scope, sub, f.roomId)).ok).toBe(true);
    const req = (
      await pool.query("select decided_by_id from seat_requests where id = $1", [f.request])
    ).rows[0];
    expect(req.decided_by_id).toBeNull();
    const audit = (
      await pool.query(
        "select actor_sub from audit_log where org_id = $1 and action = 'room.disable'",
        [f.orgId],
      )
    ).rows[0];
    expect(audit.actor_sub).toBe(sub);
  });

  it("enable: seats empty, nothing restored, one room.enable row", async () => {
    const f = await occupiedRoom();
    const sub = randomUUID();
    await disableRoom(pool, f.scope, sub, f.roomId);
    const r = await enableRoom(pool, f.scope, sub, f.roomId);
    expect(r.ok && r.value).toMatchObject({ disabled: false, occupiedCount: 0, seatCount: 2 });
    expect(
      await count(
        "select count(*)::int as n from seat_requests where id = $1 and status = 'rejected'",
        [f.request],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as n from devices where org_id = $1 and seat_id is not null",
        [f.orgId],
      ),
    ).toBe(0);
    expect(
      await count("select count(*)::int as n from chat_message where room_id = $1", [f.roomId]),
    ).toBe(0);
    expect(await auditCount(f.orgId, "room.enable")).toBe(1);
    const room = (
      await pool.query("select disabled_at, disabled_by from rooms where id = $1", [f.roomId])
    ).rows[0];
    expect(room).toEqual({ disabled_at: null, disabled_by: null });
  });

  it("listRooms: a User never gets the disabled room, Manager and Admin do, counted never", async () => {
    const f = await occupiedRoom();
    await disableRoom(pool, f.scope, randomUUID(), f.roomId);
    expect(await listRooms(pool, f.scope, "user")).toHaveLength(0);
    expect(await listRooms(pool, f.scope, "counted")).toHaveLength(0);
    for (const tier of ["manager", "admin"] as const) {
      const rooms = await listRooms(pool, f.scope, tier);
      expect(rooms).toHaveLength(1);
      expect(rooms[0]!.disabled).toBe(true);
    }
  });

  it("backstop: raw occupant / device write into a disabled room -> 23514; disabling a non-empty room -> 23514", async () => {
    const f = await occupiedRoom();
    await disableRoom(pool, f.scope, randomUUID(), f.roomId);
    await expect(
      pool.query("update seats set occupant_id = $2 where id = $1", [f.seat2, f.m2]),
    ).rejects.toMatchObject({ code: "23514", constraint: "seats_occupant_room_enabled" });
    await expect(
      pool.query("update devices set seat_id = $2 where id = $1", [f.secondary, f.seat2]),
    ).rejects.toMatchObject({ code: "23514", constraint: "devices_seat_room_enabled" });
    const g = await occupiedRoom();
    await expect(
      pool.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [
        g.roomId,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "rooms_disabled_empty" });
  });

  it("Admin edits a disabled room: updateRoom, addSeats, deleteRoom succeed", async () => {
    const f = await occupiedRoom();
    const sub = randomUUID();
    await disableRoom(pool, f.scope, sub, f.roomId);
    const p = validateRoomPatch({ code: "D02", name: "Renamed" });
    if (!p.ok) throw new Error("bad fixture");
    const u = await updateRoom(pool, f.scope, sub, f.roomId, p.value);
    expect(u.ok && u.value).toMatchObject({ code: "D02", disabled: true });
    const s = await addSeats(pool, f.scope, sub, f.roomId, 1);
    expect(s.ok).toBe(true);
    expect((await deleteRoom(pool, f.scope, sub, f.roomId, false)).ok).toBe(true);
  });
});

describe("write guards and races (db)", () => {
  async function disabledWorld() {
    const f = await occupiedRoom();
    await disableRoom(pool, f.scope, randomUUID(), f.roomId);
    return f;
  }
  const refused = { ok: false, status: 422, code: "room_disabled" };

  it("every writer is refused with 422 room_disabled", async () => {
    const f = await disabledWorld();
    const adminSub = await subOf(f.admin);
    const m1Sub = await subOf(f.m1);
    const m2Sub = await subOf(f.m2);
    expect(
      await setOccupant(pool, f.scope, adminSub, f.seat2, {
        memberId: f.m2,
        expectedOccupantId: null,
      }),
    ).toEqual(refused);
    expect(await createRequest(pool, f.scope, m2Sub, f.seat1)).toEqual(refused);
    const pending = await addPendingRequest(pool, f.orgId, f.seat1, f.m2);
    expect(await approveRequest(pool, f.scope, adminSub, pending)).toEqual(refused);
    for (const tier of ["manager", "admin"] as const) {
      expect(
        await placeDevice(pool, f.scope, adminSub, tier, f.secondary, {
          seatId: f.seat1,
          role: "secondary",
          expectedSeatId: null,
        }),
      ).toEqual(refused);
    }
    expect(await checkIn(pool, f.scope, m1Sub, f.roomId)).toEqual(refused);
    expect(await checkIn(pool, f.scope, adminSub, f.roomId)).toEqual(refused);
    expect(
      await applyProviderCheckIn(
        pool,
        f.scope,
        { member: { kind: "sub", value: m1Sub }, roomCode: "D01" },
        new Date(),
        new Date(),
        "mock",
      ),
    ).toBe("skip_room_disabled");
    expect(await postMessage(pool, f.scope, m1Sub, "member", f.roomId, "hi")).toMatchObject(
      refused,
    );
    expect(
      await count(
        "select count(*)::int as n from seats where room_id = $1 and occupant_id is not null",
        [f.roomId],
      ),
    ).toBe(0);
  });

  it("moveSeat is refused with 422 room_disabled (raced disable, trigger bypassed)", async () => {
    const f = await occupiedRoom();
    const c = await pool.connect();
    try {
      await c.query("set session_replication_role = replica");
      await c.query("update rooms set disabled_at = now(), disabled_by = 'x' where id = $1", [
        f.roomId,
      ]);
      await c.query("set session_replication_role = origin");
    } finally {
      c.release();
    }
    expect(await moveSeat(pool, f.scope, await subOf(f.m1), f.seat2)).toEqual(refused);
  });

  it("removing an occupant and unplacing a device stay possible; seats can be added", async () => {
    const f = await disabledWorld();
    const adminSub = await subOf(f.admin);
    expect(
      await setOccupant(pool, f.scope, adminSub, f.seat2, {
        memberId: null,
        expectedOccupantId: null,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await placeDevice(pool, f.scope, adminSub, "admin", f.secondary, {
        seatId: null,
        role: "secondary",
        expectedSeatId: null,
      }),
    ).toMatchObject({ ok: true });
  });

  it("race (a): an assign holding the member and room share commits first, then the disable releases it", async () => {
    const f = await occupiedRoom();
    await pool.query(
      `update devices set seat_id = null, role = 'secondary' where org_id = '${f.orgId}';
       update seats set occupant_id = null where id = '${f.seat1}'`,
    );
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query("select id from members where id = $1 for share", [f.m2]);
      await holder.query("select id from rooms where id = $1 for share", [f.roomId]);
      await holder.query("update seats set occupant_id = $2 where id = $1", [f.seat2, f.m2]);
      const pending = disableRoom(pool, f.scope, randomUUID(), f.roomId);
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      await holder.query("commit");
      expect((await pending).ok).toBe(true);
    } finally {
      holder.release();
    }
    expect(
      await count(
        "select count(*)::int as n from seats where room_id = $1 and occupant_id is not null",
        [f.roomId],
      ),
    ).toBe(0);
  });

  it("race (b): the disable holds the room first, the waiting assign gets room_disabled", async () => {
    const f = await occupiedRoom();
    await pool.query(
      `update devices set seat_id = null, role = 'secondary' where org_id = '${f.orgId}';
       update seats set occupant_id = null where id = '${f.seat1}'`,
    );
    const adminSub = await subOf(f.admin);
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query(
        "update rooms set disabled_at = now(), disabled_by = 'x', updated_at = now() where id = $1",
        [f.roomId],
      );
      const pending = setOccupant(pool, f.scope, adminSub, f.seat2, {
        memberId: f.m2,
        expectedOccupantId: null,
      });
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      await holder.query("commit");
      expect(await pending).toEqual(refused);
    } finally {
      holder.release();
    }
    expect(
      await count(
        "select count(*)::int as n from seats where room_id = $1 and occupant_id is not null",
        [f.roomId],
      ),
    ).toBe(0);
  });

  it("disable vs deactivateMember of the acting Admin: both finish, no deadlock", async () => {
    for (let i = 0; i < 5; i++) {
      const f = await occupiedRoom();
      const adminSub = await subOf(f.admin);
      const [d, m] = await Promise.all([
        disableRoom(pool, f.scope, adminSub, f.roomId),
        deactivateMember(pool, f.scope, randomUUID(), f.admin, true),
      ]);
      expect(d.ok).toBe(true);
      expect(m.ok).toBe(true);
    }
  });
});

describe("read paths of a disabled room (db)", () => {
  const NOT_FOUND = { ok: false, status: 404, code: "not_found" };
  const filter = () => {
    const r = parseSearchQuery(new URLSearchParams("q=D01&kind=seat"));
    if (!r.ok) throw new Error("bad query");
    return r.value;
  };

  async function world() {
    const f = await occupiedRoom();
    const msg = Number(
      (await pool.query("select id from chat_message where room_id = $1", [f.roomId])).rows[0].id,
    );
    await disableRoom(pool, f.scope, randomUUID(), f.roomId);
    return { ...f, msg };
  }

  it("User: 404 or absent on every read; Manager and Admin still find the room", async () => {
    const w = await world();
    const sub = await subOf(w.m1);
    for (const tier of ["user", "manager", "admin"] as const) {
      const hidden = tier === "user";
      const seats = await listRoomSeats(pool, w.scope, sub, tier, w.roomId);
      const seat = await getSeat(pool, w.scope, sub, tier, w.seat1);
      const presence = await listRoomPresence(pool, w.scope, tier, w.roomId);
      const layout = await getRoomLayout(pool, w.scope, sub, w.roomId, tier);
      const chat = await listMessages(pool, w.scope, sub, "member", tier, w.roomId, { limit: 50 });
      const read = await markRead(pool, w.scope, sub, "member", tier, w.roomId, "1");
      const del = await deleteMessage(pool, w.scope, sub, "member", tier, w.roomId, String(w.msg));
      const events = await roomInOrg(pool, w.scope, tier, w.roomId);
      const hits = await search(pool, w.scope, filter(), { sub, tier });
      const found = hits.seats?.items.length ?? 0;
      if (hidden) {
        expect(seats).toMatchObject(NOT_FOUND);
        expect(seat).toMatchObject(NOT_FOUND);
        expect(presence).toMatchObject(NOT_FOUND);
        expect(layout).toMatchObject({ ok: false });
        expect(chat).toMatchObject(NOT_FOUND);
        expect(read).toMatchObject(NOT_FOUND);
        expect(del).toMatchObject(NOT_FOUND);
        expect(events).toBe(false);
        expect(found).toBe(0);
      } else {
        expect(seats.ok).toBe(true);
        expect(seat.ok).toBe(true);
        expect(presence.ok).toBe(true);
        expect(layout.ok).toBe(true);
        expect(chat.ok).toBe(true);
        expect(events).toBe(true);
        expect(found).toBe(2);
      }
    }
  });

  it("Dashboard totals and rooms, and the seats export, leave the room out for every tier", async () => {
    const f = await occupiedRoom();
    const other = await addRoom(pool, f.orgId, "D02", { seatCounter: 1 });
    await addSeat(pool, f.orgId, other, "D02", 1);
    await disableRoom(pool, f.scope, randomUUID(), f.roomId);
    const dash = await getDashboard(pool, f.scope, { includeHolders: false });
    expect(dash.totals).toMatchObject({ rooms: 1, seats: 1, occupied: 0 });
    expect(dash.rooms.map((r) => r.code)).toEqual(["D02"]);
    const csv = await exportRows(pool, f.scope, "seats");
    expect(csv.rows.map((r) => r[0])).toEqual(["D02"]);
  });

  it("enable: a User sees the room again, with empty seats", async () => {
    const w = await world();
    const sub = await subOf(w.m1);
    await enableRoom(pool, w.scope, randomUUID(), w.roomId);
    const seats = await listRoomSeats(pool, w.scope, sub, "user", w.roomId);
    expect(seats.ok && seats.value.items.every((s) => s.occupant === null)).toBe(true);
    expect(await listRooms(pool, w.scope, "user")).toHaveLength(1);
  });
});

describe("disable stops the jukebox (db)", () => {
  afterEach(() => {
    globalThis.__simapPlayback = undefined;
  });

  it("disable while playing leaves the store stopped with the resume track and keeps the playlist; a second disable stays stopped", async () => {
    const o = newOrg();
    const roomId = await addRoom(pool, o.orgId, "J01");
    const sub = randomUUID();
    const t = (
      await pool.query(
        `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
           licence_confirmed_by, licence_confirmed_at, uploaded_by)
         values ($1, 'T', 'mp3', 1000, 10, $2, $3, $4, now(), $4) returning id`,
        [o.orgId, `drive${randomUUID().replaceAll("-", "")}`, "d".repeat(64), sub],
      )
    ).rows[0].id as string;
    await pool.query(
      "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, 0)",
      [o.orgId, roomId, t],
    );
    const deps = getPlayback();
    deps.store.set(o.orgId, roomId, {
      status: "playing",
      trackId: t,
      startedAtMs: Date.now(),
      list: [{ trackId: t, durationMs: 1000 }],
    });
    expect((await disableRoom(pool, o.scope, sub, roomId)).ok).toBe(true);
    expect(deps.store.get(o.orgId, roomId)).toEqual({ status: "stopped", resumeTrackId: t });
    expect(
      await count("select count(*)::int as n from jukebox_playlist_entries where room_id = $1", [
        roomId,
      ]),
    ).toBe(1);
    expect((await disableRoom(pool, o.scope, sub, roomId)).ok).toBe(true);
    expect(deps.store.get(o.orgId, roomId)).toEqual({ status: "stopped", resumeTrackId: t });
  });
});
