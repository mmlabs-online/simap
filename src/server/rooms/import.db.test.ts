import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_IMPORT_COLUMNS } from "@/lib/rooms/import";
import { addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { addSeats } from "@/server/seats/seats";
import { confirmRoomImport, dryRunRoomImport, ROOM_IMPORT_TX_LIMITS } from "./import";

const SHORT = { ...ROOM_IMPORT_TX_LIMITS, lockTimeoutMs: 300 };
let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const rowsOf = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows;
const count = async (table: string, orgId: string, where = "true") =>
  (
    await rowsOf(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [orgId])
  )[0].n as number;
const csv = (rows: string[][]) =>
  new TextEncoder().encode(
    [ROOM_IMPORT_COLUMNS.join(","), ...rows.map((r) => r.join(","))].join("\r\n") + "\r\n",
  );
const world = () => ({ ...newOrg(), importer: randomUUID() });
type W = ReturnType<typeof world>;
const confirm = (w: W, rows: string[][], limits = ROOM_IMPORT_TX_LIMITS) =>
  confirmRoomImport(pool, w.scope, w.importer, csv(rows), limits);
const ok = async (w: W, rows: string[][]) => {
  const r = await confirm(w, rows);
  if (!r.ok) throw new Error(`refused ${r.status} ${r.code}`);
  return r.value;
};
const written = async (orgId: string) => ({
  rooms: await count("rooms", orgId),
  seats: await count("seats", orgId),
  audit: await count("audit_log", orgId),
});

describe("room import (DB)", () => {
  it("confirm creates every room and seat with codes <CODE>-01..NN and seat_counter = n", async () => {
    const w = world();
    const report = await ok(w, [
      ["a1", "Phòng họp Tầng 1", "1", "3"],
      ["B2", "Empty", "", "0"],
    ]);
    expect(report.summary).toEqual({ rooms: 2, seats: 3 });
    const rooms = await rowsOf(
      "select code, name, floor, seat_counter from rooms where org_id = $1 order by code",
      [w.orgId],
    );
    expect(rooms).toEqual([
      { code: "A1", name: "Phòng họp Tầng 1", floor: "1", seat_counter: 3 },
      { code: "B2", name: "Empty", floor: null, seat_counter: 0 },
    ]);
    const seats = await rowsOf(
      "select code, seq, x, y, rotation from seats where org_id = $1 order by code",
      [w.orgId],
    );
    expect(seats).toEqual(
      ["A1-01", "A1-02", "A1-03"].map((code, i) => ({ code, seq: i + 1, x: 0, y: 0, rotation: 0 })),
    );
  });

  it("addSeats on an imported room continues at n+1", async () => {
    const w = world();
    await ok(w, [["A1", "N", "", "2"]]);
    const room = (await rowsOf("select id from rooms where org_id = $1", [w.orgId]))[0];
    const r = await addSeats(pool, w.scope, w.importer, room.id, 1);
    expect(r.ok).toBe(true);
    const codes = await rowsOf("select code from seats where org_id = $1 order by seq", [w.orgId]);
    expect(codes.map((c) => c.code)).toEqual(["A1-01", "A1-02", "A1-03"]);
  });

  it("one room.create per room and one seat.create per seat, the room row first", async () => {
    const w = world();
    await ok(w, [["A1", "N", "", "2"]]);
    const a = await rowsOf(
      "select action, entity, meta, actor_sub from audit_log where org_id = $1 order by created_at",
      [w.orgId],
    );
    expect(a.map((x) => x.action)).toEqual(["room.create", "seat.create", "seat.create"]);
    expect(a[0].meta).toEqual({ code: "A1" });
    expect(a[1].meta).toEqual({
      code: expect.stringMatching(/^A1-0[12]$/),
      room: "A1",
      seatSetId: null,
    });
    expect(a.every((x) => x.actor_sub === w.importer)).toBe(true);
  });

  it("dry run reports code_taken (also a disabled room) and writes nothing", async () => {
    const w = world();
    await addRoom(pool, w.orgId, "A1");
    const id = await addRoom(pool, w.orgId, "A2");
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      id,
      w.importer,
    ]);
    const before = await written(w.orgId);
    const r = await dryRunRoomImport(
      pool,
      w.scope,
      csv([
        ["A1", "N", "", "1"],
        ["A2", "N", "", "1"],
        ["A3", "N", "", "1"],
      ]),
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.value.okToImport).toBe(false);
    expect(r.value.errors).toEqual([
      { row: 2, column: "code", code: "code_taken" },
      { row: 3, column: "code", code: "code_taken" },
    ]);
    expect(await written(w.orgId)).toEqual(before);
  });

  it("a code taken between dry run and confirm -> 422 import_invalid, nothing from the file written", async () => {
    const w = world();
    const file = [
      ["A1", "N", "", "2"],
      ["A2", "N", "", "1"],
    ];
    const dry = await dryRunRoomImport(pool, w.scope, csv(file));
    expect(dry).toMatchObject({ ok: true, value: { okToImport: true } });
    await addRoom(pool, w.orgId, "A2");
    expect(await confirm(w, file)).toEqual({ ok: false, status: 422, code: "import_invalid" });
    expect(await written(w.orgId)).toEqual({ rooms: 1, seats: 0, audit: 0 });
  });

  it("a forced unique violation mid-insert -> 409 room_code_taken, nothing written", async () => {
    const w = world();
    const other = await addRoom(pool, w.orgId, "Z9");
    // a seat code that the import's seat A1-01 would clash with, while room A1 does not exist
    await addSeat(pool, w.orgId, other, "Z9", 1, { code: "A1-01" });
    const before = await written(w.orgId);
    expect(await confirm(w, [["A1", "N", "", "1"]])).toEqual({
      ok: false,
      status: 409,
      code: "room_code_taken",
    });
    expect(await written(w.orgId)).toEqual(before);
  });

  it("the same code in another org is not taken; rows land only in the scope org", async () => {
    const w = world();
    const o2 = newOrg();
    await addRoom(pool, o2.orgId, "A1");
    await ok(w, [["A1", "N", "", "1"]]);
    expect(await count("rooms", w.orgId)).toBe(1);
    expect(await written(o2.orgId)).toEqual({ rooms: 1, seats: 0, audit: 0 });
  });

  it("more than 5,000 seats in total -> 422 import_too_many_seats, nothing written", async () => {
    const w = world();
    const rows = Array.from({ length: 101 }, (_, i) => [`R${i}`, "N", "", "50"]);
    expect(await confirm(w, rows)).toEqual({
      ok: false,
      status: 422,
      code: "import_too_many_seats",
    });
    expect(await written(w.orgId)).toEqual({ rooms: 0, seats: 0, audit: 0 });
  });

  it("import lock held by another session past lock_timeout -> 409 import_busy, nothing written", async () => {
    const w = world();
    const other = await pool.connect();
    try {
      await other.query("begin");
      await other.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.room_import:' || $1::text, 0))",
        [w.orgId],
      );
      expect(await confirm(w, [["A1", "N", "", "1"]], SHORT)).toEqual({
        ok: false,
        status: 409,
        code: "import_busy",
      });
      await other.query("rollback");
    } finally {
      other.release();
    }
    expect(await written(w.orgId)).toEqual({ rooms: 0, seats: 0, audit: 0 });
  });
});
