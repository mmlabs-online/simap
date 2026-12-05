import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeCursor } from "@/lib/audit/cursor";
import { DEVICE_IMPORT_COLUMNS } from "@/lib/devices/import";
import { assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import { listDeviceHistory } from "./history";
import { confirmImport, dryRunImport, IMPORT_TX_LIMITS } from "./import";

const NOW = new Date("2026-12-03T05:00:00Z");
const SHORT = { ...IMPORT_TX_LIMITS, lockTimeoutMs: 300 };
let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const rowsOf = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows;
const one = async (sql: string, values: unknown[] = []) => (await rowsOf(sql, values))[0];
const csv = (rows: string[][]) =>
  new TextEncoder().encode(
    [DEVICE_IMPORT_COLUMNS.join(","), ...rows.map((r) => r.join(","))].join("\r\n") + "\r\n",
  );
const row = (v: Partial<Record<(typeof DEVICE_IMPORT_COLUMNS)[number], string>>) =>
  DEVICE_IMPORT_COLUMNS.map((c) => v[c] ?? "");
const dev = (n: string, v: Partial<Record<(typeof DEVICE_IMPORT_COLUMNS)[number], string>> = {}) =>
  row({ name: `Dev ${n}`, type: "Laptop", inventory_no: `INV-${n}`, ...v });

async function world() {
  const o = newOrg();
  const member = async (email: string, status = "active") => {
    const sub = randomUUID();
    const r = await one(
      "insert into members (org_id, sub, email, display_name, status) values ($1, $2, $3, $4, $5) returning id",
      [o.orgId, sub, email, email.split("@")[0], status],
    );
    return { id: r.id as string, sub };
  };
  const ann = await member("ann@example.com");
  const bob = await member("bob@example.com");
  const admin = await member("admin@example.com");
  return { ...o, ann, bob, admin, member, importer: randomUUID() };
}
type W = Awaited<ReturnType<typeof world>>;

const confirm = (w: W, rows: string[][], actor = w.importer, limits = IMPORT_TX_LIMITS) =>
  confirmImport(pool, w.scope, actor, csv(rows), NOW, limits);
const ok = async (w: W, rows: string[][], actor = w.importer) => {
  const r = await confirm(w, rows, actor);
  if (!r.ok) throw new Error(`refused ${r.status} ${r.code}`);
  return r.value;
};
const count = async (table: string, orgId: string, where = "true") =>
  (await one(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [orgId])).n;
const domainCounts = async (orgId: string) => ({
  devices: await count("devices", orgId),
  audit: await count("audit_log", orgId, "entity = 'device'"),
  notifications: await count("notifications", orgId),
});

describe("confirmImport (DB)", () => {
  it("Admin confirm creates every row: matched owner assigned with expiry and note, others in inventory with null holding", async () => {
    const w = await world();
    const report = await ok(w, [
      dev("1", { owner_email: " ANN@example.com ", expiry_date: "2027-06-30", note: "hi" }),
      dev("2", { mac: "00:1A:2B:3C:4D:5E", serial: "S2", manufacturer: "Dell", brand: "L" }),
      dev("3", { owner_email: "nobody@example.com" }),
    ]);
    expect(report.okToImport).toBe(true);
    expect(report.summary).toEqual({ create: 3, assign: 1, inventory: 2 });
    const d = await rowsOf(
      `select inventory_number, owner_id, role, seat_id, holding_note,
              to_char(holding_expires_on, 'YYYY-MM-DD') as exp, mac, serial, manufacturer, brand
       from devices where org_id = $1 order by inventory_number`,
      [w.orgId],
    );
    expect(d[0]).toMatchObject({
      inventory_number: "INV-1",
      owner_id: w.ann.id,
      role: "secondary",
      seat_id: null,
      holding_note: "hi",
      exp: "2027-06-30",
    });
    expect(d[1]).toMatchObject({
      owner_id: null,
      holding_note: null,
      exp: null,
      mac: "00:1a:2b:3c:4d:5e",
      serial: "S2",
      manufacturer: "Dell",
      brand: "L",
    });
    expect(d[2]).toMatchObject({ owner_id: null, holding_note: null, exp: null });
  });

  it("stored values: D129 duplicate mac/serial and no-owner expiry/note are null in devices", async () => {
    const w = await world();
    await pool.query(
      "insert into devices (org_id, name, type, inventory_number, mac, serial) values ($1, 'D', 'pc', 'OLD', '00:00:00:00:00:01', 'OLD-S')",
      [w.orgId],
    );
    await ok(w, [
      dev("1", { mac: "00:00:00:00:00:01", serial: "OLD-S", expiry_date: "2027-01-01", note: "x" }),
      dev("2", { mac: "00:00:00:00:00:02", serial: "NEW" }),
      dev("3", { mac: "00:00:00:00:00:02", serial: "NEW2" }),
    ]);
    const d = await rowsOf(
      `select inventory_number, mac, serial, holding_note, holding_expires_on from devices
       where org_id = $1 and inventory_number like 'INV-%' order by inventory_number`,
      [w.orgId],
    );
    expect(d.map((r) => [r.mac, r.serial])).toEqual([
      [null, null],
      [null, "NEW"],
      [null, "NEW2"],
    ]);
    expect(d[0]).toMatchObject({ holding_note: null, holding_expires_on: null });
  });

  it("any row error at confirm time -> 422 import_invalid; devices, device audit rows and notifications unchanged", async () => {
    const w = await world();
    await pool.query(
      "insert into devices (org_id, name, type, inventory_number) values ($1, 'D', 'pc', 'TAKEN')",
      [w.orgId],
    );
    const before = await domainCounts(w.orgId);
    const r = await confirm(w, [
      dev("1", { owner_email: "ann@example.com" }),
      dev("2", { inventory_no: "TAKEN" }),
    ]);
    expect(r).toEqual({ ok: false, status: 422, code: "import_invalid" });
    expect(await domainCounts(w.orgId)).toEqual(before);
  });

  it("member deactivated after the dry run -> inventory, owner_not_found (+ no_owner) warnings in the 201 report", async () => {
    const w = await world();
    const file = csv([dev("1", { owner_email: "ann@example.com", note: "n" })]);
    const dry = await dryRunImport(pool, w.scope, file, NOW);
    expect(dry.ok && dry.value.summary.assign).toBe(1);
    await pool.query("update members set status = 'deactivated' where id = $1", [w.ann.id]);
    const r = await confirmImport(pool, w.scope, w.importer, file, NOW);
    if (!r.ok) throw new Error(r.code);
    expect(r.value.summary).toEqual({ create: 1, assign: 0, inventory: 1 });
    expect(r.value.warnings.map((x) => `${x.row}:${x.column}:${x.code}`)).toEqual([
      "2:owner_email:owner_not_found",
      "2:note:no_owner",
    ]);
    expect(
      await one("select owner_id, holding_note from devices where org_id = $1", [w.orgId]),
    ).toMatchObject({ owner_id: null, holding_note: null });
    expect(await count("notifications", w.orgId)).toBe(0);
  });

  it("audit: one device.create per device, one device.assign per assigned device, meta as createDevice/assignDevice, actor_sub = importer", async () => {
    const w = await world();
    await ok(w, [
      dev("1", { owner_email: "ann@example.com", expiry_date: "2027-06-30", note: "hi" }),
      dev("2"),
    ]);
    const a = await rowsOf(
      `select a.action, a.actor_sub, a.meta, d.inventory_number from audit_log a
       join devices d on d.id = a.entity_id where a.org_id = $1 and a.entity = 'device'
       order by d.inventory_number, a.action`,
      [w.orgId],
    );
    expect(a.map((r) => `${r.inventory_number}:${r.action}`)).toEqual([
      "INV-1:device.assign",
      "INV-1:device.create",
      "INV-2:device.create",
    ]);
    expect(a.every((r) => r.actor_sub === w.importer)).toBe(true);
    expect(a[0].meta).toEqual({
      memberId: w.ann.id,
      note: "hi",
      expiresOn: "2027-06-30",
      inventoryNumber: "INV-1",
    });
    expect(a[1].meta).toEqual({ inventoryNumber: "INV-1", ownerId: null });
  });

  it("DEV-11 history pages assign then create (limit 1 cursor); holder_since = the assign row", async () => {
    const w = await world();
    await ok(w, [dev("1", { owner_email: "ann@example.com" })]);
    const id = (await one("select id from devices where org_id = $1", [w.orgId])).id as string;
    const get = async (cursor?: string) => {
      const r = await listDeviceHistory(pool, w.scope, w.importer, "manager", id, {
        limit: 1,
        cursor: cursor === undefined ? undefined : (decodeCursor(cursor) ?? undefined),
      });
      if (!r.ok) throw new Error("refused");
      return r.value;
    };
    const p1 = await get();
    expect(p1.items.map((i) => i.kind)).toEqual(["assign"]);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await get(p1.nextCursor!);
    expect(p2.items.map((i) => i.kind)).toEqual(["create"]);
    expect(p2.nextCursor).toBeNull();
    const assignAt = (
      await one(
        "select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as at from audit_log where org_id = $1 and action = 'device.assign'",
        [w.orgId],
      )
    ).at;
    expect(p1.holderSince).toBe(assignAt);
  });

  it("notifications: one device_import_assigned per receiving member with count and first device; none for a self-assigning importer; a super-admin importer notifies every receiver", async () => {
    const w = await world();
    await ok(
      w,
      [
        dev("1", { owner_email: "ann@example.com" }),
        dev("2", { owner_email: "bob@example.com" }),
        dev("3", { owner_email: "ann@example.com" }),
        dev("4", { owner_email: "admin@example.com" }),
        dev("5"),
      ],
      w.admin.sub,
    );
    const n = await rowsOf(
      `select n.member_id, n.kind, n.entity_type, n.payload, d.inventory_number from notifications n
       join devices d on d.id = n.entity_id where n.org_id = $1 order by d.inventory_number`,
      [w.orgId],
    );
    expect(
      n.map((r) => [r.member_id, r.kind, r.entity_type, r.payload, r.inventory_number]),
    ).toEqual([
      [w.ann.id, "device_import_assigned", "device", { count: 2 }, "INV-1"],
      [w.bob.id, "device_import_assigned", "device", { count: 1 }, "INV-2"],
    ]);
    // the importer's own device is still assigned and audited
    expect(await count("audit_log", w.orgId, "action = 'device.assign'")).toBe(4);

    const w2 = await world();
    await ok(w2, [
      dev("1", { owner_email: "admin@example.com" }),
      dev("2", { owner_email: "ann@example.com" }),
    ]);
    expect(await count("notifications", w2.orgId)).toBe(2);
  });

  it("a concurrent single create of the same inventory_no -> 409 inventory_number_taken; nothing from the file written", async () => {
    const w = await world();
    const other = await pool.connect();
    try {
      await other.query("begin");
      await other.query(
        "insert into devices (org_id, name, type, inventory_number) values ($1, 'R', 'pc', 'INV-2')",
        [w.orgId],
      );
      const pending = confirm(w, [dev("1", { owner_email: "ann@example.com" }), dev("2")]);
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await other.query("commit");
      expect(await pending).toEqual({ ok: false, status: 409, code: "inventory_number_taken" });
    } finally {
      other.release();
    }
    expect(await count("devices", w.orgId)).toBe(1);
    expect(await count("audit_log", w.orgId, "entity = 'device'")).toBe(0);
    expect(await count("notifications", w.orgId)).toBe(0);
  });

  it("two confirms of the same file in parallel: one 201, the other 422 import_invalid; devices created once", async () => {
    const w = await world();
    const file = [dev("1", { owner_email: "ann@example.com" }), dev("2")];
    const rs = await Promise.all([confirm(w, file), confirm(w, file)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, status: 422, code: "import_invalid" });
    expect(await count("devices", w.orgId)).toBe(2);
  });

  it("import lock held by another session past lock_timeout -> 409 import_busy, nothing written", async () => {
    const w = await world();
    const other = await pool.connect();
    try {
      await other.query("begin");
      await other.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.device_import:' || $1::text, 0))",
        [w.orgId],
      );
      const r = await confirm(w, [dev("1")], w.importer, SHORT);
      expect(r).toEqual({ ok: false, status: 409, code: "import_busy" });
      await other.query("rollback");
    } finally {
      other.release();
    }
    expect(await count("devices", w.orgId)).toBe(0);
  });

  it("member row locked by another session past lock_timeout -> 409 import_busy", async () => {
    const w = await world();
    const other = await pool.connect();
    try {
      await other.query("begin");
      await other.query("select 1 from members where id = $1 for update", [w.ann.id]);
      const r = await confirm(w, [dev("1", { owner_email: "ann@example.com" })], w.importer, SHORT);
      expect(r).toEqual({ ok: false, status: 409, code: "import_busy" });
      await other.query("rollback");
    } finally {
      other.release();
    }
    expect(await count("devices", w.orgId)).toBe(0);
  });

  it("another org's member email does not assign and its inventory_no does not conflict", async () => {
    const w = await world();
    const o2 = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, 'zed@example.com', 'Zed')",
      [o2.orgId, randomUUID()],
    );
    await pool.query(
      "insert into devices (org_id, name, type, inventory_number) values ($1, 'D', 'pc', 'INV-1')",
      [o2.orgId],
    );
    const r = await ok(w, [dev("1", { owner_email: "zed@example.com" })]);
    expect(r.summary).toEqual({ create: 1, assign: 0, inventory: 1 });
    expect(await count("devices", w.orgId)).toBe(1);
    expect(await count("devices", o2.orgId)).toBe(1);
    expect(await count("notifications", o2.orgId)).toBe(0);
  });

  it("1,000-row confirm (all assigned to 3 members) completes; 3 notifications, 2,000 audit rows", async () => {
    const w = await world();
    const emails = ["ann@example.com", "bob@example.com", "admin@example.com"];
    const rows = Array.from({ length: 1000 }, (_, i) =>
      dev(String(i), { owner_email: emails[i % 3]! }),
    );
    const report = await ok(w, rows);
    expect(report.summary).toEqual({ create: 1000, assign: 1000, inventory: 0 });
    expect(await count("notifications", w.orgId)).toBe(3);
    expect(await count("audit_log", w.orgId, "entity = 'device'")).toBe(2000);
  }, 60_000);
});
