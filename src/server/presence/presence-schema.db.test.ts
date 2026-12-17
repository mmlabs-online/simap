import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { checkIn, checkOut, moveSeat } from "./presence";

// SIM-226 expand + SIM-230 contract: rooms.lobby, presence.room_id not null, composite FK, no fill trigger.
let pool: pg.Pool;
const NOW = new Date("2026-11-26T03:00:00.000Z");

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;

/** Org with rooms R1 and R2 (a seat in each) and a member without a seat. */
async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const member = await addMember(pool, o.orgId);
  const s1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: member });
  const s2 = await addSeat(pool, o.orgId, r2, "R2", 1, { occupantId: member });
  const sub = (await one("select sub from members where id = $1", [member])).sub as string;
  return { ...o, r1, r2, member, s1, s2, sub };
}
type W = Awaited<ReturnType<typeof world>>;

/** Inserts a presence row; `room` undefined leaves room_id out of the statement (the old code path). */
const insertPresence = (w: W, seat: string | null, room?: string | null, member = w.member) =>
  pool.query(
    room === undefined
      ? `insert into presence (org_id, member_id, seat_id, work_date, checked_in_at, source)
         values ($1, $2, $3, '2026-11-26', now(), 'self') returning id, room_id`
      : `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
         values ($1, $2, $3, $4, '2026-11-26', now(), 'self') returning id, room_id`,
    room === undefined ? [w.orgId, member, seat] : [w.orgId, member, seat, room],
  );
const roomOf = async (id: string) =>
  (await one("select room_id from presence where id = $1", [id])).room_id as string | null;
