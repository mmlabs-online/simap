import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteRoom } from "@/server/rooms/rooms";
import { listMessages, postMessage } from "./chat";

let pool: pg.Pool;
const NOW = new Date("2026-12-01T05:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const DAY = 86_400_000;

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const subOf = async (memberId: string) =>
  (await one("select sub from members where id = $1", [memberId])).sub as string;
const auditCount = (orgId: string) => count("audit_log where org_id = $1", [orgId]);
const msgCount = (roomId: string) => count("chat_message where room_id = $1", [roomId]);

/** Org with rooms R1 and R2; x holds R1-01 and is checked in there at NOW; y holds R2-01, not checked in. */
async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const x = await addMember(pool, o.orgId);
  const y = await addMember(pool, o.orgId);
  const s1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  const s2 = await addSeat(pool, o.orgId, r2, "R2", 1, { occupantId: y });
  const p = await checkInRow(o.orgId, x, s1);
  return { ...o, r1, r2, x, y, s1, s2, p, xSub: await subOf(x), ySub: await subOf(y) };
}

async function checkInRow(
  orgId: string,
  member: string,
  seat: string,
  o: { workDate?: string; out?: boolean } = {},
) {
  const { rows } = await pool.query(
    `insert into presence (org_id, member_id, seat_id, work_date, checked_in_at, source, checked_out_at, checked_out_by)
     values ($1, $2, $3, $4::date, $5::timestamptz, 'self', $6::timestamptz, $7) returning id`,
    [
      orgId,
      member,
      seat,
      o.workDate ?? "2026-12-01",
      new Date(NOW.getTime() - 3_600_000).toISOString(),
      o.out ? NOW.toISOString() : null,
      o.out ? "self" : null,
    ],
  );
  return rows[0].id as string;
}

const seed = (orgId: string, roomId: string, author: string, createdAt: Date, body = "m") =>
  one(
    `insert into chat_message (org_id, room_id, author_id, body, created_at) values ($1, $2, $3, $4, $5)
     returning id::text as id`,
    [orgId, roomId, author, body, createdAt.toISOString()],
  ) as Promise<{ id: string }>;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("chat (db): post", () => {
  it("a checked-in member posts; the row is stored and ids increase", async () => {
    const w = await world();
    const a = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "Chào cả nhà", NOW);
    expect(a).toMatchObject({
      ok: true,
      value: {
        body: "Chào cả nhà",
        deleted: false,
        author: { memberId: w.x, displayName: "Test Member", pixelLook: null },
        createdAt: "2026-12-01T05:00:00.000000Z",
      },
    });
    const b = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "again", at(2000));
    expect(a.ok && b.ok && BigInt(b.value.id) > BigInt(a.value.id)).toBe(true);
    expect(await msgCount(w.r1)).toBe(2);
  });

  it("is refused 422 not_checked_in_here with no row", async () => {
    const w = await world();
    const post = (sub: string, room = w.r1, access: "member" | "super_admin" = "member") =>
      postMessage(pool, w.scope, sub, access, room, "hi", NOW);
    const refused = { ok: false, status: 422, code: "not_checked_in_here" };
    // no presence at all
    expect(await post(w.ySub)).toMatchObject(refused);
    // active in another room
    expect(await post(w.xSub, w.r2)).toMatchObject(refused);
    // super-admin access, even when its sub has a member row
    expect(await post(w.xSub, w.r1, "super_admin")).toMatchObject(refused);
    // a sub with no member row
    expect(await post(randomUUID())).toMatchObject(refused);
    // seat released
    await pool.query("update seats set occupant_id = null where id = $1", [w.s1]);
    expect(await post(w.xSub)).toMatchObject(refused);
    await pool.query("update seats set occupant_id = $2 where id = $1", [w.s1, w.x]);
    expect(await post(w.xSub)).toMatchObject({ ok: true });
    await pool.query("delete from chat_message where org_id = $1", [w.orgId]);
    // checked out today
    await pool.query(
      "update presence set checked_out_at = $2, checked_out_by = 'self' where id = $1",
      [w.p, NOW.toISOString()],
    );
    expect(await post(w.xSub)).toMatchObject(refused);
    // yesterday's open row (UTC+7 work date): 2026-12-01T05:00Z is 12:00 on 2026-12-01 in UTC+7
    await pool.query(
      "update presence set checked_out_at = null, checked_out_by = null, work_date = '2026-11-30' where id = $1",
      [w.p],
    );
    expect(await post(w.xSub)).toMatchObject(refused);
    expect(await count("chat_message where org_id = $1", [w.orgId])).toBe(0);
  });

  it("writes no audit row", async () => {
    const w = await world();
    const before = await auditCount(w.orgId);
    expect(await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", NOW)).toMatchObject({
      ok: true,
    });
    expect(await auditCount(w.orgId)).toBe(before);
  });
});

