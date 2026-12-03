import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import type { PushConfig } from "./config";
import { sendMentionPushes, type PushSend } from "./send";
import { subscribeOwn, unsubscribeOwn } from "./subscriptions";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const cfg: PushConfig = { mode: "on", publicKey: "P", privateKey: "K", subject: "mailto:a@b.c" };
const subOf = async (id: string) =>
  (await pool.query("select sub from members where id = $1", [id])).rows[0].sub as string;
const input = (endpoint: string) => ({
  endpoint,
  p256dh: "B".repeat(87),
  auth: "a".repeat(22),
  userAgent: null,
});
const ep = (tag = "") => `https://fcm.googleapis.com/fcm/send/${randomUUID()}${tag}`;
const rowsOf = async (orgId: string, member?: string) =>
  (
    await pool.query(
      "select * from push_subscriptions where org_id = $1 and ($2::uuid is null or member_id = $2)",
      [orgId, member ?? null],
    )
  ).rows;

describe("push subscriptions (db)", () => {
  it("subscribe inserts, then a second subscribe with new keys upserts (one row)", async () => {
    const { orgId, scope } = newOrg();
    const m = await addMember(pool, orgId);
    const e = ep();
    expect(await subscribeOwn(pool, scope, await subOf(m), input(e))).toEqual({ ok: true });
    await subscribeOwn(pool, scope, await subOf(m), { ...input(e), auth: "z".repeat(22) });
    const rows = await rowsOf(orgId, m);
    expect(rows).toHaveLength(1);
    expect(rows[0].auth).toBe("z".repeat(22));
  });

  it("the same endpoint subscribed by member B and then by an org-2 member moves the row", async () => {
    const o1 = newOrg();
    const o2 = newOrg();
    const a = await addMember(pool, o1.orgId);
    const b = await addMember(pool, o1.orgId);
    const c = await addMember(pool, o2.orgId);
    const e = ep();
    await subscribeOwn(pool, o1.scope, await subOf(a), input(e));
    await subscribeOwn(pool, o1.scope, await subOf(b), input(e));
    expect(await rowsOf(o1.orgId, a)).toHaveLength(0);
    expect(await rowsOf(o1.orgId, b)).toHaveLength(1);
    await subscribeOwn(pool, o2.scope, await subOf(c), input(e));
    expect(await rowsOf(o1.orgId)).toHaveLength(0);
    expect(await rowsOf(o2.orgId, c)).toHaveLength(1);
  });

  it("unsubscribe deletes own row only, idempotent; B cannot unsubscribe A's endpoint", async () => {
    const { orgId, scope } = newOrg();
    const a = await addMember(pool, orgId);
    const b = await addMember(pool, orgId);
    const e = ep();
    await subscribeOwn(pool, scope, await subOf(a), input(e));
    expect(await unsubscribeOwn(pool, scope, await subOf(b), e)).toEqual({ ok: true });
    expect(await rowsOf(orgId, a)).toHaveLength(1);
    expect(await unsubscribeOwn(pool, scope, await subOf(a), e)).toEqual({ ok: true });
    expect(await unsubscribeOwn(pool, scope, await subOf(a), e)).toEqual({ ok: true });
    expect(await rowsOf(orgId, a)).toHaveLength(0);
    expect(await unsubscribeOwn(pool, scope, randomUUID(), e)).toMatchObject({
      ok: false,
      code: "not_allowed",
    });
  });

  it("an org-2 caller cannot unsubscribe org 1's endpoint", async () => {
    const o1 = newOrg();
    const o2 = newOrg();
    const a = await addMember(pool, o1.orgId);
    const c = await addMember(pool, o2.orgId);
    const e = ep();
    await subscribeOwn(pool, o1.scope, await subOf(a), input(e));
    await unsubscribeOwn(pool, o2.scope, await subOf(c), e);
    expect(await rowsOf(o1.orgId, a)).toHaveLength(1);
  });

  it("an 11th distinct endpoint evicts the oldest; the count stays 10", async () => {
    const { orgId, scope } = newOrg();
    const m = await addMember(pool, orgId);
    const sub = await subOf(m);
    const first = ep();
    await subscribeOwn(pool, scope, sub, input(first));
    await pool.query(
      "update push_subscriptions set created_at = now() - interval '1 day' where endpoint = $1",
      [first],
    );
    for (let i = 0; i < 10; i++) await subscribeOwn(pool, scope, sub, input(ep()));
    const rows = await rowsOf(orgId, m);
    expect(rows).toHaveLength(10);
    expect(rows.some((r) => r.endpoint === first)).toBe(false);
  });

  it("deactivated, left or missing members get 422 not_allowed", async () => {
    const { orgId, scope } = newOrg();
    const d = await addMember(pool, orgId);
    const l = await addMember(pool, orgId);
    await pool.query("update members set status = 'deactivated' where id = $1", [d]);
    await pool.query("update members set left_org_at = now() where id = $1", [l]);
    for (const sub of [await subOf(d), await subOf(l), randomUUID()]) {
      expect(await subscribeOwn(pool, scope, sub, input(ep()))).toMatchObject({
        ok: false,
        status: 422,
        code: "not_allowed",
      });
    }
    expect(await rowsOf(orgId)).toHaveLength(0);
  });
});

