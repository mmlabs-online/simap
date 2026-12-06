import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDevice,
  addMember,
  addRoom,
  addSeat,
  addTransfer,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import { bulkAssign, bulkDelete, bulkPlace, bulkReturn, bulkTakeBack, bulkTransfer } from "./bulk";

let pool: pg.Pool;

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const subOf = async (memberId: string) =>
  (await one("select sub from members where id = $1", [memberId])).sub as string;
const audit = async (orgId: string, action: string) =>
  (
    await pool.query(
      "select entity_id, meta, actor_sub from audit_log where org_id = $1 and action = $2 order by entity_id",
      [orgId, action],
    )
  ).rows;
const exists = async (id: string) =>
  (await pool.query("select 1 from devices where id = $1", [id])).rowCount === 1;
const owner = async (id: string) =>
  (await one("select owner_id from devices where id = $1", [id])).owner_id;
const notes = async (memberId: string) =>
  (
    await pool.query(
      "select payload, entity_id from notifications where member_id = $1 and kind = 'device_import_assigned'",
      [memberId],
    )
  ).rows;
const inventory = async (orgId: string) => addDevice(pool, orgId, null, null, "secondary");

async function world() {
  const o = newOrg();
  const admin = await addMember(pool, o.orgId);
  const target = await addMember(pool, o.orgId);
  const room = await addRoom(pool, o.orgId, "A", { seatCounter: 2 });
  const seat = await addSeat(pool, o.orgId, room, "A", 1, { occupantId: target });
  return { ...o, admin, target, seat, sAdmin: await subOf(admin) };
}

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const GHOST = () => randomUUID();

describe("bulk devices (db): assign", () => {
  it("mixed selection writes only the inventory devices, one device.assign audit row each; one notification with count 2", async () => {
    const w = await world();
    const other = newOrg();
    const i1 = await inventory(w.orgId);
    const i2 = await inventory(w.orgId);
    const ownedId = await ownedDevice(w);
    const pending = await inventory(w.orgId);
    await pendingReturn(w, pending);
    const foreign = await inventory(other.orgId);
    const unknown = GHOST();
    const ids = [i1, ownedId, unknown, i2, pending, foreign];
    const r = await bulkAssign(pool, w.scope, w.sAdmin, ids, {
      memberId: w.target,
      note: "Máy mới",
      expiresOn: "2030-01-31",
    });
    expect(r).toEqual({
      ok: true,
      value: {
        action: "assign",
        requested: 6,
        done: [{ id: i1 }, { id: i2 }],
        skipped: [
          { id: ownedId, code: "device_owned" },
          { id: unknown, code: "not_found" },
          { id: pending, code: "handoff_pending" },
          { id: foreign, code: "not_found" },
        ],
      },
    });
    expect(await owner(i1)).toBe(w.target);
    expect(await owner(foreign)).toBeNull();
    const rows = await audit(w.orgId, "device.assign");
    expect(rows.map((x) => x.entity_id).sort()).toEqual([i1, i2].sort());
    expect(rows[0].meta).toMatchObject({
      memberId: w.target,
      note: "Máy mới",
      expiresOn: "2030-01-31",
    });
    expect(rows[0].actor_sub).toBe(w.sAdmin);
    expect(await audit(other.orgId, "device.assign")).toHaveLength(0);
    const n = await notes(w.target);
    expect(n).toHaveLength(1);
    expect(n[0].payload).toEqual({ count: 2 });
    expect(n[0].entity_id).toBe(i1);
  });

  it("an Admin assigning to themselves: devices done, no notification", async () => {
    const w = await world();
    const d = await inventory(w.orgId);
    const r = await bulkAssign(pool, w.scope, w.sAdmin, [d], {
      memberId: w.admin,
      note: null,
      expiresOn: null,
    });
    expect(r.ok && r.value.done).toEqual([{ id: d }]);
    expect(await notes(w.admin)).toHaveLength(0);
  });

  it("an inactive target member is member_not_assignable and nothing is written", async () => {
    const w = await world();
    const d = await inventory(w.orgId);
    await pool.query("update members set status = 'deactivated' where id = $1", [w.target]);
    const r = await bulkAssign(pool, w.scope, w.sAdmin, [d], {
      memberId: w.target,
      note: null,
      expiresOn: null,
    });
    expect(r).toEqual({ ok: false, status: 422, code: "member_not_assignable" });
    expect(await owner(d)).toBeNull();
    expect(await audit(w.orgId, "device.assign")).toHaveLength(0);
  });
});

