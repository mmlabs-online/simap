// BUG-042: `delete … where id in (select … limit n for update skip locked)` can delete more than n rows when the
// subquery is the rescanned side of a Nested Loop Semi Join. These tests force that plan (planner settings of one
// pool, stale statistics, rows inserted oldest first) and check that each bounded delete stays bounded.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { pngOf } from "@/test/photo-fixtures";
import { CHAT_LIMITS } from "@/lib/chat/rate";
import { NOTIFICATION_LIMITS } from "@/lib/notifications/types";
import { validateChatImage } from "@/lib/validate/chat-image";
import { postMessage, sweepRoom } from "@/server/chat/chat";
import { postImageMessage } from "@/server/chat/images";
import { writeNotifications } from "@/server/notifications/write";
import { withTx } from "./tx";

const NOW = new Date("2026-12-01T05:00:00.000Z");
const DAY = 86_400_000;
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** Session settings of the `forced` pool only: they leave a plain Nested Loop as the way to run the semi join. */
const FORCED = [
  "hashjoin",
  "mergejoin",
  "material",
  "memoize",
  "hashagg",
  "indexscan",
  "indexonlyscan",
  "bitmapscan",
]
  .map((s) => `-c enable_${s}=off`)
  .join(" ");
const TABLES = ["chat_message", "chat_image", "notifications"];

// The statements as they were before the fix; each control proves that the forced plan over-deletes.
const OLD_ROOM_SWEEP = `delete from chat_message where org_id = $1 and id in (
  select id from chat_message
  where org_id = $1 and room_id = $2 and created_at <= $3::timestamptz - interval '7 days'
  order by id limit ${CHAT_LIMITS.cleanupBatch} for update skip locked)`;
const OLD_ORG_SWEEP = `delete from chat_message where org_id = $1 and id in (
  select m.id from chat_image ci
  join chat_message m on m.org_id = ci.org_id and m.id = ci.message_id
  where ci.org_id = $1 and ci.created_at <= $2::timestamptz - interval '7 days'
    and m.created_at <= $2::timestamptz - interval '7 days'
  order by ci.created_at, ci.message_id limit ${CHAT_LIMITS.orgImageSweepBatch}
  for update of m skip locked)`;
const OLD_NOTIFICATIONS = `delete from notifications where org_id = $1 and id in (
  select id from notifications
  where org_id = $1 and member_id = any($2::uuid[]) and created_at <= $3::timestamptz
  order by created_at, id limit ${NOTIFICATION_LIMITS.cleanupBatch} for update skip locked)`;

let pool: pg.Pool;
let forced: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  forced = new pg.Pool({ connectionString: inject("simapTestDbUrl"), options: FORCED });
  await assertTestDb(forced);
  // No auto-analyze: the statistics must stay as each case leaves them.
  for (const t of TABLES) await pool.query(`alter table ${t} set (autovacuum_enabled = false)`);
});
afterAll(async () => {
  for (const t of TABLES) await pool.query(`alter table ${t} reset (autovacuum_enabled)`);
  await forced.end();
  await pool.end();
});

const column = async <T>(sql: string, values: unknown[]): Promise<T[]> =>
  (await pool.query(sql, values)).rows.map((r) => r.v as T);
const count = async (from: string, values: unknown[]) =>
  (await column<number>(`select count(*)::int as v from ${from}`, values))[0]!;
const subOf = async (memberId: string) =>
  (await column<string>("select sub as v from members where id = $1", [memberId]))[0]!;

async function orgWorld() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1");
  const r2 = await addRoom(pool, o.orgId, "R2");
  const x = await addMember(pool, o.orgId);
  return { ...o, r1, r2, x, xSub: await subOf(x) };
}
type W = Awaited<ReturnType<typeof orgWorld>>;

