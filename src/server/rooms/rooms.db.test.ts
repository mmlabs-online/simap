import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { validateRoomCreate, validateRoomPatch } from "@/lib/validate/room";
import { withTx } from "@/server/db/tx";
import { getLounge } from "@/server/music/lounge-store";
import { getPlayback } from "@/server/music/playback-store";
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
import {
  allocateSeatSeq,
  createRoom,
  deleteRoom,
  getDeleteImpact,
  listRooms,
  updateRoom,
} from "./rooms";

const signal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signal(...a),
}));

let pool: pg.Pool;
const actor = () => randomUUID();

const create = (code: string, name = "Phòng C302") => {
  const v = validateRoomCreate({ code, name });
  if (!v.ok) throw new Error("bad fixture");
  return v.value;
};
const patch = (body: unknown) => {
  const v = validateRoomPatch(body);
  if (!v.ok) throw new Error("bad fixture");
  return v.value;
};
const count = async (sql: string, values: unknown[]) =>
  (await pool.query(sql, values)).rows[0].n as number;
const auditCount = (orgId: string, action: string) =>
  count("select count(*)::int as n from audit_log where org_id = $1 and action = $2", [
    orgId,
    action,
  ]);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("rooms (db)", () => {
  describe("case 1: room codes", () => {
    it("same code in two orgs succeeds", async () => {
      const a = newOrg();
      const b = newOrg();
      const ra = await createRoom(pool, a.scope, actor(), create("C302"));
      const rb = await createRoom(pool, b.scope, actor(), create("C302"));
      expect(ra.ok).toBe(true);
      expect(rb.ok).toBe(true);
      const listA = await listRooms(pool, a.scope, "admin");
      const listB = await listRooms(pool, b.scope, "admin");
      expect(listA).toHaveLength(1);
      expect(listB).toHaveLength(1);
      expect(listA[0]).toMatchObject({
        code: "C302",
        name: "Phòng C302",
        description: null,
        floor: null,
        seatCount: 0,
        occupiedCount: 0,
      });
      expect(ra.ok && listA[0]!.id).toBe(ra.ok && ra.value.id);
      expect(rb.ok && listB[0]!.id).toBe(rb.ok && rb.value.id);
    });

    it("createRoom stays a plain room: grid null, layout_version 0, audit meta { code } exactly", async () => {
      const a = newOrg();
      const r = await createRoom(pool, a.scope, actor(), create("PLAIN"));
      const id = r.ok ? r.value.id : "";
      const row = (
        await pool.query("select grid_w, grid_h, layout_version from rooms where id = $1", [id])
      ).rows[0];
      expect(row).toEqual({ grid_w: null, grid_h: null, layout_version: 0 });
      const meta = (
        await pool.query(
          "select meta from audit_log where org_id = $1 and action = 'room.create'",
          [a.orgId],
        )
      ).rows[0].meta;
      expect(meta).toEqual({ code: "PLAIN" });
    });

    it("duplicate code in one org -> 409 room_code_taken", async () => {
      const a = newOrg();
      expect((await createRoom(pool, a.scope, actor(), create("C302"))).ok).toBe(true);
      const dup = await createRoom(pool, a.scope, actor(), create("C302"));
      expect(dup).toEqual({ ok: false, status: 409, code: "room_code_taken" });
      expect(await listRooms(pool, a.scope, "admin")).toHaveLength(1);
      expect(await auditCount(a.orgId, "room.create")).toBe(1);
    });

    it("duplicate differing only by case -> 409", async () => {
      const a = newOrg();
      expect((await createRoom(pool, a.scope, actor(), create("C302"))).ok).toBe(true);
      const lower = await createRoom(pool, a.scope, actor(), create(" c302"));
      expect(lower).toEqual({ ok: false, status: 409, code: "room_code_taken" });
      const other = await createRoom(pool, a.scope, actor(), create("D101"));
      expect(other.ok).toBe(true);
      const id = other.ok ? other.value.id : "";
      const upd = await updateRoom(pool, a.scope, actor(), id, patch({ code: "c302" }));
      expect(upd).toEqual({ ok: false, status: 409, code: "room_code_taken" });
      const rows = await listRooms(pool, a.scope, "admin");
      expect(rows.map((r) => r.code)).toEqual(["C302", "D101"]);
    });
  });

  describe("case 2: rename", () => {
    it("rewrites every seat code including seq >= 100", async () => {
      const a = newOrg();
      const roomId = await addRoom(pool, a.orgId, "C302", { seatCounter: 120 });
      const otherRoom = await addRoom(pool, a.orgId, "D101", { seatCounter: 1 });
      for (const s of [1, 7, 100, 120]) await addSeat(pool, a.orgId, roomId, "C302", s);
      await addSeat(pool, a.orgId, otherRoom, "D101", 1);

      const r = await updateRoom(pool, a.scope, actor(), roomId, patch({ code: "C303" }));
      expect(r.ok).toBe(true);
      const { rows } = await pool.query(
        "select code from seats where org_id = $1 and room_id = $2 order by seq",
        [a.orgId, roomId],
      );
      expect(rows.map((x) => x.code)).toEqual(["C303-01", "C303-07", "C303-100", "C303-120"]);
      const other = await pool.query("select code from seats where org_id = $1 and room_id = $2", [
        a.orgId,
        otherRoom,
      ]);
      expect(other.rows.map((x) => x.code)).toEqual(["D101-01"]);
      const audit = await pool.query(
        "select meta from audit_log where org_id = $1 and action = 'room.update' and entity_id = $2",
        [a.orgId, roomId],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].meta).toMatchObject({ from: "C302", to: "C303", seats: 4 });
    });

    it("is one transaction: a seat code conflict rolls back the room code", async () => {
      const a = newOrg();
      const roomId = await addRoom(pool, a.orgId, "C302", { seatCounter: 2 });
      const strayRoom = await addRoom(pool, a.orgId, "D101", { seatCounter: 1 });
      await addSeat(pool, a.orgId, roomId, "C302", 1);
      await addSeat(pool, a.orgId, roomId, "C302", 2);
      await addSeat(pool, a.orgId, strayRoom, "D101", 1, { code: "C309-01" });

      const r = await updateRoom(pool, a.scope, actor(), roomId, patch({ code: "C309" }));
      expect(r).toEqual({ ok: false, status: 409, code: "room_code_taken" });
      const room = await pool.query("select code from rooms where org_id = $1 and id = $2", [
        a.orgId,
        roomId,
      ]);
      expect(room.rows[0].code).toBe("C302");
      const seats = await pool.query(
        "select code from seats where org_id = $1 and room_id = $2 order by seq",
        [a.orgId, roomId],
      );
      expect(seats.rows.map((x) => x.code)).toEqual(["C302-01", "C302-02"]);
      expect(await auditCount(a.orgId, "room.update")).toBe(0);
    });
  });

  describe("case 3: seat counter (D30)", () => {
    it("keeps growing after a seat is deleted", async () => {
      const a = newOrg();
      const created = await createRoom(pool, a.scope, actor(), create("C302"));
      const roomId = created.ok ? created.value.id : "";
      const seqs: number[] = [];
      for (let i = 0; i < 2; i++) {
        await withTx(pool, async (c) => {
          const s = await allocateSeatSeq(c, a.scope, roomId);
          seqs.push(s!.seq);
          await c.query("insert into seats (org_id, room_id, seq, code) values ($1, $2, $3, $4)", [
            a.orgId,
            roomId,
            s!.seq,
            `${s!.roomCode}-0${s!.seq}`,
          ]);
        });
      }
      expect(seqs).toEqual([1, 2]);
      await pool.query("delete from seats where org_id = $1 and room_id = $2 and seq = 2", [
        a.orgId,
        roomId,
      ]);
      const third = await withTx(pool, (c) => allocateSeatSeq(c, a.scope, roomId));
      expect(third?.seq).toBe(3);
      const counter = () =>
        count("select seat_counter as n from rooms where org_id = $1 and id = $2", [
          a.orgId,
          roomId,
        ]);
      expect(await counter()).toBe(3);
      const foreign = await withTx(pool, (c) => allocateSeatSeq(c, newOrg().scope, roomId));
      expect(foreign).toBeNull();
      expect(await counter()).toBe(3);
    });
  });

  describe("case 4: delete", () => {
    const seedOccupied = async (orgId: string) => {
      const roomId = await addRoom(pool, orgId, "C302", { seatCounter: 2 });
      const member = await addMember(pool, orgId);
      const seatId = await addSeat(pool, orgId, roomId, "C302", 1, { occupantId: member });
      const deviceId = await addDevice(pool, orgId, member, seatId, "primary");
      return { roomId, member, seatId, deviceId };
    };

    it("plain delete with an occupant -> 409 room_not_empty", async () => {
      const a = newOrg();
      const { roomId, seatId, deviceId } = await seedOccupied(a.orgId);
      const r = await deleteRoom(pool, a.scope, actor(), roomId, false);
      expect(r).toEqual({ ok: false, status: 409, code: "room_not_empty" });
      expect(await count("select count(*)::int as n from rooms where id = $1", [roomId])).toBe(1);
      expect(await count("select count(*)::int as n from seats where id = $1", [seatId])).toBe(1);
      expect(
        await count("select count(*)::int as n from devices where id = $1 and seat_id = $2", [
          deviceId,
          seatId,
        ]),
      ).toBe(1);
      expect(await auditCount(a.orgId, "room.delete")).toBe(0);
      expect(await auditCount(a.orgId, "seat.delete")).toBe(0);
      expect(await auditCount(a.orgId, "seat.release")).toBe(0);
    });

    it("forced delete with an occupant and a primary device passes the deferred trigger at COMMIT", async () => {
      const a = newOrg();
      const { roomId, member, deviceId } = await seedOccupied(a.orgId);
      const freeSeat = await addSeat(pool, a.orgId, roomId, "C302", 2);
      await addPendingRequest(pool, a.orgId, freeSeat, member);

      const r = await deleteRoom(pool, a.scope, actor(), roomId, true);
      expect(r).toEqual({ ok: true, value: null });
      expect(await count("select count(*)::int as n from rooms where id = $1", [roomId])).toBe(0);
      expect(await count("select count(*)::int as n from seats where room_id = $1", [roomId])).toBe(
        0,
      );
      expect(
        await count("select count(*)::int as n from seat_requests where org_id = $1", [a.orgId]),
      ).toBe(0);
      const dev = await pool.query("select seat_id, role from devices where id = $1", [deviceId]);
      expect(dev.rows[0]).toEqual({ seat_id: null, role: "secondary" });
      const audit = await pool.query(
        "select entity_id, meta from audit_log where org_id = $1 and action = 'room.delete'",
        [a.orgId],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].entity_id).toBe(roomId);
      expect(audit.rows[0].meta).toEqual({
        code: "C302",
        seats: 2,
        devices: 1,
        pending: 1,
        forced: true,
      });
    });

    it("forced delete writes one seat.release per occupied seat and one seat.delete per seat", async () => {
      const a = newOrg();
      const { roomId, member, seatId } = await seedOccupied(a.orgId);
      const freeSeat = await addSeat(pool, a.orgId, roomId, "C302", 2);
      const r = await deleteRoom(pool, a.scope, actor(), roomId, true);
      expect(r).toEqual({ ok: true, value: null });
      const rows = async (action: string) =>
        (
          await pool.query(
            "select entity_id, meta from audit_log where org_id = $1 and action = $2 order by entity_id",
            [a.orgId, action],
          )
        ).rows;
      const del = await rows("seat.delete");
      expect(del.map((x) => x.entity_id).sort()).toEqual([seatId, freeSeat].sort());
      expect(del.every((x) => x.meta.roomId === roomId && x.meta.reason === "room_deleted")).toBe(
        true,
      );
      const rel = await rows("seat.release");
      expect(rel).toHaveLength(1);
      expect(rel[0].entity_id).toBe(seatId);
      expect(rel[0].meta).toMatchObject({
        code: expect.any(String),
        room: "C302",
        roomId,
        previousOccupantId: member,
        reason: "room_deleted",
      });
      expect(await auditCount(a.orgId, "room.delete")).toBe(1);
    });

    it("plain delete of a room with free seats writes one seat.delete per seat and no seat.release", async () => {
      const a = newOrg();
      const roomId = await addRoom(pool, a.orgId, "C303", { seatCounter: 2 });
      await addSeat(pool, a.orgId, roomId, "C303", 1);
      await addSeat(pool, a.orgId, roomId, "C303", 2);
      const r = await deleteRoom(pool, a.scope, actor(), roomId, false);
      expect(r).toEqual({ ok: true, value: null });
      expect(await auditCount(a.orgId, "seat.delete")).toBe(2);
      expect(await auditCount(a.orgId, "seat.release")).toBe(0);
    });

    it("negative control: an occupant change without demote fails at COMMIT", async () => {
      const a = newOrg();
      const { seatId } = await seedOccupied(a.orgId);
      const other = await addMember(pool, a.orgId);
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("update seats set occupant_id = $3 where org_id = $1 and id = $2", [
          a.orgId,
          seatId,
          other,
        ]);
        await expect(c.query("commit")).rejects.toMatchObject({
          code: "23514",
          constraint: "devices_primary_owner_is_occupant",
        });
      } finally {
        await c.query("rollback").catch(() => {});
        c.release();
      }
    });

    it("plain delete waits for a concurrent occupant change and then refuses", async () => {
      const a = newOrg();
      const roomId = await addRoom(pool, a.orgId, "C302", { seatCounter: 1 });
      const seatId = await addSeat(pool, a.orgId, roomId, "C302", 1);
      const member = await addMember(pool, a.orgId);
      const holder = await pool.connect();
      try {
        await holder.query("begin");
        await holder.query("update seats set occupant_id = $3 where org_id = $1 and id = $2", [
          a.orgId,
          seatId,
          member,
        ]);
        const pending = deleteRoom(pool, a.scope, actor(), roomId, false);
        const waited = await waitForLockWait(pool, 3000);
        await holder.query("commit");
        const r = await pending;
        expect(waited).toBe(true);
        expect(r).toEqual({ ok: false, status: 409, code: "room_not_empty" });
        expect(await count("select count(*)::int as n from rooms where id = $1", [roomId])).toBe(1);
        expect(
          await count("select count(*)::int as n from seats where id = $1 and occupant_id = $2", [
            seatId,
            member,
          ]),
        ).toBe(1);
      } finally {
        await holder.query("rollback").catch(() => {});
        holder.release();
      }
    });

    it.each(["cancelled", "rejected"])(
      "delete vs request race: a request %s while forced room delete waits is not notified",
      async (status) => {
        const a = newOrg();
        const roomId = await addRoom(pool, a.orgId, "C302", { seatCounter: 2 });
        const seat1 = await addSeat(pool, a.orgId, roomId, "C302", 1);
        const seat2 = await addSeat(pool, a.orgId, roomId, "C302", 2);
        const memberA = await addMember(pool, a.orgId);
        const memberB = await addMember(pool, a.orgId);
        const r1 = await addPendingRequest(pool, a.orgId, seat1, memberA);
        await addPendingRequest(pool, a.orgId, seat2, memberB);
        const holder = await pool.connect();
        try {
          await holder.query("begin");
          await holder.query("select id from seat_requests where id = $1 for update", [r1]);
          await holder.query(
            "update seat_requests set status = $2, decided_at = now() where id = $1",
            [r1, status],
          );
          const pending = deleteRoom(pool, a.scope, actor(), roomId, true);
          const waited = await waitForLockWait(pool, 3000);
          await holder.query("commit");
          const r = await pending;
          expect(waited).toBe(true);
          expect(r.ok).toBe(true);
          expect(await count("select count(*)::int as n from rooms where id = $1", [roomId])).toBe(
            0,
          );
          const notified = (member: string) =>
            count(
              "select count(*)::int as n from notifications where org_id = $1 and member_id = $2 and kind = 'seat_request_rejected'",
              [a.orgId, member],
            );
          expect(await notified(memberA)).toBe(0);
          expect(await notified(memberB)).toBe(1);
        } finally {
          await holder.query("rollback").catch(() => {});
          holder.release();
        }
      },
    );
  });

  describe("case 5: other org's room id", () => {
    it("-> 404 for update and delete", async () => {
      const a = newOrg();
      const b = newOrg();
      const roomId = await addRoom(pool, b.orgId, "C302");
      const nf = { ok: false, status: 404, code: "not_found" };
      expect(await updateRoom(pool, a.scope, actor(), roomId, patch({ name: "X" }))).toEqual(nf);
      expect(await updateRoom(pool, a.scope, actor(), roomId, patch({ code: "Z9" }))).toEqual(nf);
      expect(await deleteRoom(pool, a.scope, actor(), roomId, false)).toEqual(nf);
      expect(await deleteRoom(pool, a.scope, actor(), roomId, true)).toEqual(nf);
      expect(await getDeleteImpact(pool, a.scope, roomId)).toEqual(nf);
      const room = await pool.query("select code, name from rooms where id = $1", [roomId]);
      expect(room.rows).toEqual([{ code: "C302", name: "Room C302" }]);
      expect(
        await count("select count(*)::int as n from audit_log where org_id = $1", [a.orgId]),
      ).toBe(0);
    });
  });
});

