import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestDecided } from "@/lib/notifications/build";
import { NOTIFICATION_LIMITS } from "@/lib/notifications/types";
import { parseNotificationCursor } from "@/lib/validate/notifications";
import { withTx } from "@/server/db/tx";
import { deactivateMember, requestMemberRemoval } from "@/server/members/manage";
import { approveRequest, rejectRequest } from "@/server/requests/requests";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { releaseSeat, setOccupant } from "@/server/seats/seats";
import {
  addMember,
  addPendingRequest,
  addRoom,
  addSeat,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import {
  countMyUnread,
  listMyNotifications,
  markAllMyNotificationsRead,
  markMyNotificationRead,
} from "./read";
import { writeNotifications } from "./write";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const DAY = 24 * 60 * 60 * 1000;
const subOf = async (id: string) =>
  (await pool.query("select sub from members where id = $1", [id])).rows[0].sub as string;

type Row = {
  member_id: string;
  kind: string;
  entity_type: string;
  entity_id: string;
  payload: any;
};
const rowsOf = async (orgId: string, memberId?: string): Promise<Row[]> =>
  (
    await pool.query(
      `select member_id, kind, entity_type, entity_id, payload from notifications
       where org_id = $1 and ($2::uuid is null or member_id = $2) order by created_at, kind, entity_id`,
      [orgId, memberId ?? null],
    )
  ).rows;
const kinds = (rows: Row[]) => rows.map((r) => r.kind).sort();

/** Org with room R1 (seats 1-3) and members a, b, c, d. */
async function world() {
  const o = newOrg();
  const room = await addRoom(pool, o.orgId, "R1", { seatCounter: 3 });
  const seats = [
    await addSeat(pool, o.orgId, room, "R1", 1, { code: "R1-1" }),
    await addSeat(pool, o.orgId, room, "R1", 2, { code: "R1-2" }),
    await addSeat(pool, o.orgId, room, "R1", 3, { code: "R1-3" }),
  ] as [string, string, string];
  const [a, b, c, d] = [
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
  ] as [string, string, string, string];
  return { ...o, room, seats, a, b, c, d };
}

describe("seat requests (AC1)", () => {
  it("approve: one seat_request_approved for the subject, no seat_assigned; rivals get seat_request_rejected", async () => {
    const w = await world();
    const q1 = await addPendingRequest(pool, w.orgId, w.seats[0], w.a);
    const q2 = await addPendingRequest(pool, w.orgId, w.seats[0], w.b);
    const r = await approveRequest(pool, w.scope, await subOf(w.d), q1);
    expect(r).toMatchObject({ ok: true });
    const all = await rowsOf(w.orgId);
    expect(all).toHaveLength(2);
    const mine = await rowsOf(w.orgId, w.a);
    expect(mine).toEqual([
      {
        member_id: w.a,
        kind: "seat_request_approved",
        entity_type: "seat_request",
        entity_id: q1,
        payload: { seat: "R1-1", room: "R1" },
      },
    ]);
    expect(await rowsOf(w.orgId, w.b)).toEqual([
      {
        member_id: w.b,
        kind: "seat_request_rejected",
        entity_type: "seat_request",
        entity_id: q2,
        payload: { seat: "R1-1", room: "R1", reason: "other_request_approved" },
      },
    ]);
  });

  it("reject: one seat_request_rejected; subject = actor, repeat and no-op: none", async () => {
    const w = await world();
    const q1 = await addPendingRequest(pool, w.orgId, w.seats[0], w.a);
    expect(await rejectRequest(pool, w.scope, await subOf(w.d), q1)).toMatchObject({ ok: true });
    expect(kinds(await rowsOf(w.orgId, w.a))).toEqual(["seat_request_rejected"]);
    // already decided: no second row
    await rejectRequest(pool, w.scope, await subOf(w.d), q1);
    await approveRequest(pool, w.scope, await subOf(w.d), q1);
    expect(await rowsOf(w.orgId)).toHaveLength(1);
    // the subject decides their own request: nothing
    const q2 = await addPendingRequest(pool, w.orgId, w.seats[1], w.b);
    await rejectRequest(pool, w.scope, await subOf(w.b), q2);
    expect(await rowsOf(w.orgId, w.b)).toEqual([]);
    const q3 = await addPendingRequest(pool, w.orgId, w.seats[2], w.c);
    await approveRequest(pool, w.scope, await subOf(w.c), q3);
    expect(await rowsOf(w.orgId, w.c)).toEqual([]);
  });

  it("a rolled-back transaction writes no notification", async () => {
    const w = await world();
    const q1 = await addPendingRequest(pool, w.orgId, w.seats[0], w.a);
    await expect(
      withTx(pool, async (c) => {
        await writeNotifications(c, w.scope, randomUUID(), [
          requestDecided(w.a, q1, "approved", { seat: "R1-1", room: "R1" }),
        ]);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await rowsOf(w.orgId)).toEqual([]);
  });
});

describe("seat changes by someone else (AC2)", () => {
  it("setOccupant assign / replace / remove", async () => {
    const w = await world();
    const actor = await subOf(w.d);
    const s = w.seats[0];
    expect(
      await setOccupant(pool, w.scope, actor, s, { memberId: w.a, expectedOccupantId: null }),
    ).toMatchObject({ ok: true });
    expect(await rowsOf(w.orgId, w.a)).toEqual([
      expect.objectContaining({
        kind: "seat_assigned",
        entity_type: "seat",
        entity_id: s,
        payload: { seat: "R1-1", room: "R1" },
      }),
    ]);
    await setOccupant(pool, w.scope, actor, s, { memberId: w.b, expectedOccupantId: w.a });
    expect(kinds(await rowsOf(w.orgId, w.b))).toEqual(["seat_assigned"]);
    expect((await rowsOf(w.orgId, w.a)).map((r) => [r.kind, r.payload.reason])).toEqual([
      ["seat_assigned", undefined],
      ["seat_released", "replaced"],
    ]);
    await setOccupant(pool, w.scope, actor, s, { memberId: null, expectedOccupantId: w.b });
    expect(kinds(await rowsOf(w.orgId, w.b))).toEqual(["seat_assigned", "seat_released"]);
    // noop assign (seat already empty, target null): nothing new
    const before = (await rowsOf(w.orgId)).length;
    await setOccupant(pool, w.scope, actor, s, { memberId: null, expectedOccupantId: null });
    expect(await rowsOf(w.orgId)).toHaveLength(before);
  });

  it("a member's own assign, clear and releaseSeat write none for them", async () => {
    const w = await world();
    const me = await subOf(w.a);
    await setOccupant(pool, w.scope, me, w.seats[0], { memberId: w.a, expectedOccupantId: null });
    await setOccupant(pool, w.scope, me, w.seats[0], { memberId: null, expectedOccupantId: w.a });
    await setOccupant(pool, w.scope, me, w.seats[1], { memberId: w.a, expectedOccupantId: null });
    expect(await releaseSeat(pool, w.scope, me, "user", w.seats[1])).toMatchObject({ ok: true });
    expect(await rowsOf(w.orgId)).toEqual([]);
  });

  it("super-admin style actor (no member row) notifies the affected member", async () => {
    const w = await world();
    await setOccupant(pool, w.scope, randomUUID(), w.seats[0], {
      memberId: w.a,
      expectedOccupantId: null,
    });
    expect(kinds(await rowsOf(w.orgId, w.a))).toEqual(["seat_assigned"]);
  });

  it("disableRoom: seat_released and seat_request_rejected per item; the acting member's own: none", async () => {
    const w = await world();
    await pool.query("update seats set occupant_id = $2 where id = $1", [w.seats[0], w.a]);
    await pool.query("update seats set occupant_id = $2 where id = $1", [w.seats[1], w.d]);
    const q = await addPendingRequest(pool, w.orgId, w.seats[2], w.b);
    await addPendingRequest(pool, w.orgId, w.seats[2], w.d);
    expect(await disableRoom(pool, w.scope, await subOf(w.d), w.room)).toMatchObject({ ok: true });
    expect(await rowsOf(w.orgId, w.a)).toEqual([
      expect.objectContaining({
        kind: "seat_released",
        entity_id: w.seats[0],
        payload: { seat: "R1-1", room: "R1", reason: "room_disabled" },
      }),
    ]);
    expect(await rowsOf(w.orgId, w.b)).toEqual([
      expect.objectContaining({
        kind: "seat_request_rejected",
        entity_id: q,
        payload: { seat: "R1-3", room: "R1", reason: "room_disabled" },
      }),
    ]);
    expect(await rowsOf(w.orgId, w.d)).toEqual([]);
  });

  it("deleteRoom(force) and a direct delete with pending requests only", async () => {
    const w = await world();
    await pool.query("update seats set occupant_id = $2 where id = $1", [w.seats[0], w.a]);
    const q = await addPendingRequest(pool, w.orgId, w.seats[1], w.b);
    expect(await deleteRoom(pool, w.scope, await subOf(w.d), w.room, true)).toMatchObject({
      ok: true,
    });
    expect(await rowsOf(w.orgId, w.a)).toEqual([
      expect.objectContaining({
        kind: "seat_released",
        entity_id: w.seats[0],
        payload: { seat: "R1-1", room: "R1", reason: "room_deleted" },
      }),
    ]);
    expect(await rowsOf(w.orgId, w.b)).toEqual([
      expect.objectContaining({
        kind: "seat_request_rejected",
        entity_id: q,
        payload: { seat: "R1-2", room: "R1", reason: "room_deleted" },
      }),
    ]);

    const v = await world();
    await addPendingRequest(pool, v.orgId, v.seats[0], v.c);
    expect(await deleteRoom(pool, v.scope, await subOf(v.d), v.room, false)).toMatchObject({
      ok: true,
    });
    expect(kinds(await rowsOf(v.orgId, v.c))).toEqual(["seat_request_rejected"]);
  });

  it("deactivateMember(release) and requestMemberRemoval: seat_released for the member, cancelled requests none", async () => {
    const w = await world();
    await pool.query("update seats set occupant_id = $2 where id in ($1, $3)", [
      w.seats[0],
      w.a,
      w.seats[1],
    ]);
    await addPendingRequest(pool, w.orgId, w.seats[2], w.a);
    expect(await deactivateMember(pool, w.scope, await subOf(w.d), w.a, true)).toMatchObject({
      ok: true,
    });
    const mine = await rowsOf(w.orgId, w.a);
    expect(mine.map((r) => [r.kind, r.entity_id, r.payload.reason]).sort()).toEqual(
      [
        ["seat_released", w.seats[0], "member_deactivated"],
        ["seat_released", w.seats[1], "member_deactivated"],
      ].sort(),
    );
    expect(mine).toHaveLength(2);

    const v = await world();
    await pool.query("update seats set occupant_id = $2 where id = $1", [v.seats[0], v.b]);
    expect(await requestMemberRemoval(pool, v.scope, await subOf(v.d), v.b)).toMatchObject({
      ok: true,
    });
    expect(kinds(await rowsOf(v.orgId, v.b))).toEqual(["seat_released"]);

    const x = await world();
    await deactivateMember(pool, x.scope, await subOf(x.d), x.c, true);
    expect(await rowsOf(x.orgId)).toEqual([]);
  });
});

describe("read side (AC3)", () => {
  const NOW = new Date("2026-12-03T03:00:00.000Z");
  const ev = (member: string) =>
    requestDecided(member, randomUUID(), "rejected", { seat: "R1-1", room: "R1" });

  async function seed(w: Awaited<ReturnType<typeof world>>, member: string, n: number, now = NOW) {
    await withTx(pool, (c) =>
      writeNotifications(
        c,
        w.scope,
        randomUUID(),
        Array.from({ length: n }, () => ev(member)),
        now,
      ),
    );
  }

  it("list is newest first, keyset pages without gaps or duplicates (equal created_at too)", async () => {
    const w = await world();
    await seed(w, w.a, 3, new Date(NOW.getTime() - 1000));
    await seed(w, w.a, 4, NOW); // four rows with one created_at
    const seen: string[] = [];
    let before = null;
    for (let i = 0; i < 10; i++) {
      const page = await listMyNotifications(
        pool,
        w.scope,
        await subOf(w.a),
        "member",
        { limit: 3, before },
        NOW,
      );
      seen.push(...page.items.map((x) => x.id));
      if (page.nextCursor === null) break;
      before = parseNotificationCursor(page.nextCursor);
      expect(before).not.toBeNull();
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    const first = await listMyNotifications(
      pool,
      w.scope,
      await subOf(w.a),
      "member",
      { limit: 7, before: null },
      NOW,
    );
    expect(first.items.map((x) => x.id)).toEqual(seen);
    expect(first.items[0]!.createdAt).toBe("2026-12-03T03:00:00.000000Z");
    expect(first.nextCursor).toBeNull();
  });

  it("member and org isolation for list, count, mark one and mark all", async () => {
    const w = await world();
    const o = await world();
    await seed(w, w.a, 2);
    const mine = await listMyNotifications(
      pool,
      w.scope,
      await subOf(w.a),
      "member",
      {
        limit: 20,
        before: null,
      },
      NOW,
    );
    expect(mine.items).toHaveLength(2);
    const otherSub = await subOf(w.b);
    expect(
      (
        await listMyNotifications(
          pool,
          w.scope,
          otherSub,
          "member",
          { limit: 20, before: null },
          NOW,
        )
      ).items,
    ).toEqual([]);
    expect(await countMyUnread(pool, w.scope, otherSub, "member", NOW)).toBe(0);
    expect(
      await markMyNotificationRead(pool, w.scope, otherSub, "member", mine.items[0]!.id, NOW),
    ).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await markAllMyNotificationsRead(pool, w.scope, otherSub, "member", NOW)).toBe(0);
    // same sub in another org scope sees nothing
    expect(await countMyUnread(pool, o.scope, await subOf(w.a), "member", NOW)).toBe(0);
    expect(
      await markMyNotificationRead(
        pool,
        o.scope,
        await subOf(w.a),
        "member",
        mine.items[0]!.id,
        NOW,
      ),
    ).toMatchObject({ ok: false });
    // super-admin access reads as no member
    expect(await countMyUnread(pool, w.scope, await subOf(w.a), "super_admin", NOW)).toBe(0);
    expect(await countMyUnread(pool, w.scope, await subOf(w.a), "member", NOW)).toBe(2);
  });

  it("mark one and mark all are idempotent; unread count follows", async () => {
    const w = await world();
    await seed(w, w.a, 3);
    const sub = await subOf(w.a);
    const t1 = new Date(NOW.getTime() + 1000);
    const t2 = new Date(NOW.getTime() + 2000);
    const items = (
      await listMyNotifications(pool, w.scope, sub, "member", { limit: 20, before: null }, NOW)
    ).items;
    const one = await markMyNotificationRead(pool, w.scope, sub, "member", items[0]!.id, t1);
    expect(one).toMatchObject({ ok: true, value: { readAt: "2026-12-03T03:00:01.000000Z" } });
    const again = await markMyNotificationRead(pool, w.scope, sub, "member", items[0]!.id, t2);
    expect(again).toMatchObject({ ok: true, value: { readAt: "2026-12-03T03:00:01.000000Z" } });
    expect(await countMyUnread(pool, w.scope, sub, "member", NOW)).toBe(2);
    expect(await markAllMyNotificationsRead(pool, w.scope, sub, "member", t2)).toBe(2);
    expect(await markAllMyNotificationsRead(pool, w.scope, sub, "member", t2)).toBe(0);
    expect(await countMyUnread(pool, w.scope, sub, "member", NOW)).toBe(0);
  });
});

describe("retention (AC4)", () => {
  const NOW = new Date("2026-12-03T03:00:00.000Z");
  const insertAt = async (orgId: string, member: string, at: Date, n = 1) => {
    for (let i = 0; i < n; i++) {
      await pool.query(
        `insert into notifications (org_id, member_id, kind, entity_type, entity_id, created_at)
         values ($1, $2, 'seat_assigned', 'seat', $3, $4)`,
        [orgId, member, randomUUID(), at],
      );
    }
  };
  const write = (w: Awaited<ReturnType<typeof world>>, member: string) =>
    withTx(pool, (c) =>
      writeNotifications(
        c,
        w.scope,
        randomUUID(),
        [requestDecided(member, randomUUID(), "rejected", { seat: "R1-1", room: "R1" })],
        NOW,
      ),
    );

  it("a write deletes the recipient's rows at or before now - 30 d, keeps now - 30 d + 1 ms, leaves others", async () => {
    const w = await world();
    const cutoff = NOW.getTime() - 30 * DAY;
    await insertAt(w.orgId, w.a, new Date(cutoff));
    await insertAt(w.orgId, w.a, new Date(cutoff - DAY));
    await insertAt(w.orgId, w.a, new Date(cutoff + 1));
    await insertAt(w.orgId, w.b, new Date(cutoff - DAY));
    await write(w, w.a);
    const left = (
      await pool.query(
        "select member_id, created_at from notifications where org_id = $1 order by member_id, created_at",
        [w.orgId],
      )
    ).rows;
    expect(left.filter((r) => r.member_id === w.a)).toHaveLength(2); // the +1 ms row and the new one
    expect(left.filter((r) => r.member_id === w.b)).toHaveLength(1); // untouched
    expect(left.some((r) => r.member_id === w.a && r.created_at.getTime() === cutoff + 1)).toBe(
      true,
    );
  });

  it("deletes at most cleanupBatch rows per write", async () => {
    const w = await world();
    const old = new Date(NOW.getTime() - 40 * DAY);
    await pool.query(
      `insert into notifications (org_id, member_id, kind, entity_type, entity_id, created_at)
       select $1, $2, 'seat_assigned', 'seat', gen_random_uuid(), $3 from generate_series(1, 250)`,
      [w.orgId, w.a, old],
    );
    await write(w, w.a);
    const n = (
      await pool.query("select count(*)::int as n from notifications where org_id = $1", [w.orgId])
    ).rows[0].n;
    expect(n).toBe(250 - NOTIFICATION_LIMITS.cleanupBatch + 1);
  });

  it("reads skip expired rows and an expired id cannot be marked", async () => {
    const w = await world();
    const cutoff = NOW.getTime() - 30 * DAY;
    await insertAt(w.orgId, w.a, new Date(cutoff));
    await insertAt(w.orgId, w.a, new Date(cutoff + 1));
    const sub = await subOf(w.a);
    const list = await listMyNotifications(
      pool,
      w.scope,
      sub,
      "member",
      { limit: 20, before: null },
      NOW,
    );
    expect(list.items).toHaveLength(1);
    expect(await countMyUnread(pool, w.scope, sub, "member", NOW)).toBe(1);
    const expired = (
      await pool.query("select id from notifications where org_id = $1 and created_at = $2", [
        w.orgId,
        new Date(cutoff),
      ])
    ).rows[0].id as string;
    expect(await markMyNotificationRead(pool, w.scope, sub, "member", expired, NOW)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(await markAllMyNotificationsRead(pool, w.scope, sub, "member", NOW)).toBe(1);
  });
});