/** Text messages, one millisecond apart from `start`, inserted oldest first. Returns the ids in that order. */
const seedTexts = (w: W, room: string, n: number, start: Date) =>
  column<string>(
    `insert into chat_message (org_id, room_id, author_id, body, created_at)
     select $1, $2, $3, 'm', $4::timestamptz + i * interval '1 millisecond'
     from generate_series(1, $5::int) i order by i
     returning id::text as v`,
    [w.orgId, room, w.x, start.toISOString(), n],
  );

/** Image messages, one second apart from `start`, inserted oldest first. Returns the message ids in that order. */
async function seedImages(w: W, room: string, n: number, start: Date): Promise<string[]> {
  const ids: string[] = [];
  const bytes = Buffer.alloc(100, 7);
  for (let i = 0; i < n; i++) {
    const createdAt = new Date(start.getTime() + i * 1000).toISOString();
    const [id] = await column<string>(
      `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, created_at)
       values ($1, $2, $3, '', true, $4, $5) returning id::text as v`,
      [w.orgId, room, w.x, randomUUID(), createdAt],
    );
    await pool.query(
      `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at)
       values ($1, $2, 'image/png', 4, 4, 100, sha256($3::bytea), $3::bytea, $4)`,
      [w.orgId, id, bytes, createdAt],
    );
    ids.push(id!);
  }
  return ids;
}

/** Statistics taken while the case's org has no row yet, so the planner expects about one row for it. */
async function staleChat(): Promise<W> {
  await pool.query("truncate chat_message cascade");
  const filler = await orgWorld();
  await seedTexts(filler, filler.r1, 1, NOW);
  await seedImages(filler, filler.r1, 2, NOW);
  await pool.query("analyze chat_message, chat_image");
  return orgWorld();
}

const notifications = (w: W, memberId: string, n: number, start: Date) =>
  column<string>(
    `insert into notifications (org_id, member_id, kind, entity_type, entity_id, created_at)
     select $1, $2, 'seat_assigned', 'seat', gen_random_uuid(), $3::timestamptz + i * interval '1 millisecond'
     from generate_series(1, $4::int) i order by i
     returning id::text as v`,
    [w.orgId, memberId, start.toISOString(), n],
  );

async function staleNotifications(): Promise<W> {
  await pool.query("truncate notifications");
  const filler = await orgWorld();
  await notifications(filler, filler.x, 3, NOW);
  await pool.query("analyze notifications");
  return orgWorld();
}

/** Rows one statement deletes on the forced pool; rolled back. */
async function rolledBack(sql: string, values: unknown[]): Promise<number> {
  const c = await forced.connect();
  try {
    await c.query("begin");
    return (await c.query(sql, values)).rowCount ?? 0;
  } finally {
    await c.query("rollback");
    c.release();
  }
}

describe("bounded delete: room sweep (db)", () => {
  const seed = async () => {
    const w = await staleChat();
    const old = await seedTexts(w, w.r1, 600, at(-8 * DAY));
    await seedTexts(w, w.r2, 3, at(-8 * DAY));
    const [live] = await seedTexts(w, w.r1, 1, at(-DAY));
    return { w, old, live: live! };
  };
  const oldLeft = (w: W, room: string) =>
    count("chat_message where org_id = $1 and room_id = $2 and created_at <= $3", [
      w.orgId,
      room,
      at(-7 * DAY),
    ]);

  it("control: the old statement deletes more than the limit under the forced plan", async () => {
    const { w } = await seed();
    expect(await rolledBack(OLD_ROOM_SWEEP, [w.orgId, w.r1, NOW.toISOString()])).toBeGreaterThan(
      CHAT_LIMITS.cleanupBatch,
    );
  });

  it("a text post deletes exactly the limit of the room's expired rows", async () => {
    const { w, old, live } = await seed();
    expect((await postMessage(forced, w.scope, w.xSub, "member", w.r1, "hi", NOW)).ok).toBe(true);
    expect(await oldLeft(w, w.r1)).toBe(old.length - CHAT_LIMITS.cleanupBatch);
    expect(await oldLeft(w, w.r2)).toBe(3);
    expect(await count("chat_message where id = $1", [live])).toBe(1);
  });

  it("a row locked by another transaction is skipped, not waited for, and the limit holds", async () => {
    const { w, old } = await seed();
    const locker = await pool.connect();
    try {
      await locker.query("begin");
      await locker.query("select 1 from chat_message where id = $1 for update", [old[0]]);
      await withTx(forced, async (c) => {
        await c.query("set local lock_timeout = '1s'");
        await sweepRoom(c, w.scope, w.r1, NOW);
      });
    } finally {
      await locker.query("rollback");
      locker.release();
    }
    expect(await count("chat_message where id = $1", [old[0]])).toBe(1);
    expect(await oldLeft(w, w.r1)).toBe(old.length - CHAT_LIMITS.cleanupBatch);
  });
});

