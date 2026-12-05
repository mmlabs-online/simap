import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chatMention, requestDecided } from "@/lib/notifications/build";
import { NOTIFICATION_LIMITS } from "@/lib/notifications/types";
import { parseNotificationCursor } from "@/lib/validate/notifications";
import { withTx } from "@/server/db/tx";
import {
  cancelHandoff,
  confirmHandoff,
  declineHandoff,
  startExtension,
  startReturn,
  startTransfer,
  takeBack,
} from "@/server/devices/handoffs";
import { deactivateMember, requestMemberRemoval } from "@/server/members/manage";
import { approveRequest, createRequest, rejectRequest } from "@/server/requests/requests";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { releaseSeat, setOccupant } from "@/server/seats/seats";
import {
  addDevice,
  addHandoff,
  addMember,
  addPendingRequest,
  addRoom,
  addSeat,
  addTransfer,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import {
  countMyUnread,
  countMyUnreadByKind,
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

describe("chat mention count (SIM-130)", () => {
  it("countMyUnreadByKind splits chat_mention from the total; read and expired rows are not counted", async () => {
    const w = await world();
    const NOW = new Date("2026-12-03T03:00:00.000Z");
    const sub = await subOf(w.a);
    const mention = (id: string) =>
      chatMention([w.a], w.room, { room: "R1", sender: "S", body: "hi", messageId: id });
    await withTx(pool, async (c) => {
      await writeNotifications(
        c,
        w.scope,
        randomUUID(),
        [
          ...mention("1"),
          ...mention("2"),
          requestDecided(w.a, randomUUID(), "rejected", { seat: "R1-1", room: "R1" }),
        ],
        NOW,
      );
      // An expired mention (older than 30 days) is not counted.
      await writeNotifications(
        c,
        w.scope,
        randomUUID(),
        mention("3"),
        new Date(NOW.getTime() - 31 * DAY),
      );
    });
    expect(await countMyUnreadByKind(pool, w.scope, sub, "member", NOW)).toEqual({
      unread: 3,
      chatMention: 2,
    });
    await pool.query(
      "update notifications set read_at = $2 where member_id = $1 and payload->>'messageId' = '1'",
      [w.a, NOW.toISOString()],
    );
    expect(await countMyUnreadByKind(pool, w.scope, sub, "member", NOW)).toEqual({
      unread: 2,
      chatMention: 1,
    });
    expect(await countMyUnread(pool, w.scope, sub, "member", NOW)).toBe(2);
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

describe("device events (SIM-093.3)", () => {
  const TODAY = new Date().toISOString().slice(0, 10);
  const FUTURE = "2099-01-01";
  const count = async (orgId: string) => (await rowsOf(orgId)).length;

  it("device events: transfer start notifies the recipient only (owner actor and Manager+ actor)", async () => {
    const w = await world();
    const d1 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const r1 = await startTransfer(pool, w.scope, await subOf(w.a), "user", d1, {
      kind: "transfer",
      toMemberId: w.b,
      note: null,
    });
    expect(r1).toMatchObject({ ok: true });
    const rows = await rowsOf(w.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      member_id: w.b,
      kind: "device_transfer_waiting",
      entity_type: "device_handoff",
      payload: {},
    });
    expect(rows[0]!.entity_id).toBe(
      (await pool.query("select id from device_handoffs where org_id = $1", [w.orgId])).rows[0].id,
    );
    const d2 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const r2 = await startTransfer(pool, w.scope, await subOf(w.c), "manager", d2, {
      kind: "transfer",
      toMemberId: w.d,
      note: null,
    });
    expect(r2).toMatchObject({ ok: true });
    expect(await rowsOf(w.orgId, w.d)).toHaveLength(1);
    expect(await rowsOf(w.orgId, w.a)).toHaveLength(0);
    expect(await rowsOf(w.orgId, w.c)).toHaveLength(0);
  });

  it("device events: return confirm notifies the former owner; transfer confirm/decline, cancels, take-back, start return/extension notify nobody", async () => {
    const w = await world();
    const adminSub = await subOf(w.c);
    const aSub = await subOf(w.a);
    const bSub = await subOf(w.b);
    // start return / start extension by the owner: nobody
    const dr = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const ret = await startReturn(pool, w.scope, aSub, "user", dr, { kind: "return", note: null });
    expect(ret).toMatchObject({ ok: true });
    const de = await addDevice(pool, w.orgId, w.b, null, "secondary");
    const ext = await startExtension(pool, w.scope, bSub, "user", de, {
      kind: "extension",
      newExpiresOn: FUTURE,
      note: null,
    });
    expect(ext).toMatchObject({ ok: true });
    expect(await count(w.orgId)).toBe(0);
    const pendingId = async (device: string) =>
      (
        await pool.query(
          "select id from device_handoffs where org_id = $1 and device_id = $2 and status = 'pending'",
          [w.orgId, device],
        )
      ).rows[0].id as string;
    // cancels
    expect(await cancelHandoff(pool, w.scope, aSub, "user", await pendingId(dr))).toMatchObject({
      ok: true,
    });
    expect(await cancelHandoff(pool, w.scope, bSub, "user", await pendingId(de))).toMatchObject({
      ok: true,
    });
    // transfer confirm and decline
    const t1 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const h1 = await addTransfer(pool, w.orgId, t1, w.a, w.b);
    expect(await confirmHandoff(pool, w.scope, bSub, "user", h1, TODAY)).toMatchObject({
      ok: true,
    });
    const t2 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const h2 = await addTransfer(pool, w.orgId, t2, w.a, w.b);
    expect(await declineHandoff(pool, w.scope, bSub, "user", h2)).toMatchObject({ ok: true });
    // take-back
    expect(await takeBack(pool, w.scope, adminSub, "admin", t1)).toMatchObject({ ok: true });
    expect(await count(w.orgId)).toBe(0);
    // return confirm: the former owner only
    const d3 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    const h3 = await addHandoff(pool, w.orgId, d3, w.a, "pending");
    expect(await confirmHandoff(pool, w.scope, adminSub, "admin", h3, TODAY)).toMatchObject({
      ok: true,
    });
    const rows = await rowsOf(w.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      member_id: w.a,
      kind: "device_return_confirmed",
      entity_type: "device_handoff",
      entity_id: h3,
    });
  });

  it("device events: extension approve and decline notify the requester; Manager approving their own extension -> none", async () => {
    const w = await world();
    const aSub = await subOf(w.a);
    const mgrSub = await subOf(w.c);
    const startExt = async (owner: string, sub: string, tier: "user" | "manager") => {
      const d = await addDevice(pool, w.orgId, owner, null, "secondary");
      const r = await startExtension(pool, w.scope, sub, tier, d, {
        kind: "extension",
        newExpiresOn: FUTURE,
        note: null,
      });
      expect(r).toMatchObject({ ok: true });
      const id = (
        await pool.query(
          "select id from device_handoffs where org_id = $1 and device_id = $2 and status = 'pending'",
          [w.orgId, d],
        )
      ).rows[0].id as string;
      return { d, id };
    };
    const x1 = await startExt(w.a, aSub, "user");
    expect(await confirmHandoff(pool, w.scope, mgrSub, "manager", x1.id, TODAY)).toMatchObject({
      ok: true,
    });
    const x2 = await startExt(w.a, aSub, "user");
    expect(await declineHandoff(pool, w.scope, mgrSub, "manager", x2.id)).toMatchObject({
      ok: true,
    });
    const rows = await rowsOf(w.orgId, w.a);
    expect(rows.map((r) => [r.kind, r.entity_type, r.entity_id]).sort()).toEqual(
      [
        ["device_extension_approved", "device", x1.d],
        ["device_extension_rejected", "device", x2.d],
      ].sort(),
    );
    expect(await count(w.orgId)).toBe(2);
    // the Manager's own extension, approved by themselves: nobody
    const x3 = await startExt(w.c, mgrSub, "manager");
    expect(await confirmHandoff(pool, w.scope, mgrSub, "manager", x3.id, TODAY)).toMatchObject({
      ok: true,
    });
    expect(await rowsOf(w.orgId, w.c)).toHaveLength(0);
    expect(await count(w.orgId)).toBe(2);
  });

  it("device events: rolled-back confirm (handoff_stale) writes nothing; second org untouched; expired row of the recipient deleted on next write", async () => {
    const w = await world();
    const other = await world();
    // stale: the device is owned by b, the return was requested by a
    const d = await addDevice(pool, w.orgId, w.b, null, "secondary");
    const h = await addHandoff(pool, w.orgId, d, w.a, "pending");
    expect(await confirmHandoff(pool, w.scope, await subOf(w.c), "admin", h, TODAY)).toMatchObject({
      ok: false,
      code: "handoff_stale",
    });
    expect(await count(w.orgId)).toBe(0);
    expect(await count(other.orgId)).toBe(0);
    // an old row of the recipient (and of another org's member) around a new device event
    const old = new Date(Date.now() - 31 * DAY);
    for (const [orgId, member] of [
      [w.orgId, w.b],
      [other.orgId, other.b],
    ] as const) {
      await pool.query(
        `insert into notifications (org_id, member_id, kind, entity_type, entity_id, created_at)
         values ($1, $2, 'device_transfer_waiting', 'device_handoff', $3, $4)`,
        [orgId, member, randomUUID(), old],
      );
    }
    const d2 = await addDevice(pool, w.orgId, w.a, null, "secondary");
    expect(
      await startTransfer(pool, w.scope, await subOf(w.a), "user", d2, {
        kind: "transfer",
        toMemberId: w.b,
        note: null,
      }),
    ).toMatchObject({ ok: true });
    const mine = await rowsOf(w.orgId, w.b);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.kind).toBe("device_transfer_waiting");
    expect(await rowsOf(other.orgId)).toHaveLength(1); // other org's old row untouched
  });
});

describe("work waiting (SIM-093.6)", () => {
  const FUTURE = "2099-01-01";
  const setTier = (id: string, tier: string | null) =>
    pool.query("update members set tier = $2 where id = $1", [id, tier]);

  /** Org with Admin A, Managers M1/M2, User U, and Managers who must never be notified. */
  async function crowd() {
    const w = await world();
    const adm = await addMember(pool, w.orgId);
    const m1 = await addMember(pool, w.orgId);
    const m2 = await addMember(pool, w.orgId);
    const user = await addMember(pool, w.orgId);
    const deact = await addMember(pool, w.orgId);
    const left = await addMember(pool, w.orgId);
    const pending = await addMember(pool, w.orgId);
    const nulltier = await addMember(pool, w.orgId);
    for (const [id, t] of [
      [adm, "admin"],
      [m1, "manager"],
      [m2, "manager"],
      [user, "user"],
      [deact, "manager"],
      [left, "manager"],
      [pending, "manager"],
    ] as const) {
      await setTier(id, t);
    }
    await pool.query("update members set status = 'deactivated' where id = $1", [deact]);
    await pool.query("update members set left_org_at = now() where id = $1", [left]);
    await pool.query("update members set removal_requested_at = now() where id = $1", [pending]);
    const other = newOrg();
    const otherAdmin = await addMember(pool, other.orgId);
    await setTier(otherAdmin, "admin");
    return { ...w, adm, m1, m2, user, other, otherAdmin, nulltier };
  }
  const idsOf = (rows: Row[]) => rows.map((r) => r.member_id).sort();

  it("work waiting: new seat request notifies every active Manager and Admin once; never the actor, a User, tier null, deactivated, left, removal-pending, or another org", async () => {
    const w = await crowd();
    const r = await createRequest(pool, w.scope, await subOf(w.user), w.seats[0]);
    expect(r).toMatchObject({ ok: true, value: { created: true } });
    const rows = await rowsOf(w.orgId);
    const reqId = (r as any).value.request.id as string;
    expect(idsOf(rows)).toEqual([w.adm, w.m1, w.m2].sort());
    for (const row of rows) {
      expect(row).toMatchObject({
        kind: "work_seat_request",
        entity_type: "seat_request",
        entity_id: reqId,
        payload: { seat: "R1-1", room: "R1" },
      });
    }
    expect(await rowsOf(w.other.orgId)).toEqual([]);
  });

  it("work waiting: return started by the owner and by a Manager (actor dropped); extension started by the owner", async () => {
    const w = await crowd();
    const d1 = await addDevice(pool, w.orgId, w.user, null, "secondary");
    expect(
      await startReturn(pool, w.scope, await subOf(w.user), "user", d1, {
        kind: "return",
        note: null,
      }),
    ).toMatchObject({ ok: true });
    let rows = await rowsOf(w.orgId);
    expect(idsOf(rows)).toEqual([w.adm, w.m1, w.m2].sort());
    expect(
      rows.every(
        (x) => x.kind === "work_device_return" && x.entity_type === "device" && x.entity_id === d1,
      ),
    ).toBe(true);

    const d2 = await addDevice(pool, w.orgId, w.user, null, "secondary");
    expect(
      await startReturn(pool, w.scope, await subOf(w.m1), "manager", d2, {
        kind: "return",
        note: null,
      }),
    ).toMatchObject({ ok: true });
    rows = (await rowsOf(w.orgId)).filter((x) => x.entity_id === d2);
    expect(idsOf(rows)).toEqual([w.adm, w.m2].sort());

    const d3 = await addDevice(pool, w.orgId, w.user, null, "secondary");
    expect(
      await startExtension(pool, w.scope, await subOf(w.user), "user", d3, {
        kind: "extension",
        newExpiresOn: FUTURE,
        note: null,
      }),
    ).toMatchObject({ ok: true });
    rows = (await rowsOf(w.orgId)).filter((x) => x.entity_id === d3);
    expect(idsOf(rows)).toEqual([w.adm, w.m1, w.m2].sort());
    expect(rows.every((x) => x.kind === "work_device_extension")).toBe(true);
  });

  it("work waiting: duplicate seat request adds no row; failure after the fan-out rolls back every row; 31-day-old row deleted on next write", async () => {
    const w = await crowd();
    const sub = await subOf(w.user);
    expect(await createRequest(pool, w.scope, sub, w.seats[1])).toMatchObject({
      ok: true,
      value: { created: true },
    });
    const before = (await rowsOf(w.orgId)).length;
    expect(before).toBe(3);
    expect(await createRequest(pool, w.scope, sub, w.seats[1])).toMatchObject({
      ok: true,
      value: { created: false },
    });
    expect((await rowsOf(w.orgId)).length).toBe(before);
    expect(await rowsOf(w.other.orgId)).toEqual([]);

    // a 31-day-old row of M1 goes with the next work notification to M1
    await pool.query(
      `insert into notifications (org_id, member_id, kind, entity_type, entity_id, created_at)
       values ($1, $2, 'seat_assigned', 'seat', $3, now() - interval '31 days')`,
      [w.orgId, w.m1, randomUUID()],
    );
    expect(await createRequest(pool, w.scope, sub, w.seats[2])).toMatchObject({ ok: true });
    const m1rows = await rowsOf(w.orgId, w.m1);
    expect(m1rows.map((x) => x.kind)).toEqual(["work_seat_request", "work_seat_request"]);

    // failure after the fan-out: the post-write load throws, so nothing stays
    const count0 = (await rowsOf(w.orgId)).length;
    let notified = false;
    const wrap = (c: any) => ({
      query: async (text: string, v?: unknown[]) => {
        const sql = String(text);
        if (sql.startsWith("insert into notifications")) notified = true;
        if (notified && /^\s*select/i.test(sql) && sql.includes("seat_requests")) {
          throw new Error("forced");
        }
        return c.query(text, v);
      },
      release: () => c.release(),
    });
    const failing = {
      query: pool.query.bind(pool),
      connect: async () => wrap(await pool.connect()),
    } as any;
    const w2 = await addRoom(pool, w.orgId, "R2", { seatCounter: 1 });
    const s2 = await addSeat(pool, w.orgId, w2, "R2", 1, { code: "R2-1" });
    await expect(createRequest(failing, w.scope, sub, s2)).rejects.toThrow("forced");
    expect(notified).toBe(true);
    expect((await rowsOf(w.orgId)).length).toBe(count0);
  });
});