const failure = async (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: { code?: string; constraint?: string; column?: string }) => ({
      code: e.code,
      constraint: e.constraint,
      column: e.column,
    }),
  );

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("presence schema (db): lobby contract", () => {
  it("insert without room_id -> 23502 not null on room_id", async () => {
    const w = await world();
    expect(await failure(insertPresence(w, w.s1))).toMatchObject({
      code: "23502",
      column: "room_id",
    });
  });

  it("seat-only update within the room keeps room_id; to a seat in another room -> 23503 presence_seat_room_fkey", async () => {
    const w = await world();
    const s1b = await addSeat(pool, w.orgId, w.r1, "R1", 2, { occupantId: w.member });
    const { id } = (await insertPresence(w, w.s1, w.r1)).rows[0];
    await pool.query("update presence set seat_id = $1 where id = $2", [s1b, id]);
    expect(await roomOf(id)).toBe(w.r1);
    expect(
      await failure(pool.query("update presence set seat_id = $1 where id = $2", [w.s2, id])),
    ).toMatchObject({ code: "23503", constraint: "presence_seat_room_fkey" });
  });

  it("checkIn, reopen in another room and moveSeat write room_id", async () => {
    const w = await world();
    const first = await checkIn(pool, w.scope, w.sub, w.r1, NOW);
    expect(first).toMatchObject({ ok: true });
    const row = () =>
      one("select room_id, seat_id from presence where member_id = $1", [w.member]) as Promise<{
        room_id: string;
        seat_id: string;
      }>;
    expect((await row()).room_id).toBe(w.r1);
    const later = new Date(NOW.getTime() + 60_000);
    expect(await checkOut(pool, w.scope, w.sub, new Date(NOW.getTime() + 1000))).toMatchObject({
      ok: true,
    });
    expect((await checkIn(pool, w.scope, w.sub, w.r2, later)).ok).toBe(true);
    expect(await row()).toMatchObject({ room_id: w.r2, seat_id: w.s2 });
    const s2b = await addSeat(pool, w.orgId, w.r2, "R2", 2, { occupantId: w.member });
    expect((await moveSeat(pool, w.scope, w.sub, s2b, later)).ok).toBe(true);
    expect(await row()).toMatchObject({ room_id: w.r2, seat_id: s2b });
  });

  it("insert with a mismatched room_id -> 23503 presence_seat_room_fkey", async () => {
    const w = await world();
    expect(await failure(insertPresence(w, w.s1, w.r2))).toMatchObject({
      code: "23503",
      constraint: "presence_seat_room_fkey",
    });
  });

  it("update of seat_id and room_id to a mismatched pair -> 23503 presence_seat_room_fkey", async () => {
    const w = await world();
    const { id } = (await insertPresence(w, w.s1, w.r1)).rows[0];
    const r3 = await addRoom(pool, w.orgId, "R3");
    expect(
      await failure(
        pool.query("update presence set seat_id = $1, room_id = $2 where id = $3", [w.s2, r3, id]),
      ),
    ).toMatchObject({ code: "23503", constraint: "presence_seat_room_fkey" });
  });

  it("insert with a seat of another org and an own room -> 23503 presence_seat_room_fkey; another org's room and no seat -> 23503 presence_room_fkey", async () => {
    const w = await world();
    const other = await world();
    expect(await failure(insertPresence(w, other.s1, w.r1))).toMatchObject({
      code: "23503",
      constraint: "presence_seat_room_fkey",
    });
    expect(await failure(insertPresence(w, null, other.r1))).toMatchObject({
      code: "23503",
      constraint: "presence_room_fkey",
    });
  });

  it("deleting a seat cascades its presence rows", async () => {
    const w = await world();
    await insertPresence(w, w.s1, w.r1);
    await pool.query("delete from seats where id = $1", [w.s1]);
    expect(await count("presence where org_id = $1", [w.orgId])).toBe(0);
  });

  it("deleting a seatless room cascades its seatless presence rows", async () => {
    const w = await world();
    const lobby = await addRoom(pool, w.orgId, "LOBBY");
    await insertPresence(w, null, lobby);
    expect(await count("presence where room_id = $1", [lobby])).toBe(1);
    await pool.query("delete from rooms where id = $1", [lobby]);
    expect(await count("presence where org_id = $1", [w.orgId])).toBe(0);
  });

  it("seatless row with a valid room_id inserts", async () => {
    const w = await world();
    const { rows } = await insertPresence(w, null, w.r1);
    expect(rows[0].room_id).toBe(w.r1);
    expect(await one("select seat_id from presence where id = $1", [rows[0].id])).toEqual({
      seat_id: null,
    });
  });

  it("seatless row with a null room_id -> 23502", async () => {
    const w = await world();
    expect(await failure(insertPresence(w, null, null))).toMatchObject({
      code: "23502",
      column: "room_id",
    });
  });

  it("contract: room_id not null; fill trigger, presence_fill_room() and presence_seat_room_check gone; FKs and both indexes kept", async () => {
    const col = await one(
      `select column_name, is_nullable from information_schema.columns
       where table_name = 'presence' and column_name in ('room_id') `,
      [],
    );
    expect(col.is_nullable).toBe("NO");
    expect(
      (
        await one(
          `select is_nullable from information_schema.columns
           where table_name = 'presence' and column_name = 'seat_id'`,
          [],
        )
      ).is_nullable,
    ).toBe("YES");
    expect(
      await count("pg_trigger where tgrelid = 'presence'::regclass and not tgisinternal", []),
    ).toBe(0);
    expect(await count("pg_proc where proname = 'presence_fill_room'", [])).toBe(0);
    const cons = (
      await pool.query("select conname from pg_constraint where conrelid = 'presence'::regclass")
    ).rows.map((r) => r.conname as string);
    expect(cons).not.toContain("presence_seat_room_check");
    expect(cons).not.toContain("presence_room_not_null_check");
    expect(cons).toEqual(expect.arrayContaining(["presence_room_fkey", "presence_seat_room_fkey"]));
    const idx = (
      await pool.query("select indexname from pg_indexes where tablename = 'presence'")
    ).rows.map((r) => r.indexname as string);
    expect(idx).toEqual(
      expect.arrayContaining(["presence_org_room_date_idx", "presence_org_seat_date_idx"]),
    );
  });

  it("a new room reads lobby = false", async () => {
    const w = await world();
    expect((await one("select lobby from rooms where id = $1", [w.r1])).lobby).toBe(false);
  });
});