describe("mention sender (db)", () => {
  async function world() {
    const { orgId, scope } = newOrg();
    const room = await addRoom(pool, orgId, "P1");
    const [a, b, c, d] = [
      await addMember(pool, orgId),
      await addMember(pool, orgId),
      await addMember(pool, orgId),
      await addMember(pool, orgId),
    ];
    const sub = async (m: string, n: number) => {
      const e = ep(`-${n}`);
      await subscribeOwn(pool, scope, await subOf(m), input(e));
      return e;
    };
    const eps = {
      a: [await sub(a, 1)],
      b: [await sub(b, 1), await sub(b, 2)],
      c: [await sub(c, 1)],
      d: [await sub(d, 1)],
    };
    const msg = (
      await pool.query(
        "insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, 'hi') returning id::text as id",
        [orgId, room, a],
      )
    ).rows[0].id as string;
    const run = (send: PushSend, mentioned: string[], over: { scope?: typeof scope } = {}) =>
      sendMentionPushes(
        {
          scope: over.scope ?? scope,
          messageId: msg,
          roomId: room,
          authorMemberId: a,
          senderName: "Author",
          body: "@B @C hi",
          mentionedMemberIds: mentioned,
        },
        { db: pool, config: () => cfg, send, log: () => {} },
      );
    return { orgId, scope, a, b, c, d, eps, msg, run };
  }

  it("one push per subscription of mentioned members; author and unmentioned get none; payload org is the scope org", async () => {
    const w = await world();
    const seen: { endpoint: string; payload: string }[] = [];
    await w.run(
      async (t, payload) => void seen.push({ endpoint: t.endpoint, payload }),
      [w.b, w.c, w.a],
    );
    expect(seen.map((s) => s.endpoint).sort()).toEqual([...w.eps.b, ...w.eps.c].sort());
    expect(JSON.parse(seen[0].payload)).toMatchObject({
      org: w.orgId,
      roomName: "Room P1",
      sender: "Author",
    });
  });

  it("is org-scoped: a mentioned id of another org gets nothing", async () => {
    const w = await world();
    const o2 = newOrg();
    const x = await addMember(pool, o2.orgId);
    await subscribeOwn(pool, o2.scope, await subOf(x), input(ep()));
    const seen: string[] = [];
    await w.run(async (t) => void seen.push(t.endpoint), [x]);
    expect(seen).toEqual([]);
  });

  it("skips members who left or are deactivated", async () => {
    const w = await world();
    await pool.query("update members set left_org_at = now() where id = $1", [w.b]);
    await pool.query("update members set status = 'deactivated' where id = $1", [w.c]);
    const seen: string[] = [];
    await w.run(async (t) => void seen.push(t.endpoint), [w.b, w.c]);
    expect(seen).toEqual([]);
  });

  it("an unsent message sends nothing", async () => {
    const w = await world();
    await pool.query(
      "update chat_message set deleted_at = now(), deleted_by = 'x', del_seq = 1, body = '' where id = $1::bigint",
      [w.msg],
    );
    const seen: string[] = [];
    await w.run(async (t) => void seen.push(t.endpoint), [w.b]);
    expect(seen).toEqual([]);
  });

  it("410/404 deletes the row; 500 keeps it; a success sets last_success_at once a day", async () => {
    const w = await world();
    const [b1, b2] = w.eps.b;
    const gone = Object.assign(new Error("x"), { statusCode: 410 });
    const bad = Object.assign(new Error("x"), { statusCode: 500 });
    await w.run(
      async (t) => {
        if (t.endpoint === b1) throw gone;
        if (t.endpoint === b2) throw bad;
      },
      [w.b],
    );
    const left = await rowsOf(w.orgId, w.b);
    expect(left.map((r) => r.endpoint)).toEqual([b2]);
    expect(left[0].last_success_at).toBeNull();

    await w.run(async () => {}, [w.b]);
    const first = (await rowsOf(w.orgId, w.b))[0].last_success_at as Date;
    expect(first).not.toBeNull();
    await w.run(async () => {}, [w.b]);
    expect((await rowsOf(w.orgId, w.b))[0].last_success_at).toEqual(first);
  });
});