describe("delete drops the jukebox state (db)", () => {
  afterEach(() => {
    globalThis.__simapPlayback = undefined;
  });

  it("delete of a playing room removes the store key; its entries are gone (cascade)", async () => {
    const a = newOrg();
    const roomId = await addRoom(pool, a.orgId, "J01");
    const sub = randomUUID();
    const t = (
      await pool.query(
        `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
           licence_confirmed_by, licence_confirmed_at, uploaded_by)
         values ($1, 'T', 'mp3', 1000, 10, $2, $3, $4, now(), $4) returning id`,
        [a.orgId, `drive${randomUUID().replaceAll("-", "")}`, "e".repeat(64), sub],
      )
    ).rows[0].id as string;
    await pool.query(
      "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, 0)",
      [a.orgId, roomId, t],
    );
    const deps = getPlayback();
    deps.store.set(a.orgId, roomId, {
      status: "playing",
      trackId: t,
      startedAtMs: Date.now(),
      list: [{ trackId: t, durationMs: 1000 }],
    });
    expect((await deleteRoom(pool, a.scope, actor(), roomId, false)).ok).toBe(true);
    expect(deps.store.get(a.orgId, roomId)).toBeUndefined();
    const n = await pool.query(
      "select count(*)::int as n from jukebox_playlist_entries where room_id = $1",
      [roomId],
    );
    expect(n.rows[0].n).toBe(0);
  });
});