/** A pending handoff on an inventory device (a state only a race can produce; the check must still hold). */
async function pendingReturn(w: { orgId: string; target: string }, deviceId: string) {
  await pool.query(
    `insert into device_handoffs (org_id, device_id, kind, from_member_id, requested_by_id)
     values ($1, $2, 'return', $3, $3)`,
    [w.orgId, deviceId, w.target],
  );
}

async function ownedDevice(w: Awaited<ReturnType<typeof world>>) {
  const d = await inventory(w.orgId);
  await pool.query("update devices set owner_id = $2 where id = $1", [d, w.target]);
  return d;
}

describe("bulk devices (db): take back", () => {
  it("placed device with a pending transfer is cancelled and taken back; pending return and inventory device are skipped", async () => {
    const w = await world();
    const to = await addMember(pool, w.orgId);
    const placed = await addDevice(pool, w.orgId, w.target, w.seat, "primary");
    await addTransfer(pool, w.orgId, placed, w.target, to);
    const withReturn = await ownedDevice(w);
    await pendingReturn(w, withReturn);
    const inv = await inventory(w.orgId);
    const r = await bulkTakeBack(pool, w.scope, w.sAdmin, [placed, withReturn, inv, GHOST()]);
    expect(r.ok && r.value.done).toEqual([{ id: placed }]);
    expect(r.ok && r.value.skipped.slice(0, 2)).toEqual([
      { id: withReturn, code: "handoff_pending" },
      { id: inv, code: "device_unowned" },
    ]);
    const d = await one("select owner_id, seat_id from devices where id = $1", [placed]);
    expect(d).toEqual({ owner_id: null, seat_id: null });
    expect((await one("select occupant_id from seats where id = $1", [w.seat])).occupant_id).toBe(
      w.target,
    );
    expect(await audit(w.orgId, "device.transfer_cancel")).toHaveLength(1);
    const tb = await audit(w.orgId, "device.return_take_back");
    expect(tb).toHaveLength(1);
    expect(tb[0].meta).toMatchObject({ fromMemberId: w.target, byAdmin: true });
  });
});

describe("bulk devices (db): delete", () => {
  it("deletes inventory devices; owned, placed and pending-handoff devices are skipped; other-org survives", async () => {
    const w = await world();
    const other = newOrg();
    const inv = await inventory(w.orgId);
    const owned = await ownedDevice(w);
    const placed = await addDevice(pool, w.orgId, w.target, w.seat, "primary");
    const pending = await inventory(w.orgId);
    await pendingReturn(w, pending);
    const foreign = await inventory(other.orgId);
    const r = await bulkDelete(pool, w.scope, w.sAdmin, [inv, owned, placed, pending, foreign]);
    expect(r.ok && r.value).toEqual({
      action: "delete",
      requested: 5,
      done: [{ id: inv }],
      skipped: [
        { id: owned, code: "device_owned" },
        { id: placed, code: "device_owned" },
        { id: pending, code: "handoff_pending" },
        { id: foreign, code: "not_found" },
      ],
    });
    expect(await exists(inv)).toBe(false);
    expect(await exists(owned)).toBe(true);
    expect(await exists(foreign)).toBe(true);
    const rows = await audit(w.orgId, "device.delete");
    expect(rows.map((x) => x.entity_id)).toEqual([inv]);
  });

  it("a 1,000-id run of mostly unknown ids finishes under the budget", async () => {
    const w = await world();
    const ids = Array.from({ length: 1000 }, GHOST);
    const t = Date.now();
    const r = await bulkDelete(pool, w.scope, w.sAdmin, ids);
    expect(Date.now() - t).toBeLessThan(25_000);
    expect(r.ok && r.value.skipped.every((s) => s.code === "not_found")).toBe(true);
    expect(r.ok && r.value.skipped).toHaveLength(1000);
  });
});

