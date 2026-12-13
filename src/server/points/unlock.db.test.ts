import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import { updateWardrobeItem } from "@/server/wardrobe/edit";
import { listWardrobeItems } from "@/server/wardrobe/wardrobe";
import { readMemberBalance } from "./balance";
import { insertLedgerRow } from "./ledger";
import { reversePoints } from "./reversals";
import { listOwnUnlockedItemIds, unlockItem } from "./unlock";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Who = { id: string; sub: string };

/** An org with points on, a funded member and `n` priced items (price 10 each, names Item 0..). */
const setup = async (opts: { enabled?: boolean; funds?: number; items?: number } = {}) => {
  const { orgId, scope } = newOrg();
  if (opts.enabled !== false) {
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  }
  const member = async (funds = opts.funds ?? 25): Promise<Who> => {
    const id = await addMember(pool, orgId);
    const sub: string = (await pool.query("select sub from members where id = $1", [id])).rows[0]
      .sub;
    if (funds > 0) {
      await insertLedgerRow(pool, scope, {
        memberId: id,
        amount: funds,
        source: "grant",
        ref: randomUUID(),
        reason: "seed",
        actor: "system",
      });
    }
    return { id, sub };
  };
  const all = await listWardrobeItems(pool, scope);
  const ids = Object.values(all.items)
    .flat()
    .slice(0, opts.items ?? 3)
    .map((i) => i.id);
  for (const [n, id] of ids.entries()) {
    await pool.query("update wardrobe_items set price = 10, name = $2 where id = $1", [
      id,
      `Item ${n}`,
    ]);
  }
  return { orgId, scope, member, ids };
};
const ctxOf = (w: Who) => ({ sub: w.sub, access: "member" as const });
const unlock = (
  s: { scope: Parameters<typeof unlockItem>[1] },
  w: Who,
  item: string,
  rid = randomUUID(),
  expectedPrice: number | null = null,
) => unlockItem(pool, s.scope, ctxOf(w), item, { requestId: rid, expectedPrice });
const n = async (orgId: string, table: string, where = "true") =>
  (
    await pool.query(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [
      orgId,
    ])
  ).rows[0].n;

