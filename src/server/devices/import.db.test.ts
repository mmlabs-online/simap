import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEVICE_IMPORT_COLUMNS } from "@/lib/devices/import";
import { addDevice, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { dryRunImport } from "./import";

const NOW = new Date("2026-12-03T05:00:00Z");
let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const one = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows[0];
const csv = (rows: string[][]) =>
  new TextEncoder().encode(
    [DEVICE_IMPORT_COLUMNS.join(","), ...rows.map((r) => r.join(","))].join("\r\n") + "\r\n",
  );
const row = (v: Partial<Record<(typeof DEVICE_IMPORT_COLUMNS)[number], string>>) =>
  DEVICE_IMPORT_COLUMNS.map((c) => v[c] ?? "");
const run = async (o: ReturnType<typeof newOrg>, rows: string[][]) => {
  const r = await dryRunImport(pool, o.scope, csv(rows), NOW);
  if (!r.ok) throw new Error(r.code);
  return r.value;
};
const codes = (xs: { row: number; column: string | null; code: string }[]) =>
  xs.map((x) => `${x.row}:${x.column}:${x.code}`);

async function world() {
  const o = newOrg();
  const ann = await one(
    "insert into members (org_id, sub, email, display_name) values ($1, $2, 'Ann@Example.com', 'Ann') returning id",
    [o.orgId, randomUUID()],
  );
  const gone = await one(
    "insert into members (org_id, sub, email, display_name, status) values ($1, $2, 'gone@example.com', 'Gone', 'deactivated') returning id",
    [o.orgId, randomUUID()],
  );
  await pool.query("insert into device_types (org_id, name, slot) values ($1, 'Máy  Tính', 'pc')", [
    o.orgId,
  ]);
  await pool.query(
    "insert into devices (org_id, name, type, inventory_number, mac, serial) values ($1, 'D', 'pc', 'TAKEN', '00:00:00:00:00:01', 'SER-1')",
    [o.orgId],
  );
  return { ...o, ann: ann.id as string, gone: gone.id as string };
}

describe("dryRunImport (DB)", () => {
  it("DB facts: taken inventory/mac/serial, catalog match via device_type_key (case, spaces, diacritics), active-member email match (case/trim)", async () => {
    const w = await world();
    const r = await run(w, [
      row({ name: "a", type: "máy tính", inventory_no: "TAKEN", owner_email: " ann@example.COM " }),
      row({
        name: "b",
        type: "Gadget",
        inventory_no: "NEW",
        mac: "00-00-00-00-00-01",
        serial: "SER-1",
      }),
    ]);
    expect(codes(r.errors)).toEqual(["2:inventory_no:inventory_taken"]);
    expect(codes(r.warnings)).toEqual([
      "3:type:type_not_in_catalog",
      "3:mac:duplicate",
      "3:serial:duplicate",
    ]);
    expect(r.summary).toEqual({ create: 1, assign: 0, inventory: 1 });
    // the matched owner row has an error here, so assign is checked in the next test
  });

  it("deactivated member's email -> owner_not_found", async () => {
    const w = await world();
    const r = await run(w, [
      row({ name: "a", type: "Máy Tính", inventory_no: "N1", owner_email: "gone@example.com" }),
      row({ name: "b", type: "Máy Tính", inventory_no: "N2", owner_email: "ann@example.com" }),
    ]);
    expect(codes(r.warnings)).toEqual(["2:owner_email:owner_not_found"]);
    expect(r.summary).toEqual({ create: 2, assign: 1, inventory: 1 });
    expect(r.okToImport).toBe(true);
  });

  it("another org's inventory_no, MAC, email and type are ignored", async () => {
    const mine = newOrg();
    const other = await world();
    const r = await run(mine, [
      row({
        name: "a",
        type: "Máy Tính",
        inventory_no: "TAKEN",
        mac: "00:00:00:00:00:01",
        serial: "SER-1",
        owner_email: "ann@example.com",
      }),
    ]);
    expect(other.orgId).not.toBe(mine.orgId);
    expect(r.errors).toEqual([]);
    expect(codes(r.warnings)).toEqual([
      "2:type:type_not_in_catalog",
      "2:owner_email:owner_not_found",
    ]);
  });

  it("report lists every error and warning with row and column for a mixed file", async () => {
    const w = await world();
    const r = await run(w, [
      row({ name: "", type: "Máy Tính", inventory_no: "X1" }),
      row({
        name: "n",
        type: "Máy Tính",
        inventory_no: "X2",
        mac: "zz",
        expiry_date: "2027-01-01",
      }),
      row({ name: "n", type: "Máy Tính", inventory_no: "X2" }),
    ]);
    expect(codes(r.errors)).toEqual([
      "2:name:required",
      "3:inventory_no:inventory_repeated",
      "4:inventory_no:inventory_repeated",
    ]);
    expect(codes(r.warnings)).toEqual(["3:mac:invalid", "3:expiry_date:no_owner"]);
    expect(r.okToImport).toBe(false);
    expect(r.rows).toBe(3);
  });

  it("dry run writes nothing (devices, audit_log, notifications counts unchanged)", async () => {
    const w = await world();
    await addDevice(pool, w.orgId, w.ann, null, "secondary");
    const counts = async () =>
      one(
        `select (select count(*)::int from devices where org_id = $1) as d,
                (select count(*)::int from audit_log where org_id = $1) as a,
                (select count(*)::int from notifications where org_id = $1) as n`,
        [w.orgId],
      );
    const before = await counts();
    await run(w, [
      row({ name: "a", type: "Máy Tính", inventory_no: "Z1", owner_email: "ann@example.com" }),
    ]);
    expect(await counts()).toEqual(before);
  });

  it("1,000-row dry run completes under the default statement timeout", async () => {
    const w = await world();
    const rows = Array.from({ length: 1000 }, (_, i) =>
      row({
        name: `n${i}`,
        type: "Máy Tính",
        inventory_no: `BULK-${i}`,
        mac: `02:00:00:00:${(i >> 8).toString(16).padStart(2, "0")}:${(i & 255).toString(16).padStart(2, "0")}`,
        owner_email: "ann@example.com",
      }),
    );
    const r = await run(w, rows);
    expect(r.okToImport).toBe(true);
    expect(r.summary).toEqual({ create: 1000, assign: 1000, inventory: 0 });
  });
});