/** SIM-134: a holder, a recipient, a Manager (for return notifications) and a seat the holder occupies. */
async function holderWorld() {
  const o = newOrg();
  const holder = await addMember(pool, o.orgId);
  const recipient = await addMember(pool, o.orgId);
  const manager = await addMember(pool, o.orgId);
  const other = await addMember(pool, o.orgId);
  await pool.query("update members set tier = 'manager' where id = $1", [manager]);
  const room = await addRoom(pool, o.orgId, "H", { seatCounter: 4 });
  const seat = await addSeat(pool, o.orgId, room, "H", 1, { occupantId: holder });
  const seat2 = await addSeat(pool, o.orgId, room, "H", 2, { occupantId: holder });
  const theirSeat = await addSeat(pool, o.orgId, room, "H", 3, { occupantId: other });
  return {
    ...o,
    holder,
    recipient,
    manager,
    other,
    room,
    seat,
    seat2,
    theirSeat,
    sHolder: await subOf(holder),
    sManager: await subOf(manager),
  };
}
type HW = Awaited<ReturnType<typeof holderWorld>>;
const held = (w: HW, seatId: string | null = null, role: "primary" | "secondary" = "secondary") =>
  addDevice(pool, w.orgId, w.holder, seatId, role);
const handoffs = async (orgId: string, deviceId: string) =>
  (
    await pool.query(
      "select kind, from_member_id, to_member_id, requested_by_id, note, status from device_handoffs where org_id = $1 and device_id = $2",
      [orgId, deviceId],
    )
  ).rows;
const placement = async (id: string) =>
  one("select seat_id, role from devices where id = $1", [id]);
const countNotes = async (kind: string, entityIds: string[]) =>
  (
    await pool.query(
      "select 1 from notifications where kind = $1 and entity_id = any($2::uuid[])",
      [kind, entityIds],
    )
  ).rowCount;

describe("bulk devices (db): holder return", () => {
  it("held devices get a pending return + device.return_start audit + work_device_return per Manager+; pending-handoff device skipped handoff_pending; another member's, org-inventory and unknown ids skipped not_found and untouched", async () => {
    const w = await holderWorld();
    const d1 = await held(w);
    const d2 = await held(w, w.seat);
    const pending = await held(w);
    await addTransfer(pool, w.orgId, pending, w.holder, w.recipient);
    const theirs = await addDevice(pool, w.orgId, w.other, null, "secondary");
    const inv = await inventory(w.orgId);
    const unknown = GHOST();
    const r = await bulkReturn(pool, w.scope, w.sHolder, [d1, theirs, pending, inv, unknown, d2], {
      note: "done with it",
    });
    expect(r).toEqual({
      ok: true,
      value: {
        action: "return",
        requested: 6,
        done: [{ id: d1 }, { id: d2 }],
        skipped: [
          { id: theirs, code: "not_found" },
          { id: pending, code: "handoff_pending" },
          { id: inv, code: "not_found" },
          { id: unknown, code: "not_found" },
        ],
      },
    });
    expect(await handoffs(w.orgId, d1)).toEqual([
      {
        kind: "return",
        from_member_id: w.holder,
        to_member_id: null,
        requested_by_id: w.holder,
        note: "done with it",
        status: "pending",
      },
    ]);
    for (const id of [theirs, inv]) expect(await handoffs(w.orgId, id)).toHaveLength(0);
    const rows = await audit(w.orgId, "device.return_start");
    expect(rows.map((x) => x.entity_id).sort()).toEqual([d1, d2].sort());
    expect(rows[0].meta).toMatchObject({ fromMemberId: w.holder, note: "done with it" });
    expect(rows[0].actor_sub).toBe(w.sHolder);
    expect(await countNotes("work_device_return", [d1, d2])).toBe(2);
    expect(await countNotes("work_device_return", [theirs, inv, pending])).toBe(0);
  });

  it("a Manager+ caller skips a device held by another member as not_found", async () => {
    const w = await holderWorld();
    const theirs = await held(w);
    const mine = await addDevice(pool, w.orgId, w.manager, null, "secondary");
    const r = await bulkReturn(pool, w.scope, w.sManager, [theirs, mine], { note: null });
    expect(r.ok && r.value.done).toEqual([{ id: mine }]);
    expect(r.ok && r.value.skipped).toEqual([{ id: theirs, code: "not_found" }]);
    expect(await handoffs(w.orgId, theirs)).toHaveLength(0);
  });

  it("another organization's device id is skipped not_found", async () => {
    const w = await holderWorld();
    const foreign = await inventory(newOrg().orgId);
    const r = await bulkReturn(pool, w.scope, w.sHolder, [foreign], { note: null });
    expect(r.ok && r.value.skipped).toEqual([{ id: foreign, code: "not_found" }]);
    expect(await handoffs(w.orgId, foreign)).toHaveLength(0);
  });
});

