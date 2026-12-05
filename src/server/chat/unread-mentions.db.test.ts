import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { markRead } from "./chat";
import { countMyUnreadMentions } from "./unread-mentions";

let pool: pg.Pool;
const NOW = new Date("2026-12-01T05:00:00.000Z");
const DAY = 86_400_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const subOf = async (id: string) =>
  (await one("select sub from members where id = $1", [id])).sub as string;

/** Org with rooms R1, R2; me and other members. */
async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1");
  const r2 = await addRoom(pool, o.orgId, "R2");
  const me = await addMember(pool, o.orgId);
  const other = await addMember(pool, o.orgId);
  return { ...o, r1, r2, me, other, meSub: await subOf(me) };
}
type W = Awaited<ReturnType<typeof world>>;

/** A message by `author` in `room` mentioning each of `mentioned` (`times` ranges each); returns its id. */
async function post(
  w: W,
  room: string,
  author: string,
  mentioned: string[],
  o: { at?: Date; deleted?: boolean; times?: number } = {},
): Promise<string> {
  const deleted = o.deleted ?? false;
  const { id } = await one(
    `insert into chat_message (org_id, room_id, author_id, body, created_at, deleted_at, deleted_by, del_seq)
     values ($1, $2, $3, $4, $5, $6, $7, case when $6::timestamptz is null then null else nextval('chat_message_del_seq') end)
     returning id::text as id`,
    [
      w.orgId,
      room,
      author,
      deleted ? "" : "@x @x hi",
      (o.at ?? ago(1000)).toISOString(),
      deleted ? NOW.toISOString() : null,
      deleted ? "sub-x" : null,
    ],
  );
  if (!deleted) {
    for (const m of mentioned) {
      for (let i = 0; i < (o.times ?? 1); i++) {
        await pool.query(
          `insert into chat_message_mention (org_id, message_id, member_id, start_cp, end_cp)
           values ($1, $2, $3, $4, $5)`,
          [w.orgId, id, m, i * 3, i * 3 + 2],
        );
      }
    }
  }
  return id;
}

const count = (w: W, exclude: string | null = null, tier: "user" | "manager" = "user") =>
  countMyUnreadMentions(pool, w.scope, w.meSub, "member", tier, exclude, NOW);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("countMyUnreadMentions (db)", () => {
  it("counts an unread mention in another room", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.me]);
    expect(await count(w)).toBe(1);
  });

  it("a message mentioning the viewer twice counts once", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.me], { times: 2 });
    expect(await count(w)).toBe(1);
  });

  it("a mention at or before last_read_id is not counted; after markRead the count drops", async () => {
    const w = await world();
    const a = await post(w, w.r2, w.other, [w.me]);
    const b = await post(w, w.r2, w.other, [w.me]);
    expect(await count(w)).toBe(2);
    await pool.query(
      `insert into chat_read (org_id, member_id, room_id, last_read_id) values ($1, $2, $3, $4)`,
      [w.orgId, w.me, w.r2, a],
    );
    expect(await count(w)).toBe(1);
    const r = await markRead(pool, w.scope, w.meSub, "member", "user", w.r2, b, NOW);
    expect(r.ok).toBe(true);
    expect(await count(w)).toBe(0);
  });

  it("a mention older than 7 days is not counted", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.me], { at: ago(7 * DAY + 1000) });
    await post(w, w.r2, w.other, [w.me], { at: ago(6 * DAY) });
    expect(await count(w)).toBe(1);
  });

  it("an unsent (deleted) message is not counted", async () => {
    const w = await world();
    const id = await post(w, w.r2, w.other, [w.me]);
    expect(await count(w)).toBe(1);
    // keeps a stray mention row on purpose: deleted_at alone must exclude the message
    await pool.query(
      "update chat_message set deleted_at = $2, deleted_by = 'sub-x', body = '', del_seq = nextval('chat_message_del_seq') where id = $1",
      [id, NOW.toISOString()],
    );
    expect(await count(w)).toBe(0);
  });

  it("the viewer's own message mentioning themself is not counted", async () => {
    const w = await world();
    await post(w, w.r2, w.me, [w.me]);
    expect(await count(w)).toBe(0);
  });

  it("a mention of another member is not counted", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.other]);
    expect(await count(w)).toBe(0);
  });

  it("a mention in the excluded (shown) room is not counted; without excludeRoom it is", async () => {
    const w = await world();
    await post(w, w.r1, w.other, [w.me]);
    await post(w, w.r2, w.other, [w.me]);
    expect(await count(w)).toBe(2);
    expect(await count(w, w.r1)).toBe(1);
  });

  it("a mention in a disabled room is not counted for tier user, counted for manager", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.me]);
    await pool.query("update rooms set disabled_at = $2, disabled_by = 'sub-x' where id = $1", [
      w.r2,
      NOW.toISOString(),
    ]);
    expect(await count(w, null, "user")).toBe(0);
    expect(await count(w, null, "manager")).toBe(1);
  });

  it("another org's messages and mentions are never counted", async () => {
    const w = await world();
    const x = await world();
    await post(x, x.r2, x.other, [x.me]);
    expect(await count(w)).toBe(0);
    expect(await countMyUnreadMentions(pool, w.scope, x.meSub, "member", "user", null, NOW)).toBe(
      0,
    );
  });

  it("super_admin access returns 0", async () => {
    const w = await world();
    await post(w, w.r2, w.other, [w.me]);
    expect(
      await countMyUnreadMentions(pool, w.scope, w.meSub, "super_admin", "admin", null, NOW),
    ).toBe(0);
  });
});