describe("music lounge mark (db)", () => {
  beforeEach(() => signal.mockReset());
  afterEach(() => {
    globalThis.__simapLounge = undefined;
  });
  const flag = async (roomId: string) =>
    (await pool.query("select music_lounge from rooms where id = $1", [roomId])).rows[0]
      .music_lounge as boolean;
  const queue = { workDate: "2099-01-01", headStartedAtMs: 1, items: [] as never[] };

  it("mark then unmark sets the column, returns it in the DTO and audits {from, to}", async () => {
    const a = newOrg();
    const roomId = await addRoom(pool, a.orgId, "L01");
    const on = await updateRoom(pool, a.scope, actor(), roomId, patch({ musicLounge: true }));
    expect(on).toMatchObject({ ok: true, value: { musicLounge: true } });
    expect(await flag(roomId)).toBe(true);
    const off = await updateRoom(pool, a.scope, actor(), roomId, patch({ musicLounge: false }));
    expect(off).toMatchObject({ ok: true, value: { musicLounge: false } });
    expect(await flag(roomId)).toBe(false);
    const rows = await pool.query(
      "select meta from audit_log where org_id = $1 and action = 'room.music_lounge' order by created_at, id",
      [a.orgId],
    );
    expect(rows.rows.map((r) => r.meta)).toEqual([
      { from: false, to: true },
      { from: true, to: false },
    ]);
    expect(await auditCount(a.orgId, "room.update")).toBe(0);
    expect(signal).toHaveBeenCalledTimes(2);
  });

  it("an unchanged flag leaves updated_at and the audit log alone and returns 200", async () => {
    const a = newOrg();
    const roomId = await addRoom(pool, a.orgId, "L02");
    const before = (await pool.query("select updated_at from rooms where id = $1", [roomId]))
      .rows[0].updated_at;
    const r = await updateRoom(pool, a.scope, actor(), roomId, patch({ musicLounge: false }));
    expect(r).toMatchObject({ ok: true, value: { musicLounge: false } });
    const after = (await pool.query("select updated_at from rooms where id = $1", [roomId])).rows[0]
      .updated_at;
    expect(after).toEqual(before);
    expect(
      await count("select count(*)::int as n from audit_log where org_id = $1", [a.orgId]),
    ).toBe(0);
    expect(signal).not.toHaveBeenCalled();
  });

  it("another org's room is 404 and its flag stays", async () => {
    const a = newOrg();
    const b = newOrg();
    const roomId = await addRoom(pool, a.orgId, "L03");
    const r = await updateRoom(pool, b.scope, actor(), roomId, patch({ musicLounge: true }));
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await flag(roomId)).toBe(false);
  });

  it("unmark empties a stored lounge queue and signals", async () => {
    const a = newOrg();
    const roomId = await addRoom(pool, a.orgId, "L04");
    await updateRoom(pool, a.scope, actor(), roomId, patch({ musicLounge: true }));
    getLounge().set(a.orgId, roomId, queue);
    signal.mockReset();
    await updateRoom(pool, a.scope, actor(), roomId, patch({ musicLounge: false }));
    expect(getLounge().get(a.orgId, roomId)).toBeUndefined();
    expect(signal).toHaveBeenCalledWith(a.orgId, roomId, "music");
  });

  it("a failed transaction keeps the column and the queue and sends no signal", async () => {
    const a = newOrg();
    await addRoom(pool, a.orgId, "L05");
    const roomId = await addRoom(pool, a.orgId, "L06");
    await pool.query("update rooms set music_lounge = true where id = $1", [roomId]);
    getLounge().set(a.orgId, roomId, queue);
    const r = await updateRoom(
      pool,
      a.scope,
      actor(),
      roomId,
      patch({ code: "L05", musicLounge: false }),
    );
    expect(r).toEqual({ ok: false, status: 409, code: "room_code_taken" });
    expect(await flag(roomId)).toBe(true);
    expect(getLounge().get(a.orgId, roomId)).toBe(queue);
    expect(signal).not.toHaveBeenCalled();
  });
});