describe("chat (db): org scope", () => {
  it("another org's room and an unknown room are 404 with no row", async () => {
    const w = await world();
    const other = await world();
    const notFound = { ok: false, status: 404, code: "not_found" };
    expect(await postMessage(pool, w.scope, w.xSub, "member", other.r1, "hi", NOW)).toMatchObject(
      notFound,
    );
    expect(
      await postMessage(pool, w.scope, w.xSub, "super_admin", other.r1, "hi", NOW),
    ).toMatchObject(notFound);
    expect(
      await postMessage(
        pool,
        w.scope,
        w.xSub,
        "member",
        "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f",
        "hi",
        NOW,
      ),
    ).toMatchObject(notFound);
    expect(await msgCount(other.r1)).toBe(0);
    expect(
      await listMessages(pool, w.scope, w.xSub, "member", other.r1, { limit: 50 }, NOW),
    ).toMatchObject(notFound);
  });
});

describe("chat (db): rate limit", () => {
  it("1 per second: 500 ms later 429, 1000 ms later ok; rows unchanged on refusal", async () => {
    const w = await world();
    const post = (t: Date) => postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", t);
    expect(await post(NOW)).toMatchObject({ ok: true });
    expect(await post(at(500))).toMatchObject({
      ok: false,
      status: 429,
      code: "too_many_messages",
      retryAfterS: 1,
    });
    expect(await msgCount(w.r1)).toBe(1);
    expect(await post(at(1000))).toMatchObject({ ok: true });
  });

  it("20 per minute: the 21st within the minute is refused", async () => {
    const w = await world();
    for (let i = 0; i < 20; i++) {
      const r = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", at(i * 2000));
      expect(r.ok).toBe(true);
    }
    const r = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", at(40_000));
    expect(r).toMatchObject({ ok: false, status: 429, code: "too_many_messages" });
    expect(await msgCount(w.r1)).toBe(20);
  });

  it("two concurrent posts at the same time: one 201, one 429", async () => {
    const w = await world();
    const rs = await Promise.all([
      postMessage(pool, w.scope, w.xSub, "member", w.r1, "a", NOW),
      postMessage(pool, w.scope, w.xSub, "member", w.r1, "b", NOW),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok && r.status === 429)).toHaveLength(1);
    expect(await msgCount(w.r1)).toBe(1);
  });

  it("counts across rooms", async () => {
    const w = await world();
    await seed(w.orgId, w.r2, w.x, NOW);
    expect(await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", at(500))).toMatchObject({
      ok: false,
      status: 429,
    });
  });
});

describe("chat (db): retention", () => {
  it("a post deletes at most 500 of the room's expired rows; others untouched", async () => {
    const w = await world();
    const old = new Date(NOW.getTime() - 8 * DAY).toISOString();
    await pool.query(
      `insert into chat_message (org_id, room_id, author_id, body, created_at)
       select $1, $2, $3, 'old', $4::timestamptz from generate_series(1, 600)`,
      [w.orgId, w.r1, w.x, old],
    );
    await pool.query(
      `insert into chat_message (org_id, room_id, author_id, body, created_at)
       select $1, $2, $3, 'old', $4::timestamptz from generate_series(1, 3)`,
      [w.orgId, w.r2, w.x, old],
    );
    await seed(w.orgId, w.r1, w.y, at(-DAY));
    // a refused post deletes nothing
    expect(await postMessage(pool, w.scope, w.ySub, "member", w.r1, "hi", NOW)).toMatchObject({
      ok: false,
      status: 422,
    });
    expect(await count("chat_message where room_id = $1 and body = 'old'", [w.r1])).toBe(600);
    expect(await postMessage(pool, w.scope, w.xSub, "member", w.r1, "one", NOW)).toMatchObject({
      ok: true,
    });
    expect(await count("chat_message where room_id = $1 and body = 'old'", [w.r1])).toBe(100);
    expect(await count("chat_message where room_id = $1 and body = 'old'", [w.r2])).toBe(3);
    expect(await postMessage(pool, w.scope, w.xSub, "member", w.r1, "two", at(2000))).toMatchObject(
      {
        ok: true,
      },
    );
    expect(await count("chat_message where room_id = $1 and body = 'old'", [w.r1])).toBe(0);
    expect(await msgCount(w.r1)).toBe(3);
  });
});