describe("bulk devices (db): holder transfer", () => {
  it("held devices get a pending transfer to the recipient with the note + device.transfer_start audit + one device_transfer_waiting per device; others skipped not_found; no rows for skipped", async () => {
    const w = await holderWorld();
    const d1 = await held(w, w.seat);
    const d2 = await held(w);
    const theirs = await addDevice(pool, w.orgId, w.other, null, "secondary");
    const inv = await inventory(w.orgId);
    const unknown = GHOST();
    const r = await bulkTransfer(pool, w.scope, w.sHolder, [d1, theirs, inv, unknown, d2], {
      toMemberId: w.recipient,
      note: "for you",
    });
    expect(r).toEqual({
      ok: true,
      value: {
        action: "transfer",
        requested: 5,
        done: [{ id: d1 }, { id: d2 }],
        skipped: [
          { id: theirs, code: "not_found" },
          { id: inv, code: "not_found" },
          { id: unknown, code: "not_found" },
        ],
      },
    });
    expect(await handoffs(w.orgId, d1)).toEqual([
      {
        kind: "transfer",
        from_member_id: w.holder,
        to_member_id: w.recipient,
        requested_by_id: w.holder,
        note: "for you",
        status: "pending",
      },
    ]);
    const rows = await audit(w.orgId, "device.transfer_start");
    expect(rows.map((x) => x.entity_id).sort()).toEqual([d1, d2].sort());
    expect(rows[0].meta).toMatchObject({ toMemberId: w.recipient, note: "for you" });
    const waiting = await pool.query(
      "select member_id from notifications where kind = 'device_transfer_waiting' and member_id = $1",
      [w.recipient],
    );
    expect(waiting.rowCount).toBe(2);
    for (const id of [theirs, inv]) expect(await handoffs(w.orgId, id)).toHaveLength(0);
  });

  it("to self 422 invalid_recipient; to an inactive member 422 member_not_assignable; nothing written", async () => {
    const w = await holderWorld();
    const d = await held(w);
    expect(
      await bulkTransfer(pool, w.scope, w.sHolder, [d], { toMemberId: w.holder, note: null }),
    ).toEqual({ ok: false, status: 422, code: "invalid_recipient" });
    await pool.query("update members set status = 'deactivated' where id = $1", [w.recipient]);
    expect(
      await bulkTransfer(pool, w.scope, w.sHolder, [d], { toMemberId: w.recipient, note: null }),
    ).toEqual({ ok: false, status: 422, code: "member_not_assignable" });
    expect(await handoffs(w.orgId, d)).toHaveLength(0);
    expect(await audit(w.orgId, "device.transfer_start")).toHaveLength(0);
  });
});