describe("bounded delete: org image sweep (db)", () => {
  const seed = async () => {
    const w = await staleChat();
    const old = await seedImages(w, w.r2, 30, at(-9 * DAY));
    const other = await orgWorld();
    await seedImages(other, other.r1, 1, at(-9 * DAY));
    return { w, old, other };
  };

  it("control: the old statement deletes more than the limit under the forced plan", async () => {
    const { w } = await seed();
    expect(await rolledBack(OLD_ORG_SWEEP, [w.orgId, NOW.toISOString()])).toBeGreaterThan(
      CHAT_LIMITS.orgImageSweepBatch,
    );
  });

  it("an image post deletes exactly the limit, oldest first, with their images, in its own org", async () => {
    const { w, old, other } = await seed();
    const img = validateChatImage(pngOf(30, 20), "image/png");
    if (!img.ok) throw new Error("fixture");
    const posted = await postImageMessage(
      forced,
      w.scope,
      w.xSub,
      "member",
      w.r1,
      { mime: img.mime, width: img.width, height: img.height, bytes: Buffer.from(img.bytes) },
      randomUUID(),
      NOW,
    );
    expect(posted.ok).toBe(true);
    const newest = old.slice(CHAT_LIMITS.orgImageSweepBatch);
    const left = (table: string, id: string) =>
      column<string>(
        `select ${id}::text as v from ${table} where org_id = $1 and created_at <= $2 order by ${id}`,
        [w.orgId, at(-7 * DAY)],
      );
    expect(await left("chat_message", "id")).toEqual(newest);
    expect(await left("chat_image", "message_id")).toEqual(newest);
    expect(await count("chat_image where org_id = $1", [other.orgId])).toBe(1);
  });
});

describe("bounded delete: notifications retention (db)", () => {
  const seed = async () => {
    const w = await staleNotifications();
    const old = await notifications(w, w.x, 250, at(-40 * DAY));
    return { w, old };
  };

  it("control: the old statement deletes more than the limit under the forced plan", async () => {
    const { w } = await seed();
    expect(
      await rolledBack(OLD_NOTIFICATIONS, [w.orgId, [w.x], at(-30 * DAY).toISOString()]),
    ).toBeGreaterThan(NOTIFICATION_LIMITS.cleanupBatch);
  });

  it("a write deletes exactly the limit of expired rows, oldest first", async () => {
    const { w, old } = await seed();
    const event = {
      memberId: w.x,
      kind: "seat_assigned",
      entityType: "seat",
      entityId: randomUUID(),
      payload: {},
    } as Parameters<typeof writeNotifications>[3][number];
    const written = await withTx(forced, (c) =>
      writeNotifications(c, w.scope, randomUUID(), [event], NOW),
    );
    expect(written).toBe(1);
    expect(
      await column<string>(
        "select id::text as v from notifications where org_id = $1 and created_at <= $2 order by created_at",
        [w.orgId, at(-30 * DAY)],
      ),
    ).toEqual(old.slice(NOTIFICATION_LIMITS.cleanupBatch));
  });
});
