import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { listMyNotifications } from "@/server/notifications/read";
import { deleteRoom } from "@/server/rooms/rooms";
import type { Tier } from "@/lib/auth/tier";
import { derivedCharacter } from "@/lib/character-look/resolve";
import { readLookOptions } from "@/server/character-options/look-options";
import { deleteMessage, listMessages, markRead, postMessage } from "./chat";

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
    `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source, checked_out_at, checked_out_by)
     values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, $5::timestamptz, 'self', $6::timestamptz, $7) returning id`,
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
        author: {
          memberId: w.x,
          displayName: "Test Member",
          character: expect.any(Object),
          hasPhoto: false,
          photoVersion: 0,
          hasSeat: true,
        },
        createdAt: "2026-12-01T05:00:00.000000Z",
      },
    });
    // No look stored: the character is derived from the member id (no pixelLook key).
    expect(a.ok && "pixelLook" in a.value.author).toBe(false);
    expect(a.ok && a.value.author.character).toEqual(
      derivedCharacter(w.x, await readLookOptions(pool, w.scope)),
    );
    const b = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "again", at(2000));
    expect(a.ok && b.ok && BigInt(b.value.id) > BigInt(a.value.id)).toBe(true);
    expect(await msgCount(w.r1)).toBe(2);
  });

  it("any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)", async () => {
    const w = await world();
    const post = (sub: string, room: string, t = NOW) =>
      postMessage(pool, w.scope, sub, "member", room, "hi", t);
    // x: seat and check-in in R1
    expect(await post(w.xSub, w.r1)).toMatchObject({
      ok: true,
      value: { author: { hasSeat: true } },
    });
    // y: seat in R2, no check-in, posts in R2 (seat) and R1 (no seat)
    expect(await post(w.ySub, w.r2)).toMatchObject({
      ok: true,
      value: { author: { hasSeat: true } },
    });
    expect(await post(w.ySub, w.r1, at(2000))).toMatchObject({
      ok: true,
      value: { author: { hasSeat: false } },
    });
    // hasSeat is read now: releasing x's seat dims x's earlier message too
    await pool.query("update seats set occupant_id = null where id = $1", [w.s1]);
    const list = await listMessages(
      pool,
      w.scope,
      w.xSub,
      "member",
      "user",
      w.r1,
      { limit: 50 },
      at(5000),
    );
    expect(list.ok && list.value.messages.map((m) => m.author.hasSeat)).toEqual([false, false]);
  });

  it("is refused 422 not_allowed with no row for the super-admin grant or a sub with no member", async () => {
    const w = await world();
    const refused = { ok: false, status: 422, code: "not_allowed" };
    expect(await postMessage(pool, w.scope, w.xSub, "super_admin", w.r1, "hi", NOW)).toMatchObject(
      refused,
    );
    expect(await postMessage(pool, w.scope, randomUUID(), "member", w.r1, "hi", NOW)).toMatchObject(
      refused,
    );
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
      await listMessages(pool, w.scope, w.xSub, "member", "user", other.r1, { limit: 50 }, NOW),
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
    // a refused post deletes nothing (D100: the only refusal left is a caller with no member row)
    expect(
      await postMessage(
        pool,
        w.scope,
        "00000000-0000-4000-8000-000000000000",
        "member",
        w.r1,
        "hi",
        NOW,
      ),
    ).toMatchObject({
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
      const r = await listMessages(pool, w.scope, w.xSub, "member", "user", w.r1, q, NOW);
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
    const r = await listMessages(pool, w.scope, w.xSub, "member", "user", w.r1, { limit: 50 }, NOW);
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
         pixel_look_v2 = (select jsonb_build_object(
           'skin', (select id::text from character_colours where org_id = $2 and builtin_key = 'skin.1'),
           'hair', (select id::text from character_colours where org_id = $2 and builtin_key = 'hair.2'),
           'style', (select id::text from character_hair_styles where org_id = $2 and style_key = 3),
           'shirt', (select id::text from character_colours where org_id = $2 and builtin_key = 'shirt.4'),
           'pants', (select id::text from character_colours where org_id = $2 and builtin_key = 'pants.0'))),
         photo_drive_file_id = 'abcdefghij12', photo_version = 3 where id = $1`,
      [w.x, w.orgId],
    );
    const r = await listMessages(pool, w.scope, w.ySub, "member", "user", w.r1, { limit: 50 }, NOW);
    expect(r.ok && r.value.messages).toEqual([
      {
        id: m.id,
        author: {
          memberId: w.x,
          displayName: "Nguyễn Văn A",
          character: expect.objectContaining({ style: 3 }),
          hasPhoto: true,
          photoVersion: 3,
          hasSeat: true,
        },
        createdAt: "2026-12-01T04:59:59.000000Z",
        body: null,
        deleted: true,
        image: null,
        mentions: [],
      },
    ]);
  });

  it("canPost is true for every member row, checked in or not (D100); never for the super-admin grant", async () => {
    const w = await world();
    const can = async (sub: string, room: string, access: "member" | "super_admin" = "member") => {
      const r = await listMessages(pool, w.scope, sub, access, "user", room, { limit: 50 }, NOW);
      return r.ok && r.value.canPost;
    };
    expect(await can(w.xSub, w.r1)).toBe(true);
    expect(await can(w.xSub, w.r2)).toBe(true);
    expect(await can(w.ySub, w.r2)).toBe(true);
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

const NOT_FOUND = { ok: false, status: 404, code: "not_found" };
const NOT_ALLOWED = { ok: false, status: 422, code: "not_allowed" };
const MISSING = "999999999999";

type W = Awaited<ReturnType<typeof world>>;
const del = (
  w: W,
  sub: string,
  id: string,
  o: {
    tier?: Tier;
    access?: "member" | "super_admin";
    room?: string;
    at?: Date;
    scope?: W["scope"];
  } = {},
) =>
  deleteMessage(
    pool,
    o.scope ?? w.scope,
    sub,
    o.access ?? "member",
    o.tier ?? "user",
    o.room ?? w.r1,
    id,
    o.at ?? NOW,
  );
const delAuditCount = (orgId: string) =>
  count("audit_log where org_id = $1 and action = 'chat.message.delete'", [orgId]);
const msgRow = (id: string) =>
  one(
    "select body, deleted_at, deleted_by, del_seq::text as del_seq from chat_message where id = $1",
    [id],
  );
const list = async (
  w: W,
  q: { limit?: number; after?: string; before?: string; deletedAfter?: string } = {},
  sub = w.ySub,
  room = w.r1,
  access: "member" | "super_admin" = "member",
) => {
  const r = await listMessages(pool, w.scope, sub, access, "user", room, { limit: 50, ...q }, NOW);
  if (!r.ok) throw new Error("refused");
  return r.value;
};

describe("chat (db): delete", () => {
  it("the author not checked in deletes; the row is cleared and the DTO is the deleted form", async () => {
    const w = await world();
    const m = await seed(w.orgId, w.r1, w.y, at(-1000), "secret");
    const r = await del(w, w.ySub, m.id);
    expect(r).toMatchObject({
      ok: true,
      value: {
        id: m.id,
        body: null,
        deleted: true,
        author: { memberId: w.y, hasPhoto: false, photoVersion: 0 },
      },
    });
    const row = await msgRow(m.id);
    expect(row.body).toBe("");
    expect(row.deleted_at).not.toBeNull();
    expect(row.deleted_by).toBe(w.ySub);
    expect(row.del_seq).not.toBeNull();
  });

  it("an Admin and a super-admin delete another's message", async () => {
    const w = await world();
    const a = await seed(w.orgId, w.r1, w.y, at(-2000));
    const b = await seed(w.orgId, w.r1, w.y, at(-1000));
    expect(await del(w, w.xSub, a.id, { tier: "admin" })).toMatchObject({ ok: true });
    const sa = randomUUID();
    expect(await del(w, sa, b.id, { tier: "admin", access: "super_admin" })).toMatchObject({
      ok: true,
      value: { deleted: true },
    });
    expect((await msgRow(b.id)).deleted_by).toBe(sa);
  });

  it("Manager and User on another member's message -> 422 not_allowed; row and audit unchanged", async () => {
    const w = await world();
    const m = await seed(w.orgId, w.r1, w.y, at(-1000), "keep");
    const before = await auditCount(w.orgId);
    for (const tier of ["user", "manager"] as const) {
      expect(await del(w, w.xSub, m.id, { tier })).toMatchObject(NOT_ALLOWED);
    }
    expect(await msgRow(m.id)).toMatchObject({ body: "keep", deleted_at: null, del_seq: null });
    expect(await auditCount(w.orgId)).toBe(before);
  });

  it("second delete -> 200 deleted DTO; del_seq, deleted_at and audit unchanged", async () => {
    const w = await world();
    const m = await seed(w.orgId, w.r1, w.y, at(-1000));
    expect(await del(w, w.ySub, m.id)).toMatchObject({ ok: true });
    const first = await msgRow(m.id);
    const n = await delAuditCount(w.orgId);
    expect(await del(w, w.ySub, m.id, { at: at(5000) })).toMatchObject({
      ok: true,
      value: { deleted: true, body: null },
    });
    // idempotent even for a member who may not delete it
    expect(await del(w, w.xSub, m.id)).toMatchObject({ ok: true });
    expect(await msgRow(m.id)).toEqual(first);
    expect(await delAuditCount(w.orgId)).toBe(n);
  });

  it("404 and nothing written: older than 7 days, other room, other org, unknown id", async () => {
    const w = await world();
    const other = await world();
    const old = await seed(w.orgId, w.r1, w.y, new Date(NOW.getTime() - 8 * DAY));
    const inR2 = await seed(w.orgId, w.r2, w.y, at(-1000));
    const foreign = await seed(other.orgId, other.r1, other.y, at(-1000));
    const before = await auditCount(w.orgId);
    for (const [id, o] of [
      [old.id, {}],
      [inR2.id, {}],
      [foreign.id, {}],
      [MISSING, {}],
      [foreign.id, { room: other.r1 }],
    ] as const) {
      expect(await del(w, w.ySub, id, { tier: "admin", ...o })).toMatchObject(NOT_FOUND);
    }
    for (const id of [old.id, inR2.id, foreign.id]) {
      expect((await msgRow(id)).deleted_at).toBeNull();
    }
    expect(await auditCount(w.orgId)).toBe(before);
    expect(await auditCount(other.orgId)).toBe(0);
  });

  it("exactly one chat.message.delete audit row with four meta keys and no body", async () => {
    const w = await world();
    const mine = await seed(w.orgId, w.r1, w.y, at(-2000), "topsecretbody");
    const theirs = await seed(w.orgId, w.r1, w.y, at(-1000), "topsecretbody2");
    await del(w, w.ySub, mine.id);
    await del(w, w.xSub, theirs.id, { tier: "admin" });
    const { rows } = await pool.query(
      `select entity, entity_id, actor_sub, meta, meta::text as txt from audit_log
       where org_id = $1 and action = 'chat.message.delete' order by (meta->>'messageId')::bigint`,
      [w.orgId],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].entity).toBe("room");
    expect(rows[0].entity_id).toBe(w.r1);
    expect(Object.keys(rows[0].meta).sort()).toEqual(["authorId", "hadImage", "messageId", "own"]);
    expect(rows[0].meta).toEqual({ messageId: mine.id, authorId: w.y, own: true, hadImage: false });
    expect(rows[1].meta).toEqual({
      messageId: theirs.id,
      authorId: w.y,
      own: false,
      hadImage: false,
    });
    expect(rows.map((r) => r.txt).join()).not.toContain("topsecret");
  });
});

describe("chat (db): list deletions", () => {
  it("reports deleted ids in deletion order; cursors per rules", async () => {
    const w = await world();
    const a = await seed(w.orgId, w.r1, w.x, at(-3000));
    const b = await seed(w.orgId, w.r1, w.x, at(-2000));
    const c = await seed(w.orgId, w.r1, w.x, at(-1000));
    const first = await list(w);
    expect(first.deletedIds).toEqual([]);
    expect(first.deletedCursor).toBe("0");
    await del(w, w.xSub, c.id);
    await del(w, w.xSub, a.id);
    const noParam = await list(w);
    expect(noParam.deletedIds).toEqual([]);
    const d1 = await list(w, { deletedAfter: "0" });
    expect(d1.deletedIds).toEqual([c.id, a.id]);
    expect(d1.deletedCursor).toBe(noParam.deletedCursor);
    const d2 = await list(w, { deletedAfter: d1.deletedCursor });
    expect(d2.deletedIds).toEqual([]);
    expect(d2.deletedCursor).toBe(d1.deletedCursor);
    await del(w, w.xSub, b.id);
    const d3 = await list(w, { deletedAfter: d1.deletedCursor });
    expect(d3.deletedIds).toEqual([b.id]);
    expect(BigInt(d3.deletedCursor)).toBeGreaterThan(BigInt(d1.deletedCursor));
  });

  it("201 deletions: first poll 200 ids, next poll from the cursor the last 1", async () => {
    const w = await world();
    await pool.query(
      `insert into chat_message (org_id, room_id, author_id, body, created_at, deleted_at, deleted_by, del_seq)
       select $1, $2, $3, '', $4::timestamptz, now(), 'x', nextval('chat_message_del_seq')
       from generate_series(1, 201)`,
      [w.orgId, w.r1, w.x, at(-1000).toISOString()],
    );
    const p1 = await list(w, { deletedAfter: "0" });
    expect(p1.deletedIds).toHaveLength(200);
    const p2 = await list(w, { deletedAfter: p1.deletedCursor });
    expect(p2.deletedIds).toHaveLength(1);
    expect(new Set([...p1.deletedIds, ...p2.deletedIds]).size).toBe(201);
  });

  it("expired and other rooms' deletions are not reported", async () => {
    const w = await world();
    const old = await seed(w.orgId, w.r1, w.x, new Date(NOW.getTime() - 8 * DAY));
    const inR2 = await seed(w.orgId, w.r2, w.x, at(-1000));
    await pool.query(
      `update chat_message set body = '', deleted_at = now(), deleted_by = 'x',
         del_seq = nextval('chat_message_del_seq') where id = any($1::bigint[])`,
      [[old.id, inR2.id]],
    );
    const r = await list(w, { deletedAfter: "0" });
    expect(r.deletedIds).toEqual([]);
  });
});

describe("chat (db): read and unread", () => {
  const mark = (
    w: W,
    sub: string,
    id: string,
    o: { room?: string; access?: "member" | "super_admin" } = {},
  ) => markRead(pool, w.scope, sub, o.access ?? "member", "user", o.room ?? w.r1, id, NOW);
  const state = (w: W, memberId: string) =>
    one(
      "select last_read_id::text as v, updated_at from chat_read where member_id = $1 and room_id = $2",
      [memberId, w.r1],
    );

  it("stores the id; lower id is a no-op; higher id clamps to the max (deleted and expired count)", async () => {
    const w = await world();
    const old = await seed(w.orgId, w.r1, w.x, new Date(NOW.getTime() - 8 * DAY));
    const a = await seed(w.orgId, w.r1, w.x, at(-2000));
    const b = await seed(w.orgId, w.r1, w.x, at(-1000));
    expect(await mark(w, w.ySub, a.id)).toMatchObject({ ok: true, value: { lastReadId: a.id } });
    const row = await state(w, w.y);
    expect(row.v).toBe(a.id);
    await new Promise((r) => setTimeout(r, 5));
    expect(await mark(w, w.ySub, old.id)).toMatchObject({ ok: true, value: { lastReadId: a.id } });
    expect(await state(w, w.y)).toEqual(row);
    await del(w, w.xSub, b.id);
    const big = "9223372036854775807";
    expect(await mark(w, w.ySub, big)).toMatchObject({ ok: true, value: { lastReadId: b.id } });
    const empty = await world();
    expect(await mark(empty, empty.ySub, "5")).toMatchObject({
      ok: true,
      value: { lastReadId: null },
    });
    expect(await count("chat_read where room_id = $1", [empty.r1])).toBe(0);
  });

  it("super-admin and a sub without a member row -> 200 { null, 0 }, no row; unknown room -> 404", async () => {
    const w = await world();
    const m = await seed(w.orgId, w.r1, w.x, at(-1000));
    const none = { ok: true, value: { lastReadId: null, unread: 0 } };
    expect(await mark(w, w.ySub, m.id, { access: "super_admin" })).toMatchObject(none);
    expect(await mark(w, randomUUID(), m.id)).toMatchObject(none);
    expect(await count("chat_read where org_id = $1", [w.orgId])).toBe(0);
    expect(await mark(w, w.ySub, m.id, { room: randomUUID() })).toMatchObject(NOT_FOUND);
    const other = await world();
    expect(await mark(w, w.ySub, m.id, { room: other.r1 })).toMatchObject(NOT_FOUND);
    expect(await count("chat_read where org_id = $1", [other.orgId])).toBe(0);
  });

  it("unread counts the window of others' live messages after the read id; GET and mark-read agree", async () => {
    const w = await world();
    await seed(w.orgId, w.r1, w.x, new Date(NOW.getTime() - 8 * DAY)); // expired
    const a = await seed(w.orgId, w.r1, w.x, at(-4000));
    const b = await seed(w.orgId, w.r1, w.x, at(-3000));
    const gone = await seed(w.orgId, w.r1, w.x, at(-2000));
    await seed(w.orgId, w.r1, w.y, at(-1500)); // own
    await seed(w.orgId, w.r2, w.x, at(-1000)); // other room
    await del(w, w.xSub, gone.id);
    const g0 = await list(w);
    expect(g0).toMatchObject({ unread: 2, lastReadId: null });
    const m = await mark(w, w.ySub, a.id);
    expect(m).toMatchObject({ ok: true, value: { lastReadId: a.id, unread: 1 } });
    const g1 = await list(w);
    expect(g1).toMatchObject({ unread: 1, lastReadId: a.id });
    expect(b.id).toBeDefined();
    const sa = await list(w, {}, w.ySub, w.r1, "super_admin");
    expect(sa).toMatchObject({ unread: 0, lastReadId: null });
    const nm = await list(w, {}, randomUUID());
    expect(nm).toMatchObject({ unread: 0, lastReadId: null });
  });
});

describe("chat (db): org scope (delete, read, deletions)", () => {
  it("another org's room or message -> 404, nothing written", async () => {
    const w = await world();
    const other = await world();
    const m = await seed(other.orgId, other.r1, other.x, at(-1000));
    expect(await del(w, w.xSub, m.id, { tier: "admin", room: other.r1 })).toMatchObject(NOT_FOUND);
    expect(
      await markRead(pool, w.scope, w.xSub, "member", "user", other.r1, m.id, NOW),
    ).toMatchObject(NOT_FOUND);
    expect(
      await listMessages(
        pool,
        w.scope,
        w.xSub,
        "member",
        "user",
        other.r1,
        { limit: 50, deletedAfter: "0" },
        NOW,
      ),
    ).toMatchObject(NOT_FOUND);
    expect((await msgRow(m.id)).deleted_at).toBeNull();
    expect(await count("chat_read where org_id = $1", [other.orgId])).toBe(0);
  });
});

describe("chat (db): mentions", () => {
  const mr = (memberId: string, start: number, end: number) => ({ memberId, start, end });
  const mentionRows = (orgId: string) => count("chat_message_mention where org_id = $1", [orgId]);

  it("stores mentions with org_id; DTO lists them sorted with current names; self-mention allowed", async () => {
    const w = await world();
    await pool.query("update members set display_name = 'An' where id = $1", [w.x]);
    await pool.query("update members set display_name = 'Bo' where id = $1", [w.y]);
    const r = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "@Bo hi @An", NOW, [
      mr(w.x, 7, 10),
      mr(w.y, 0, 3),
    ]);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.value.mentions).toEqual([
      { memberId: w.y, displayName: "Bo", start: 0, end: 3 },
      { memberId: w.x, displayName: "An", start: 7, end: 10 },
    ]);
    expect(await mentionRows(w.orgId)).toBe(2);
    const l = await listMessages(pool, w.scope, w.xSub, "member", "user", w.r1, { limit: 50 }, NOW);
    expect(l.ok && l.value.messages[0]!.mentions).toEqual(r.value.mentions);
  });

  it("unknown, deactivated or other-org mention -> 422 invalid_mention, nothing written", async () => {
    const w = await world();
    const other = await world();
    const gone = await addMember(pool, w.orgId);
    await pool.query("update members set status = 'deactivated' where id = $1", [gone]);
    for (const id of [randomUUID(), gone, other.x]) {
      const r = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "@Bo hi", NOW, [
        mr(w.y, 0, 0 + 3),
        mr(id, 4, 6),
      ]);
      expect(r).toEqual({ ok: false, status: 422, code: "invalid_mention" });
    }
    expect(await msgCount(w.r1)).toBe(0);
    expect(await mentionRows(w.orgId)).toBe(0);
    expect(await mentionRows(other.orgId)).toBe(0);
  });

  it("a rename after posting shows the current name; a deactivated member still shows", async () => {
    const w = await world();
    const p = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "@Bo", NOW, [mr(w.y, 0, 3)]);
    expect(p).toMatchObject({ ok: true });
    await pool.query(
      "update members set display_name = 'Bảo Mới', status = 'deactivated' where id = $1",
      [w.y],
    );
    const l = await listMessages(pool, w.scope, w.xSub, "member", "user", w.r1, { limit: 50 }, NOW);
    expect(l.ok && l.value.messages[0]!.mentions).toEqual([
      { memberId: w.y, displayName: "Bảo Mới", start: 0, end: 3 },
    ]);
  });

  it("unsend deletes the mention rows in the same transaction; DTO and list show mentions []", async () => {
    const w = await world();
    const p = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "@Bo", NOW, [mr(w.y, 0, 3)]);
    if (!p.ok) throw new Error("post failed");
    expect(await mentionRows(w.orgId)).toBe(1);
    const d = await del(w, w.xSub, p.value.id, { at: at(1000) });
    expect(d).toMatchObject({ ok: true, value: { deleted: true, mentions: [] } });
    expect(await mentionRows(w.orgId)).toBe(0);
    const l = await listMessages(
      pool,
      w.scope,
      w.xSub,
      "member",
      "user",
      w.r1,
      { limit: 50 },
      at(2000),
    );
    expect(l.ok && l.value.messages[0]).toMatchObject({ deleted: true, mentions: [] });
  });

  it("7-day cleanup and deleteRoom(force) remove mention rows", async () => {
    const w = await world();
    const old = await seed(w.orgId, w.r1, w.x, at(-8 * DAY), "@Bo old");
    await pool.query(
      "insert into chat_message_mention (org_id, message_id, member_id, start_cp, end_cp) values ($1, $2, $3, 0, 3)",
      [w.orgId, old.id, w.y],
    );
    await postMessage(pool, w.scope, w.xSub, "member", w.r1, "@Bo new", NOW, [mr(w.y, 0, 3)]);
    expect(await mentionRows(w.orgId)).toBe(1);
    expect(await deleteRoom(pool, w.scope, randomUUID(), w.r1, true)).toMatchObject({ ok: true });
    expect(await mentionRows(w.orgId)).toBe(0);
  });
});

describe("chat (db): mention notifications", () => {
  const mr = (memberId: string, start: number, end: number) => ({ memberId, start, end });
  const bell = (orgId: string, memberId?: string) =>
    pool
      .query(
        `select member_id, kind, entity_type, entity_id, payload, read_at from notifications
         where org_id = $1 and kind = 'chat_mention' and ($2::uuid is null or member_id = $2)
         order by created_at, id`,
        [orgId, memberId ?? null],
      )
      .then((r) => r.rows);
  const post = (
    w: W,
    body: string,
    ms: { memberId: string; start: number; end: number }[],
    t = NOW,
    room = w.r1,
  ) => postMessage(pool, w.scope, w.xSub, "member", room, body, t, ms);

  it("fan-out: A and B get one chat_mention each, the author none; entity = (room, room id), payload has sender, room code, excerpt, messageId", async () => {
    const w = await world();
    const z = await addMember(pool, w.orgId);
    await pool.query("update members set display_name = 'Lan' where id = $1", [w.x]);
    const r = await post(w, "@a @b @x hi", [mr(w.y, 0, 2), mr(z, 3, 5), mr(w.x, 6, 8)]);
    if (!r.ok) throw new Error("post failed");
    const rows = await bell(w.orgId);
    expect(rows.map((n) => n.member_id).sort()).toEqual([w.y, z].sort());
    for (const n of rows) {
      expect(n).toMatchObject({ entity_type: "room", entity_id: w.r1, read_at: null });
      expect(n.payload).toEqual({
        room: "R1",
        sender: "Lan",
        excerpt: "@a @b @x hi",
        messageId: r.value.id,
      });
    }
  });

  it("a member mentioned twice in one message gets one notification", async () => {
    const w = await world();
    const r = await post(w, "@y and @y", [mr(w.y, 0, 2), mr(w.y, 7, 9)]);
    expect(r).toMatchObject({ ok: true });
    expect(await bell(w.orgId, w.y)).toHaveLength(1);
  });

  it("self-mention writes no notification", async () => {
    const w = await world();
    expect(await post(w, "@x", [mr(w.x, 0, 2)])).toMatchObject({ ok: true });
    expect(await bell(w.orgId)).toHaveLength(0);
  });

  it("other-org or deactivated mention -> 422 invalid_mention and no notification row", async () => {
    const w = await world();
    const other = await world();
    const gone = await addMember(pool, w.orgId);
    await pool.query("update members set status = 'deactivated' where id = $1", [gone]);
    for (const id of [gone, other.x]) {
      expect(await post(w, "@y @z", [mr(w.y, 0, 2), mr(id, 3, 5)])).toEqual({
        ok: false,
        status: 422,
        code: "invalid_mention",
      });
    }
    expect(await bell(w.orgId)).toHaveLength(0);
    expect(await bell(other.orgId)).toHaveLength(0);
  });

  it("a refused post (429, room_disabled) writes no notification", async () => {
    const w = await world();
    for (let i = 0; i < 20; i++) await seed(w.orgId, w.r1, w.x, at(-1000), "m");
    expect(await post(w, "@y", [mr(w.y, 0, 2)])).toMatchObject({ ok: false, status: 429 });
    const empty = await addRoom(pool, w.orgId, "R3", { seatCounter: 1 });
    await pool.query("update rooms set disabled_at = $2, disabled_by = 'sub-x' where id = $1", [
      empty,
      NOW.toISOString(),
    ]);
    expect(await post(w, "@y", [mr(w.y, 0, 2)], NOW, empty)).toEqual({
      ok: false,
      status: 422,
      code: "room_disabled",
    });
    expect(await bell(w.orgId)).toHaveLength(0);
  });

  it("the recipient lists the row; another member and another org do not see it", async () => {
    const w = await world();
    const other = await world();
    expect(await post(w, "@y", [mr(w.y, 0, 2)])).toMatchObject({ ok: true });
    const q = { limit: 20, before: null };
    const mine = await listMyNotifications(pool, w.scope, w.ySub, "member", q, NOW);
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({
      kind: "chat_mention",
      entity: { type: "room", id: w.r1 },
      payload: { room: "R1", excerpt: "@y" },
    });
    expect((await listMyNotifications(pool, w.scope, w.xSub, "member", q, NOW)).items).toEqual([]);
    expect(
      (await listMyNotifications(pool, other.scope, other.ySub, "member", q, NOW)).items,
    ).toEqual([]);
  });

  it("unsend deletes the recipients' unread chat_mention rows for that message and keeps read ones and other messages' rows", async () => {
    const w = await world();
    const z = await addMember(pool, w.orgId);
    const m1 = await post(w, "@y @z", [mr(w.y, 0, 2), mr(z, 3, 5)], at(2000));
    const m2 = await post(w, "@y", [mr(w.y, 0, 2)], at(4000));
    if (!m1.ok || !m2.ok) throw new Error("post failed");
    await pool.query(
      "update notifications set read_at = $2 where member_id = $1 and payload->>'messageId' = $3",
      [z, NOW.toISOString(), m1.value.id],
    );
    expect(await del(w, w.xSub, m1.value.id, { at: at(10000) })).toMatchObject({ ok: true });
    const left = await bell(w.orgId);
    // y's unread row for m1 is gone; z's read row for m1 stays; y's row for m2 stays.
    expect(left.map((n) => [n.member_id, n.payload.messageId]).sort()).toEqual(
      [
        [z, m1.value.id],
        [w.y, m2.value.id],
      ].sort(),
    );
  });

  it("markRead past the message marks its chat_mention read; a later message's row stays unread; a no-op read changes nothing; another room's rows stay", async () => {
    const w = await world();
    const m1 = await post(w, "@y", [mr(w.y, 0, 2)], at(2000));
    const m2 = await post(w, "@y", [mr(w.y, 0, 2)], at(4000));
    const other = await post(w, "@y", [mr(w.y, 0, 2)], at(6000), w.r2);
    if (!m1.ok || !m2.ok || !other.ok) throw new Error("post failed");
    const read = (id: string, t: Date) =>
      markRead(pool, w.scope, w.ySub, "member", "user", w.r1, id, t);
    const state = async () =>
      new Map(
        (await bell(w.orgId, w.y)).map((n) => [
          n.payload.messageId as string,
          n.read_at as Date | null,
        ]),
      );
    expect(await read(m1.value.id, at(10000))).toMatchObject({ ok: true });
    let st = await state();
    expect(st.get(m1.value.id)).toEqual(at(10000));
    expect(st.get(m2.value.id)).toBeNull();
    expect(st.get(other.value.id)).toBeNull();
    // A repeat or lower id advances nothing: the first read_at is kept.
    expect(await read(m1.value.id, at(50000))).toMatchObject({ ok: true });
    st = await state();
    expect(st.get(m1.value.id)).toEqual(at(10000));
    expect(st.get(m2.value.id)).toBeNull();
  });
});