describe("bulk devices (db): holder place", () => {
  it("devices placed at the caller's seat as secondary (device.place / device.move audit); second primary skipped seat_has_primary; already-there device is done with no audit row; another member's device skipped not_found", async () => {
    const w = await holderWorld();
    const fresh = await held(w);
    const moving = await held(w, w.seat2);
    const there = await held(w, w.seat);
    const theirs = await addDevice(pool, w.orgId, w.other, null, "secondary");
    const r = await bulkPlace(pool, w.scope, w.sHolder, [fresh, moving, there, theirs], {
      seatId: w.seat,
      role: "secondary",
    });
    expect(r).toEqual({
      ok: true,
      value: {
        action: "place",
        requested: 4,
        done: [{ id: fresh }, { id: moving }, { id: there }],
        skipped: [{ id: theirs, code: "not_found" }],
      },
    });
    expect(await placement(fresh)).toEqual({ seat_id: w.seat, role: "secondary" });
    expect(await placement(moving)).toEqual({ seat_id: w.seat, role: "secondary" });
    expect(await placement(theirs)).toEqual({ seat_id: null, role: "secondary" });
    expect((await audit(w.orgId, "device.place")).map((x) => x.entity_id)).toEqual([fresh]);
    expect((await audit(w.orgId, "device.move")).map((x) => x.entity_id)).toEqual([moving]);
    expect(await audit(w.orgId, "device.return")).toHaveLength(0);

    const p1 = await held(w);
    const p2 = await held(w);
    const pr = await bulkPlace(pool, w.scope, w.sHolder, [p1, p2], {
      seatId: w.seat2,
      role: "primary",
    });
    expect(pr.ok && pr.value.done).toEqual([{ id: p1 }]);
    expect(pr.ok && pr.value.skipped).toEqual([{ id: p2, code: "seat_has_primary" }]);
  });

  it("seat occupied by another member 422 seat_not_yours; disabled room 422 room_disabled; other-org seat 422 not_found; nothing written", async () => {
    const w = await holderWorld();
    const d = await held(w);
    const run = (seatId: string) =>
      bulkPlace(pool, w.scope, w.sHolder, [d], { seatId, role: "secondary" });
    expect(await run(w.theirSeat)).toEqual({ ok: false, status: 422, code: "seat_not_yours" });
    const o = newOrg();
    const oRoom = await addRoom(pool, o.orgId, "X", { seatCounter: 1 });
    const oSeat = await addSeat(pool, o.orgId, oRoom, "X", 1);
    expect(await run(oSeat)).toEqual({ ok: false, status: 422, code: "not_found" });
    expect(await run(GHOST())).toEqual({ ok: false, status: 422, code: "not_found" });
    // a disabled room is always empty (ROO-03), so the seat has no occupant; the room rule answers first
    const dRoom = await addRoom(pool, w.orgId, "D", { seatCounter: 1 });
    const dSeat = await addSeat(pool, w.orgId, dRoom, "D", 1);
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      dRoom,
      w.sHolder,
    ]);
    expect(await run(dSeat)).toEqual({ ok: false, status: 422, code: "room_disabled" });
    expect(await placement(d)).toEqual({ seat_id: null, role: "secondary" });
    expect(await audit(w.orgId, "device.place")).toHaveLength(0);
  });

  it("placed devices return to my inventory (device.return audit), unplaced ones are done with no audit row", async () => {
    const w = await holderWorld();
    const placed = await held(w, w.seat, "primary");
    const loose = await held(w);
    const theirs = await addDevice(pool, w.orgId, w.other, w.theirSeat, "secondary");
    const r = await bulkPlace(pool, w.scope, w.sHolder, [placed, loose, theirs], {
      seatId: null,
      role: "secondary",
    });
    expect(r.ok && r.value.done).toEqual([{ id: placed }, { id: loose }]);
    expect(r.ok && r.value.skipped).toEqual([{ id: theirs, code: "not_found" }]);
    expect(await placement(placed)).toEqual({ seat_id: null, role: "secondary" });
    expect(await placement(theirs)).toMatchObject({ seat_id: w.theirSeat });
    expect((await audit(w.orgId, "device.return")).map((x) => x.entity_id)).toEqual([placed]);
  });

  it("a Manager+ caller cannot place a device held by another member (skipped not_found)", async () => {
    const w = await holderWorld();
    const mSeat = await addSeat(pool, w.orgId, w.room, "H", 4, { occupantId: w.manager });
    const theirs = await held(w);
    const r = await bulkPlace(pool, w.scope, w.sManager, [theirs], {
      seatId: mSeat,
      role: "secondary",
    });
    expect(r.ok && r.value.skipped).toEqual([{ id: theirs, code: "not_found" }]);
    expect(await placement(theirs)).toEqual({ seat_id: null, role: "secondary" });
  });
});
