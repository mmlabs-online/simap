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
import { bulkAssign, bulkDelete, bulkTakeBack } from "./bulk";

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
