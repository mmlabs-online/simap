import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_IMPORT_COLUMNS } from "@/lib/rooms/import";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deactivateMember } from "@/server/members/manage";
import { confirmRoomImport } from "@/server/rooms/import";
import { disableRoom, enableRoom } from "@/server/rooms/disable";
import { createRoom, deleteRoom } from "@/server/rooms/rooms";
import { addSeats, deleteSeat, releaseSeat, setOccupant } from "@/server/seats/seats";
import { getDashboard } from "./dashboard";
import { SEAT_HISTORY_EVENTS_SQL, getSeatHistory } from "./seat-history";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const NOW = new Date("2026-12-16T05:00:00Z"); // 12:00 UTC+7
const pair = (d: { total: number | null; assigned: number | null }) => [d.total, d.assigned];

async function audit(
  orgId: string,
  action: string,
  entity: string,
  entityId: string | null,
  at: string,
  meta: Record<string, unknown> = {},
  id: string = randomUUID(),
) {
  await pool.query(
    `insert into audit_log (id, org_id, actor_sub, action, entity, entity_id, meta, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, orgId, randomUUID(), action, entity, entityId, JSON.stringify(meta), at],
  );
}

const hist = async (
  o: ReturnType<typeof newOrg>,
  q: { range: 30 | 90 | 365; roomId?: string },
  now = NOW,
  p: any = pool,
) => {
  const r = await getSeatHistory(p, o.scope, q, now);
  if (!r.ok) throw new Error(`refused ${r.status} ${r.code}`);
  return r.value;
};
const on = (dto: Awaited<ReturnType<typeof hist>>, day: string) =>
  dto.days.find((d) => d.day === day)!;

/** A live room (rooms row) so the room scope can be picked; audit rows are seeded by hand. */
async function seedRoom(o: ReturnType<typeof newOrg>, code: string, at: string) {
  const id = await addRoom(pool, o.orgId, code);
  await audit(o.orgId, "room.create", "room", id, at, { code });
  return id;
}

describe("getSeatHistory (db)", () => {
  it("seeded audit rows: org and room series", async () => {
    const o = newOrg();
    const ra = await seedRoom(o, "A", "2026-12-10T03:00:00Z");
    const rb = await seedRoom(o, "B", "2026-12-11T03:00:00Z");
    const [a1, a2, b1] = [randomUUID(), randomUUID(), randomUUID()];
    await audit(o.orgId, "seat.create", "seat", a1, "2026-12-10T03:00:01Z", { room: "A" });
    await audit(o.orgId, "seat.create", "seat", a2, "2026-12-10T03:00:01Z", { room: "A" });
    await audit(o.orgId, "seat.create", "seat", b1, "2026-12-11T03:00:01Z", { room: "B" });
    await audit(o.orgId, "seat.assign", "seat", a1, "2026-12-12T03:00:00Z", { memberId: "m1" });
    await audit(o.orgId, "seat.assign", "seat", b1, "2026-12-12T03:00:00Z", { memberId: "m2" });
    await audit(o.orgId, "seat.replace", "seat", a1, "2026-12-13T03:00:00Z", { memberId: "m3" });
    await audit(o.orgId, "seat.release", "seat", b1, "2026-12-14T03:00:00Z");
    await audit(o.orgId, "seat.delete", "seat", a2, "2026-12-15T03:00:00Z", { room: "A" });

    const org = await hist(o, { range: 30 });
    expect(org.days).toHaveLength(30);
    expect(org.firstDataDay).toBe("2026-12-10");
    expect(org.scope).toEqual({ kind: "org" });
    expect(pair(on(org, "2026-12-09"))).toEqual([null, null]);
    expect(pair(on(org, "2026-12-10"))).toEqual([2, 0]);
    expect(pair(on(org, "2026-12-11"))).toEqual([3, 0]);
    expect(pair(on(org, "2026-12-12"))).toEqual([3, 2]);
    expect(pair(on(org, "2026-12-13"))).toEqual([3, 2]);
    expect(pair(on(org, "2026-12-14"))).toEqual([3, 1]);
    expect(pair(on(org, "2026-12-15"))).toEqual([2, 1]);
    expect(pair(on(org, "2026-12-16"))).toEqual([2, 1]);

    const a = await hist(o, { range: 30, roomId: ra });
    expect(a.scope).toEqual({ kind: "room", roomId: ra, roomCode: "A", roomName: "Room A" });
    expect(pair(on(a, "2026-12-09"))).toEqual([null, null]);
    expect(pair(on(a, "2026-12-11"))).toEqual([2, 0]);
    expect(pair(on(a, "2026-12-12"))).toEqual([2, 1]);
    expect(pair(on(a, "2026-12-15"))).toEqual([1, 1]);
    const b = await hist(o, { range: 90, roomId: rb });
    expect(b.days).toHaveLength(90);
    expect(pair(on(b, "2026-12-10"))).toEqual([null, null]);
    expect(pair(on(b, "2026-12-12"))).toEqual([1, 1]);
    expect(pair(on(b, "2026-12-14"))).toEqual([1, 0]);
    expect((await hist(o, { range: 365 })).days).toHaveLength(365);
  });

  it("UTC+7 boundary with rows at 16:59:59.999Z and 17:00:00Z", async () => {
    const o = newOrg();
    await seedRoom(o, "A", "2026-12-09T03:00:00Z");
    await audit(o.orgId, "seat.create", "seat", randomUUID(), "2026-12-10T16:59:59.999Z", {
      room: "A",
    });
    await audit(o.orgId, "seat.create", "seat", randomUUID(), "2026-12-10T17:00:00Z", {
      room: "A",
    });
    const dto = await hist(o, { range: 30 });
    expect(pair(on(dto, "2026-12-10"))).toEqual([1, 0]);
    expect(pair(on(dto, "2026-12-11"))).toEqual([2, 0]);
  });

  it("first audit row is a non-seat row: firstDataDay is its day", async () => {
    const o = newOrg();
    await audit(o.orgId, "member.invite", "invitation", randomUUID(), "2026-12-12T03:00:00Z");
    const dto = await hist(o, { range: 30 });
    expect(dto.firstDataDay).toBe("2026-12-12");
    expect(pair(on(dto, "2026-12-11"))).toEqual([null, null]);
    expect(pair(on(dto, "2026-12-12"))).toEqual([0, 0]);
    const empty = await hist(newOrg(), { range: 30 });
    expect(empty.firstDataDay).toBeNull();
    expect(empty.days.every((d) => d.total === null)).toBe(true);
  });

  it("same created_at ties: the result does not depend on the id order", async () => {
    const T1 = "2026-12-11T03:00:00Z";
    const T2 = "2026-12-13T03:00:00Z";
    const run = async (order: number[]) => {
      const tail = randomUUID().slice(1);
      const ids = order.map((n) => `${n}${tail}`);
      const o = newOrg();
      const room = await seedRoom(o, "A", T1);
      const s = randomUUID();
      await audit(o.orgId, "seat.create", "seat", s, T1, { room: "A" }, ids[0]);
      await audit(o.orgId, "seat.assign", "seat", s, T1, { memberId: "m1" }, ids[1]);
      await audit(o.orgId, "seat.release", "seat", s, T2, {}, ids[2]);
      await audit(o.orgId, "seat.delete", "seat", s, T2, {}, ids[3]);
      await audit(o.orgId, "room.delete", "room", room, T2, { code: "A" }, ids[4]);
      return (await hist(o, { range: 30 })).days.map(pair);
    };
    // Explicit ids in ascending and descending order.
    const up = await run([0, 1, 2, 3, 4]);
    const down = await run([4, 3, 2, 1, 0]);
    expect(up).toEqual(down);
    expect(up[up.length - 1]).toEqual([0, 0]);
    expect(up[up.length - 5]).toEqual([1, 1]); // 2026-12-12, the day before T2
  });

  it("disabled room (disableRoom / enableRoom)", async () => {
    const o = newOrg();
    const admin = await addMember(pool, o.orgId);
    const adminSub = (await pool.query("select sub from members where id = $1", [admin])).rows[0]
      .sub as string;
    const m1 = await addMember(pool, o.orgId);
    const room = await createRoom(pool, o.scope, adminSub, {
      code: "D1",
      name: "Disabled",
      description: null,
      floor: null,
    });
    if (!room.ok) throw new Error("room");
    const seats = await addSeats(pool, o.scope, adminSub, room.value.id, 2);
    if (!seats.ok) throw new Error("seats");
    const occ = await setOccupant(pool, o.scope, adminSub, seats.value[0]!.id, {
      memberId: m1,
      expectedOccupantId: null,
    });
    expect(occ.ok).toBe(true);
    expect((await disableRoom(pool, o.scope, adminSub, room.value.id)).ok).toBe(true);
    const now = new Date();
    const off = await hist(o, { range: 30, roomId: room.value.id }, now);
    expect(off.days.at(-1)).toMatchObject({ total: 0, assigned: 0, disabled: true });
    expect(pair((await hist(o, { range: 30 }, now)).days.at(-1)!)).toEqual([0, 0]);
    expect((await enableRoom(pool, o.scope, adminSub, room.value.id)).ok).toBe(true);
    const back = await hist(o, { range: 30, roomId: room.value.id }, new Date());
    expect(back.days.at(-1)).toEqual({ day: back.to, total: 2, assigned: 0 });
  });

  it("invariant: today's point equals the live counts after driving the real services", async () => {
    const o = newOrg();
    const sc = o.scope;
    const mk = async () => addMember(pool, o.orgId);
    const [admin, m1, m2, m3, m4, m5, m6] = [
      await mk(),
      await mk(),
      await mk(),
      await mk(),
      await mk(),
      await mk(),
      await mk(),
    ];
    const sub = (await pool.query("select sub from members where id = $1", [admin])).rows[0]
      .sub as string;
    const must = <T>(
      r: { ok: true; value: T } | { ok: false; status: number; code: string },
    ): T => {
      if (!r.ok) throw new Error(`refused ${r.status} ${r.code}`);
      return r.value;
    };
    const room = async (code: string) =>
      must(await createRoom(pool, sc, sub, { code, name: code, description: null, floor: null }))
        .id;
    const A = await room("INVA");
    const B = await room("INVB");
    const csv = new TextEncoder().encode(
      `${ROOM_IMPORT_COLUMNS.join(",")}\r\nINVC,Imported,1,3\r\n`,
    );
    must(await confirmRoomImport(pool, sc, sub, csv));
    const C = (
      await pool.query("select id from rooms where org_id = $1 and code = 'INVC'", [o.orgId])
    ).rows[0].id as string;

    const sa = must(await addSeats(pool, sc, sub, A, 4)).map((s) => s.id);
    const sb = must(await addSeats(pool, sc, sub, B, 2)).map((s) => s.id);
    const sc3 = (
      await pool.query("select id from seats where org_id = $1 and room_id = $2 order by seq", [
        o.orgId,
        C,
      ])
    ).rows.map((r) => r.id as string);
    const put = async (seat: string, memberId: string | null, expected: string | null) =>
      must(await setOccupant(pool, sc, sub, seat, { memberId, expectedOccupantId: expected }));

    await put(sa[0]!, m1, null);
    await put(sa[1]!, m2, null);
    await put(sa[1]!, m3, m2); // replace
    await put(sa[0]!, null, m1); // unassign
    await put(sa[0]!, m1, null);
    await put(sa[2]!, m2, null);
    const m2Sub = (await pool.query("select sub from members where id = $1", [m2])).rows[0]
      .sub as string;
    must(await releaseSeat(pool, sc, m2Sub, "user", sa[2]!)); // only the occupant releases
    must(await deleteSeat(pool, sc, sub, sa[3]!));
    await put(sb[0]!, m4, null);
    await put(sc3[0]!, m5, null);
    await put(sc3[1]!, m6, null);
    must(await deleteRoom(pool, sc, sub, B, true));
    must(await disableRoom(pool, sc, sub, C));
    must(await deactivateMember(pool, sc, sub, m1, true));

    const now = new Date();
    const totals = (await getDashboard(pool, sc, { includeHolders: false })).totals;
    const org = await hist(o, { range: 30 }, now);
    expect(pair(org.days.at(-1)!)).toEqual([totals.seats, totals.occupied]);
    expect(totals.seats).toBeGreaterThan(0);
    expect(totals.occupied).toBeGreaterThan(0);

    const rooms = (
      await pool.query(
        `select r.id, r.disabled_at is not null as off,
           (select count(*)::int from seats s where s.org_id = r.org_id and s.room_id = r.id) as total,
           (select count(occupant_id)::int from seats s where s.org_id = r.org_id and s.room_id = r.id) as assigned
         from rooms r where r.org_id = $1`,
        [o.orgId],
      )
    ).rows;
    expect(rooms).toHaveLength(2); // B is deleted
    for (const r of rooms) {
      const d = (await hist(o, { range: 30, roomId: r.id }, now)).days.at(-1)!;
      expect(pair(d), r.id).toEqual(r.off ? [0, 0] : [r.total, r.assigned]);
      expect(d.disabled === true, r.id).toBe(r.off);
    }
  });

  it("R6: another org's rows are ignored; its room id gives 404", async () => {
    const o1 = newOrg();
    const o2 = newOrg();
    await seedRoom(o1, "A", "2026-12-10T03:00:00Z");
    const shared = randomUUID();
    await audit(o1.orgId, "seat.create", "seat", shared, "2026-12-10T03:00:01Z", { room: "A" });
    const r2 = await seedRoom(o2, "A", "2026-12-01T03:00:00Z");
    await audit(o2.orgId, "seat.create", "seat", shared, "2026-12-01T03:00:01Z", { room: "A" });
    await audit(o2.orgId, "seat.create", "seat", randomUUID(), "2026-12-02T03:00:01Z", {
      room: "A",
    });
    const dto = await hist(o1, { range: 30 });
    expect(dto.firstDataDay).toBe("2026-12-10");
    expect(pair(dto.days.at(-1)!)).toEqual([1, 0]);
    const r = await getSeatHistory(pool, o1.scope, { range: 30, roomId: r2 }, NOW);
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    const gone = await getSeatHistory(pool, o1.scope, { range: 30, roomId: randomUUID() }, NOW);
    expect(gone).toEqual({ ok: false, status: 404, code: "not_found" });
  });

  it("query spy: begin, set transaction, set_config, reads, commit; no presence, no time-zone SQL", async () => {
    const o = newOrg();
    const seen: string[] = [];
    const spy = {
      connect: async () => {
        const c = await pool.connect();
        return {
          query: (t: string, v?: unknown[]) => (seen.push(t), c.query(t, v)),
          release: () => c.release(),
        };
      },
    };
    await hist(o, { range: 30 }, NOW, spy);
    expect(seen[0]).toBe("begin");
    expect(seen[1]).toBe("set transaction isolation level repeatable read, read only");
    expect(seen[2]).toContain("set_config('statement_timeout'");
    expect(seen.at(-1)).toBe("commit");
    expect(seen).toHaveLength(8);
    expect(seen.join("\n")).not.toMatch(/presence|::date|at time zone|date_trunc/i);
  });

  it("~10k seeded rows over 365 days complete; logs row count and EXPLAIN", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "PERF");
    await audit(o.orgId, "room.create", "room", room, "2026-01-01T03:00:00Z", { code: "PERF" });
    await pool.query(
      `with s as (select gen_random_uuid() as id, g from generate_series(1, 3500) g)
       insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta, created_at)
       select $1, $2, a.action, 'seat', s.id, jsonb_build_object('room', 'PERF', 'memberId', gen_random_uuid()),
              timestamptz '2026-01-02 00:00+00' + (s.g % 340) * interval '1 day' + a.k * interval '1 hour'
       from s cross join (values ('seat.create', 0), ('seat.assign', 1), ('seat.release', 2)) as a(action, k)`,
      [o.orgId, randomUUID()],
    );
    const n = (
      await pool.query("select count(*)::int as n from audit_log where org_id = $1", [o.orgId])
    ).rows[0].n as number;
    const t0 = Date.now();
    const dto = await hist(o, { range: 365 }, new Date("2026-12-16T05:00:00Z"));
    const ms = Date.now() - t0;
    expect(dto.days).toHaveLength(365);
    expect(dto.days.at(-1)).toMatchObject({ total: 3500, assigned: 0 });
    const plan = (
      await pool.query(`explain (analyze, costs off) ${SEAT_HISTORY_EVENTS_SQL}`, [
        o.orgId,
        ["seat", "room", "member"],
        ["seat.create", "seat.assign", "room.create"],
      ])
    ).rows.map((r) => r["QUERY PLAN"]);
    console.info(`[seat-history perf] rows=${n} getSeatHistory(365)=${ms}ms\n${plan.join("\n")}`);
  });
});
