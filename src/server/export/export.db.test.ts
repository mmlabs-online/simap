import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDevice,
  addMember,
  addRoom,
  addSeat,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import { exportRows, exportSelectedDevices } from "./export";

let pool: pg.Pool;

function colIndex(columns: readonly string[], name: string): number {
  const i = columns.indexOf(name);
  if (i < 0) throw new Error(`export column missing: ${name}`);
  return i;
}

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function seed(label: string) {
  const o = newOrg();
  const owner = await addMember(pool, o.orgId);
  await pool.query("update members set display_name = $2, employee_code = 'E1' where id = $1", [
    owner,
    `Nguyễn ${label}`,
  ]);
  const room = await addRoom(pool, o.orgId, `R-${label}`);
  const seat = await addSeat(pool, o.orgId, room, `R-${label}`, 1, { occupantId: owner });
  await addSeat(pool, o.orgId, room, `R-${label}`, 2);
  await addDevice(pool, o.orgId, owner, seat, "primary");
  return { ...o, owner, seat };
}

describe("exportRows (db)", () => {
  it("two orgs: each export lists only its own rows", async () => {
    const a = await seed("a");
    const b = await seed("b");

    const seatsA = await exportRows(pool, a.scope, "seats");
    expect(seatsA.rows.map((r) => r[3])).toEqual(["R-a-01", "R-a-02"]);
    expect(seatsA.rows.map((r) => r[4])).toEqual(["occupied", "free"]);
    expect(seatsA.rows[0]![5]).toBe("Nguyễn a");
    expect(seatsA.truncated).toBe(false);

    const devA = await exportRows(pool, a.scope, "devices");
    expect(devA.rows).toHaveLength(1);
    const dRow = devA.rows[0]!;
    expect(dRow[colIndex(devA.columns, "Owner name")]).toBe("Nguyễn a");
    expect(dRow[colIndex(devA.columns, "Owner employee code")]).toBe("E1");
    expect(dRow[colIndex(devA.columns, "Location")]).toBe("placed");
    expect(dRow[colIndex(devA.columns, "Room code")]).toBe("R-a");
    expect(dRow[colIndex(devA.columns, "Seat code")]).toBe("R-a-01");

    const memA = await exportRows(pool, a.scope, "members");
    expect(memA.rows.map((r) => r[0])).toEqual(["Nguyễn a"]);
    const memB = await exportRows(pool, b.scope, "members");
    expect(memB.rows.map((r) => r[0])).toEqual(["Nguyễn b"]);
    expect((await exportRows(pool, b.scope, "seats")).rows.map((r) => r[3])).toEqual([
      "R-b-01",
      "R-b-02",
    ]);
  });

  it("an unowned device row has empty Owner name and Owner employee code, Location inventory", async () => {
    const a = await seed("u");
    await addDevice(pool, a.orgId, null, null, "secondary");
    const r = await exportRows(pool, a.scope, "devices");
    expect(r.rows).toHaveLength(2);
    const loc = colIndex(r.columns, "Location");
    const row = r.rows.find((x) => x[loc] === "inventory")!;
    expect(row[colIndex(r.columns, "Owner name")]).toBeNull();
    expect(row[colIndex(r.columns, "Owner employee code")]).toBeNull();
    expect(row[colIndex(r.columns, "Room code")]).toBeNull();
  });

  it("cap: more rows than the cap are cut and flagged", async () => {
    const a = await seed("c");
    const r = await exportRows(pool, a.scope, "seats", 1);
    expect(r.rows).toHaveLength(1);
    expect(r.truncated).toBe(true);
  });
});

describe("exportSelectedDevices (db)", () => {
  it("only the selected ids of the caller's org, same columns and order; other-org id excluded", async () => {
    const a = await seed("a");
    const b = await seed("b");
    const idOf = async (orgId: string) =>
      (await pool.query("select id from devices where org_id = $1", [orgId])).rows[0].id as string;
    const da = await idOf(a.orgId);
    const db = await idOf(b.orgId);
    const { rows } = await pool.query(
      `insert into devices (org_id, name, type, inventory_number) values ($1, 'Zed', 'laptop', 'Z-1')
       returning id`,
      [a.orgId],
    );
    const extra = rows[0].id as string;
    const full = await exportRows(pool, a.scope, "devices");
    const both = await exportSelectedDevices(pool, a.scope, [extra, da, db]);
    expect(both.columns).toEqual(full.columns);
    expect(both.rows).toEqual(full.rows);
    expect(both.truncated).toBe(false);
    const one = await exportSelectedDevices(pool, a.scope, [da]);
    expect(one.rows).toHaveLength(1);
    expect(one.rows[0]![colIndex(one.columns, "Location")]).toBe("placed");
    expect((await exportSelectedDevices(pool, a.scope, [db])).rows).toHaveLength(0);
  });
});