describe("chat (db): list", () => {
  it("latest 50 ascending with hasMore; before pages older; after returns newer", async () => {
    const w = await world();
    const ids: string[] = [];
    for (let i = 0; i < 120; i++)
      ids.push((await seed(w.orgId, w.r1, w.x, at(-1000 * (130 - i)), `m${i}`)).id);
    await seed(w.orgId, w.r2, w.x, NOW, "other room");
    const list = async (q: { limit: number; after?: string; before?: string }) => {
      const r = await listMessages(pool, w.scope, w.xSub, "member", w.r1, q, NOW);
      if (!r.ok) throw new Error("refused");
      return r.value;
    };
    const first = await list({ limit: 50 });
    expect(first.messages.map((m) => m.id)).toEqual(ids.slice(70));
    expect(first.hasMore).toBe(true);
    expect(first.canPost).toBe(true);
    const second = await list({ limit: 50, before: first.messages[0]!.id });
    expect(second.messages.map((m) => m.id)).toEqual(ids.slice(20, 70));
    expect(second.hasMore).toBe(true);
    const third = await list({ limit: 50, before: second.messages[0]!.id });
    expect(third.messages.map((m) => m.id)).toEqual(ids.slice(0, 20));
    expect(third.hasMore).toBe(false);
    const newer = await list({ limit: 50, after: ids[100]! });
    expect(newer.messages.map((m) => m.id)).toEqual(ids.slice(101));
    expect(newer.hasMore).toBe(false);
    const some = await list({ limit: 5, after: ids[10]! });
    expect(some.messages.map((m) => m.id)).toEqual(ids.slice(11, 16));
    expect(some.hasMore).toBe(true);
  });

  it("the 7-day window: exactly now-7d excluded, now-7d+1s included", async () => {
    const w = await world();
    await seed(w.orgId, w.r1, w.x, new Date(NOW.getTime() - 7 * DAY), "edge");
    const inside = await seed(w.orgId, w.r1, w.x, new Date(NOW.getTime() - 7 * DAY + 1000), "in");
    const r = await listMessages(pool, w.scope, w.xSub, "member", w.r1, { limit: 50 }, NOW);
    expect(r.ok && r.value.messages.map((m) => m.id)).toEqual([inside.id]);
  });

  it("deleted rows have no body; author name and look are shown, also for a deactivated author", async () => {
    const w = await world();
    const m = await seed(w.orgId, w.r1, w.x, at(-1000));
    await pool.query(
      `update chat_message set body = '', deleted_at = now(), deleted_by = 'actor',
         del_seq = nextval('chat_message_del_seq') where id = $1`,
      [m.id],
    );
    await pool.query(
      `update members set display_name = 'Nguyễn Văn A', status = 'deactivated',
         pixel_look = '{"skin":1,"hair":2,"style":3,"shirt":4}' where id = $1`,
      [w.x],
    );
    const r = await listMessages(pool, w.scope, w.ySub, "member", w.r1, { limit: 50 }, NOW);
    expect(r.ok && r.value.messages).toEqual([
      {
        id: m.id,
        author: {
          memberId: w.x,
          displayName: "Nguyễn Văn A",
          pixelLook: { skin: 1, hair: 2, style: 3, shirt: 4 },
        },
        createdAt: "2026-12-01T04:59:59.000000Z",
        body: null,
        deleted: true,
      },
    ]);
  });

  it("canPost is true only for an active check-in in this room", async () => {
    const w = await world();
    const can = async (sub: string, room: string, access: "member" | "super_admin" = "member") => {
      const r = await listMessages(pool, w.scope, sub, access, room, { limit: 50 }, NOW);
      return r.ok && r.value.canPost;
    };
    expect(await can(w.xSub, w.r1)).toBe(true);
    expect(await can(w.xSub, w.r2)).toBe(false);
    expect(await can(w.ySub, w.r2)).toBe(false);
    expect(await can(w.xSub, w.r1, "super_admin")).toBe(false);
    expect(await can(randomUUID(), w.r1, "super_admin")).toBe(false);
  });
});

describe("chat (db): cascade", () => {
  it("deleteRoom(force) removes the room's chat_message and chat_read rows only", async () => {
    const w = await world();
    for (const room of [w.r1, w.r2]) {
      await seed(w.orgId, room, w.x, NOW);
      await pool.query(
        "insert into chat_read (org_id, member_id, room_id, last_read_id) values ($1, $2, $3, 1)",
        [w.orgId, w.x, room],
      );
    }
    expect(await deleteRoom(pool, w.scope, randomUUID(), w.r1, true)).toMatchObject({ ok: true });
    expect(await msgCount(w.r1)).toBe(0);
    expect(await count("chat_read where room_id = $1", [w.r1])).toBe(0);
    expect(await msgCount(w.r2)).toBe(1);
    expect(await count("chat_read where room_id = $1", [w.r2])).toBe(1);
  });
});