describe("unlockItem (db)", () => {
  it("201: one purchase row (-price, ref = requestId, reason = name, actor = sub) and one unlock row; spend drops, earned unchanged", async () => {
    const s = await setup();
    const m = await s.member();
    const rid = randomUUID();
    const r = await unlock(s, m, s.ids[0], rid);
    expect(r).toMatchObject({
      ok: true,
      status: 201,
      value: { unlock: { itemId: s.ids[0], price: 10 }, spend: 15 },
    });
    const led = (
      await pool.query("select * from points_ledger where org_id = $1 and source = 'purchase'", [
        s.orgId,
      ])
    ).rows;
    expect(led).toHaveLength(1);
    expect(led[0]).toMatchObject({
      member_id: m.id,
      amount: -10,
      ref: rid,
      reason: "Item 0",
      actor: m.sub,
    });
    const u = (await pool.query("select * from wardrobe_unlocks where org_id = $1", [s.orgId]))
      .rows;
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ member_id: m.id, item_id: s.ids[0], ledger_id: led[0].id });
    expect(await readMemberBalance(pool, s.scope, m.id)).toMatchObject({
      spend: 15,
      earnedAllTime: 25,
    });
  });

  it("not enough points -> 422, nothing written", async () => {
    const s = await setup({ funds: 9 });
    const m = await s.member();
    expect(await unlock(s, m, s.ids[0])).toEqual({
      ok: false,
      status: 422,
      code: "not_enough_points",
    });
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(0);
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(0);
  });

  it("same requestId again -> 200, same unlock and price, counts unchanged", async () => {
    const s = await setup();
    const m = await s.member();
    const rid = randomUUID();
    const first = await unlock(s, m, s.ids[0], rid);
    const again = await unlock(s, m, s.ids[0], rid);
    expect(again).toMatchObject({ ok: true, status: 200 });
    if (!first.ok || !again.ok) throw new Error("expected ok");
    expect(again.value).toEqual(first.value);
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(1);
  });

  it("expectedPrice equal to the price -> 201 as before", async () => {
    const s = await setup();
    const m = await s.member();
    const r = await unlock(s, m, s.ids[0], randomUUID(), 10);
    expect(r).toMatchObject({ ok: true, status: 201, value: { unlock: { price: 10 } } });
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(1);
  });

  it("expectedPrice different from the price -> 409 price_changed, nothing written", async () => {
    const s = await setup();
    const m = await s.member();
    const r = await unlock(s, m, s.ids[0], randomUUID(), 5);
    expect(r).toEqual({ ok: false, status: 409, code: "price_changed" });
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(0);
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(0);
  });

  it("same requestId after the price changed -> 200 with the first price, even with the old expectedPrice", async () => {
    const s = await setup();
    const m = await s.member();
    const rid = randomUUID();
    const first = await unlock(s, m, s.ids[0], rid, 10);
    await pool.query("update wardrobe_items set price = 20 where id = $1", [s.ids[0]]);
    const again = await unlock(s, m, s.ids[0], rid, 10);
    expect(again).toMatchObject({ ok: true, status: 200 });
    if (!first.ok || !again.ok) throw new Error("expected ok");
    expect(again.value).toEqual(first.value);
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
  });

  it("an Admin price change holding the item vs an unlock with the old expectedPrice -> price_changed, nothing debited", async () => {
    const s = await setup();
    const m = await s.member();
    const admin = await pool.connect();
    try {
      await admin.query("begin");
      await admin.query("select id from wardrobe_items where id = $1 for update", [s.ids[0]]);
      const pending = unlock(s, m, s.ids[0], randomUUID(), 10);
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await admin.query("update wardrobe_items set price = 20 where id = $1", [s.ids[0]]);
      await admin.query("commit");
      expect(await pending).toEqual({ ok: false, status: 409, code: "price_changed" });
      expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(0);
    } finally {
      admin.release();
    }
  });

  it("an unlock holding the item lock with the old expectedPrice commits first at the old price; the Admin price edit waits", async () => {
    const s = await setup();
    const m = await s.member();
    const blocker = await pool.connect();
    const waiting = async (count: number) => {
      for (const deadline = Date.now() + 5000; Date.now() < deadline;) {
        const { rows } = await pool.query(
          `select count(*)::int as n from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
        );
        if (rows[0].n >= count) return true;
        await new Promise((r) => setTimeout(r, 25));
      }
      return false;
    };
    let pendingUnlock: ReturnType<typeof unlock> | undefined;
    let pendingEdit: ReturnType<typeof updateWardrobeItem> | undefined;
    try {
      await blocker.query("begin");
      await blocker.query("lock table wardrobe_unlocks in share mode");
      // The unlock takes the item `for share` lock, then waits on its insert into wardrobe_unlocks.
      pendingUnlock = unlock(s, m, s.ids[0], randomUUID(), 10);
      expect(await waiting(1)).toBe(true);
      // The Admin edit needs `for update` on the same item, so it waits behind the unlock.
      pendingEdit = updateWardrobeItem(pool, s.scope, randomUUID(), s.ids[0], { price: 20 });
      expect(await waiting(2)).toBe(true);
      await blocker.query("commit");
      expect(await pendingUnlock).toMatchObject({
        ok: true,
        status: 201,
        value: { unlock: { price: 10 } },
      });
      expect(await pendingEdit).toMatchObject({ ok: true });
      expect(
        (
          await pool.query(
            "select amount from points_ledger where org_id = $1 and source = 'purchase'",
            [s.orgId],
          )
        ).rows.map((r) => r.amount),
      ).toEqual([-10]);
      expect(
        (await pool.query("select price from wardrobe_items where id = $1", [s.ids[0]])).rows[0]
          .price,
      ).toBe(20);
    } finally {
      await blocker.query("rollback").catch(() => {});
      blocker.release();
      await Promise.allSettled([pendingUnlock, pendingEdit]);
    }
  });

  it("new requestId for an owned item -> 409 already_unlocked, nothing written", async () => {
    const s = await setup();
    const m = await s.member();
    await unlock(s, m, s.ids[0]);
    expect(await unlock(s, m, s.ids[0])).toEqual({
      ok: false,
      status: 409,
      code: "already_unlocked",
    });
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(1);
  });

  it("requestId reused for another item -> 409 not_allowed", async () => {
    const s = await setup();
    const m = await s.member();
    const rid = randomUUID();
    await unlock(s, m, s.ids[0], rid);
    expect(await unlock(s, m, s.ids[1], rid)).toEqual({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(1);
  });

  it("two parallel unlocks of two items, balance covers one -> one 201, one 422; one purchase row", async () => {
    const s = await setup({ funds: 10 });
    const m = await s.member();
    const rs = await Promise.all([unlock(s, m, s.ids[0]), unlock(s, m, s.ids[1])]);
    expect(rs.filter((r) => r.ok && r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok && r.code === "not_enough_points")).toHaveLength(1);
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
    expect((await readMemberBalance(pool, s.scope, m.id)).spend).toBe(0);
  });

  it("two parallel unlocks of the same item, different requestIds -> one 201, one 409 already_unlocked", async () => {
    const s = await setup();
    const m = await s.member();
    const rs = await Promise.all([unlock(s, m, s.ids[0]), unlock(s, m, s.ids[0])]);
    expect(rs.filter((r) => r.ok && r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok && r.code === "already_unlocked")).toHaveLength(1);
    expect(await n(s.orgId, "points_ledger", "source = 'purchase'")).toBe(1);
  });

  it("an Admin price change holding the item waits for the unlock, and the debit is the price read under the lock", async () => {
    const s = await setup();
    const m = await s.member();
    const admin = await pool.connect();
    try {
      await admin.query("begin");
      await admin.query("select id from wardrobe_items where id = $1 for update", [s.ids[0]]);
      const pending = unlock(s, m, s.ids[0]);
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await admin.query("update wardrobe_items set price = 20 where id = $1", [s.ids[0]]);
      await admin.query("commit");
      const r = await pending;
      expect(r).toMatchObject({ ok: true, status: 201, value: { unlock: { price: 20 } } });
      expect(
        (
          await pool.query(
            "select amount from points_ledger where org_id = $1 and source = 'purchase'",
            [s.orgId],
          )
        ).rows[0].amount,
      ).toBe(-20);
    } finally {
      admin.release();
    }
  });

  it("points off -> 409 points_off; hidden or free item -> 422 not_allowed; nothing written", async () => {
    const off = await setup({ enabled: false });
    const mo = await off.member();
    expect(await unlock(off, mo, off.ids[0])).toEqual({
      ok: false,
      status: 409,
      code: "points_off",
    });
    const s = await setup();
    const m = await s.member();
    await pool.query("update wardrobe_items set hidden = true where id = $1", [s.ids[0]]);
    await pool.query("update wardrobe_items set price = null where id = $1", [s.ids[1]]);
    expect(await unlock(s, m, s.ids[0])).toEqual({ ok: false, status: 422, code: "not_allowed" });
    expect(await unlock(s, m, s.ids[1])).toEqual({ ok: false, status: 422, code: "not_allowed" });
    for (const o of [off, s]) {
      expect(await n(o.orgId, "points_ledger", "source = 'purchase'")).toBe(0);
      expect(await n(o.orgId, "wardrobe_unlocks")).toBe(0);
    }
  });

  it("super-admin ctx -> 422 no_linked_member; removal requested -> 422 member_not_assignable", async () => {
    const s = await setup();
    const m = await s.member();
    expect(
      await unlockItem(pool, s.scope, { sub: m.sub, access: "super_admin" }, s.ids[0], {
        requestId: randomUUID(),
        expectedPrice: null,
      }),
    ).toEqual({ ok: false, status: 422, code: "no_linked_member" });
    expect(await unlock(s, { id: m.id, sub: randomUUID() }, s.ids[0])).toEqual({
      ok: false,
      status: 422,
      code: "no_linked_member",
    });
    await pool.query("update members set removal_requested_at = now() where id = $1", [m.id]);
    expect(await unlock(s, m, s.ids[0])).toEqual({
      ok: false,
      status: 422,
      code: "member_not_assignable",
    });
    expect(await n(s.orgId, "wardrobe_unlocks")).toBe(0);
  });

  it("another org's item id -> 404 not_found, nothing written in either org", async () => {
    const a = await setup();
    const b = await setup();
    const m = await a.member();
    expect(await unlock(a, m, b.ids[0])).toEqual({ ok: false, status: 404, code: "not_found" });
    for (const o of [a, b]) {
      expect(await n(o.orgId, "points_ledger", "source = 'purchase'")).toBe(0);
      expect(await n(o.orgId, "wardrobe_unlocks")).toBe(0);
    }
  });

  it("a purchase row cannot be reversed", async () => {
    const s = await setup();
    const m = await s.member();
    await unlock(s, m, s.ids[0]);
    const row = (
      await pool.query("select id from points_ledger where org_id = $1 and source = 'purchase'", [
        s.orgId,
      ])
    ).rows[0];
    expect(
      await reversePoints(
        pool,
        s.scope,
        { sub: "admin" },
        { ledgerId: row.id, reason: "x", requestId: randomUUID() },
      ),
    ).toEqual({ ok: false, status: 422, code: "not_reversible" });
  });
});

describe("listOwnUnlockedItemIds (db)", () => {
  it("keeps an item after hide, reprice and price clear; never another member's or org's; [] without a member row", async () => {
    const s = await setup({ funds: 100 });
    const m = await s.member();
    const other = await s.member();
    await unlock(s, m, s.ids[0]);
    await unlock(s, m, s.ids[1]);
    await unlock(s, other, s.ids[2]);
    await pool.query("update wardrobe_items set hidden = true where id = $1", [s.ids[0]]);
    await pool.query("update wardrobe_items set price = 99 where id = $1", [s.ids[1]]);
    await pool.query("update wardrobe_items set price = null where id = $1", [s.ids[1]]);
    expect(await listOwnUnlockedItemIds(pool, s.scope, ctxOf(m))).toEqual({
      itemIds: [s.ids[0], s.ids[1]],
    });
    const foreign = await setup();
    expect(await listOwnUnlockedItemIds(pool, foreign.scope, ctxOf(m))).toEqual({ itemIds: [] });
    expect(
      await listOwnUnlockedItemIds(pool, s.scope, { sub: randomUUID(), access: "member" }),
    ).toEqual({ itemIds: [] });
    expect(
      await listOwnUnlockedItemIds(pool, s.scope, { sub: m.sub, access: "super_admin" }),
    ).toEqual({ itemIds: [] });
  });
});
