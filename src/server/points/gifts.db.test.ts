import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { sendGift } from "./gifts";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Who = { id: string; sub: string };

const setup = async (enabled = true) => {
  const { orgId, scope } = newOrg();
  if (enabled) {
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  }
  const member = async (name = "Test Member", balance = 0): Promise<Who> => {
    const id = await addMember(pool, orgId);
    await pool.query("update members set display_name = $2 where id = $1", [id, name]);
    const sub: string = (await pool.query("select sub from members where id = $1", [id])).rows[0]
      .sub;
    if (balance > 0) {
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
         values ($1, $2, $3, 'grant', $4, 'seed', 'system')`,
        [orgId, id, balance, randomUUID()],
      );
    }
    return { id, sub };
  };
  return { orgId, scope, member };
};
type S = Awaited<ReturnType<typeof setup>>;
const ctxOf = (w: Who) => ({ sub: w.sub, access: "member" as const });
const give = (
  s: S,
  from: Who,
  to: { id: string },
  amount: number,
  o: { requestId?: string; message?: string | null; pool?: Parameters<typeof sendGift>[0] } = {},
) =>
  sendGift(o.pool ?? pool, s.scope, ctxOf(from), {
    memberId: to.id,
    amount,
    requestId: o.requestId ?? randomUUID(),
    message: o.message ?? null,
  });
const count = async (orgId: string, table: string) =>
  (await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [orgId])).rows[0]
    .n;
const counts = async (orgId: string) => ({
  gifts: await count(orgId, "cookie_gifts"),
  ledger: await count(orgId, "points_ledger"),
  audit: await count(orgId, "audit_log"),
  notifications: await count(orgId, "notifications"),
});
const spendOf = async (s: S, w: Who) => (await readMemberBalance(pool, s.scope, w.id)).spend;

describe("sendGift (db)", () => {
  it("writes one gift, two ledger rows (ref = gift id), one points.gift audit row and one gift_received notification; 201", async () => {
    const s = await setup();
    const a = await s.member("Lan", 10);
    const b = await s.member("Minh");
    const rid = randomUUID();
    const r = await give(s, a, b, 4, { requestId: rid, message: "Cảm ơn bạn" });
    expect(r).toMatchObject({
      ok: true,
      status: 201,
      value: {
        gift: { id: rid, to: { id: b.id, displayName: "Minh" }, amount: 4, message: "Cảm ơn bạn" },
        spend: 6,
      },
    });
    const gifts = (await pool.query("select * from cookie_gifts where org_id = $1", [s.orgId]))
      .rows;
    expect(gifts).toHaveLength(1);
    expect(gifts[0]).toMatchObject({
      id: rid,
      from_member_id: a.id,
      to_member_id: b.id,
      amount: 4,
      message: "Cảm ơn bạn",
    });
    const led = (
      await pool.query(
        "select member_id, amount, source, ref, reason, actor from points_ledger where org_id = $1 and source like 'gift_%' order by amount",
        [s.orgId],
      )
    ).rows;
    expect(led).toEqual([
      {
        member_id: a.id,
        amount: -4,
        source: "gift_sent",
        ref: rid,
        reason: "Cảm ơn bạn",
        actor: a.sub,
      },
      {
        member_id: b.id,
        amount: 4,
        source: "gift_received",
        ref: rid,
        reason: "Cảm ơn bạn",
        actor: a.sub,
      },
    ]);
    const audit = (await pool.query("select * from audit_log where org_id = $1", [s.orgId])).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "points.gift",
      entity: "cookie_gifts",
      entity_id: rid,
      meta: { toMemberId: b.id, amount: 4 },
    });
    expect(JSON.stringify(audit[0].meta)).not.toContain("Cảm");
    const ntf = (await pool.query("select * from notifications where org_id = $1", [s.orgId])).rows;
    expect(ntf).toHaveLength(1);
    expect(ntf[0]).toMatchObject({ member_id: b.id, kind: "gift_received", entity_type: "points" });
    expect(ntf[0].payload).toEqual({ amount: 4, sender: "Lan", excerpt: "Cảm ơn bạn" });
    expect(await spendOf(s, a)).toBe(6);
    expect(await spendOf(s, b)).toBe(4);
  });

  it("without a message: message null, both ledger reasons null, no excerpt", async () => {
    const s = await setup();
    const a = await s.member("Lan", 10);
    const b = await s.member("Minh");
    const r = await give(s, a, b, 1);
    expect(r).toMatchObject({ ok: true, value: { gift: { message: null } } });
    const led = await pool.query(
      "select reason from points_ledger where org_id = $1 and source like 'gift_%'",
      [s.orgId],
    );
    expect(led.rows).toEqual([{ reason: null }, { reason: null }]);
    const ntf = await pool.query("select payload from notifications where org_id = $1", [s.orgId]);
    expect(ntf.rows[0].payload).toEqual({ amount: 1, sender: "Lan" });
  });

  it("a failure after the gift insert rolls back every row", async () => {
    const s = await setup();
    const a = await s.member("Lan", 10);
    const b = await s.member("Minh");
    const before = await counts(s.orgId);
    const failing = {
      connect: async () => {
        const c = await pool.connect();
        const query = c.query.bind(c) as (t: string, v?: unknown[]) => Promise<{ rows: any[] }>;
        return {
          query: (t: string, v?: unknown[]) =>
            t.includes("insert into notifications")
              ? Promise.reject(new Error("forced"))
              : query(t, v),
          release: () => c.release(),
        };
      },
    };
    await expect(give(s, a, b, 3, { pool: failing })).rejects.toThrow("forced");
    expect(await counts(s.orgId)).toEqual(before);
  });

  it("points off: 409, nothing written", async () => {
    const s = await setup(false);
    const a = await s.member("A", 10);
    const b = await s.member("B");
    expect(await give(s, a, b, 1)).toEqual({ ok: false, status: 409, code: "points_off" });
    expect((await counts(s.orgId)).gifts).toBe(0);
  });

  it("super-admin (no member row): 422 no_linked_member", async () => {
    const s = await setup();
    const b = await s.member("B");
    const r = await sendGift(
      pool,
      s.scope,
      { sub: randomUUID(), access: "super_admin" },
      { memberId: b.id, amount: 1, requestId: randomUUID(), message: null },
    );
    expect(r).toEqual({ ok: false, status: 422, code: "no_linked_member" });
  });

  it("sender with removal pending or left: 422 member_not_assignable", async () => {
    const s = await setup();
    const b = await s.member("B");
    for (const col of ["removal_requested_at", "left_org_at"]) {
      const a = await s.member("A", 10);
      await pool.query(`update members set ${col} = now() where id = $1`, [a.id]);
      expect(await give(s, a, b, 1)).toEqual({
        ok: false,
        status: 422,
        code: "member_not_assignable",
      });
    }
    expect((await counts(s.orgId)).gifts).toBe(0);
  });

  it("self: 422 self_gift; recipient unknown, deactivated, left, removal pending, an invitation id or another org's member: 422 not_found; each writes nothing", async () => {
    const s = await setup();
    const a = await s.member("A", 100);
    const before = await counts(s.orgId);
    expect(await give(s, a, a, 1)).toEqual({ ok: false, status: 422, code: "self_gift" });

    const bad: { id: string }[] = [{ id: randomUUID() }];
    const dead = await s.member("Dead");
    await pool.query("update members set status = 'deactivated' where id = $1", [dead.id]);
    const left = await s.member("Left");
    await pool.query("update members set left_org_at = now() where id = $1", [left.id]);
    const pend = await s.member("Pend");
    await pool.query("update members set removal_requested_at = now() where id = $1", [pend.id]);
    bad.push(dead, left, pend);
    const other = await setup();
    bad.push(await other.member("Other org"));
    const inv = await pool.query("select id from invitations where org_id = $1 limit 1", [s.orgId]);
    if (inv.rows[0]) bad.push({ id: inv.rows[0].id });
    for (const to of bad) {
      expect(await give(s, a, to, 1)).toEqual({ ok: false, status: 422, code: "not_found" });
    }
    expect(await counts(s.orgId)).toEqual(before);
    expect(await counts(other.orgId)).toMatchObject({ gifts: 0 });
  });

  it("amount = balance is accepted (balance 0); balance + 1 is 422 not_enough_points; a negative balance refuses", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B");
    expect(await give(s, a, b, 11)).toEqual({ ok: false, status: 422, code: "not_enough_points" });
    expect(await give(s, a, b, 10)).toMatchObject({ ok: true, status: 201, value: { spend: 0 } });
    expect(await give(s, a, b, 1)).toEqual({ ok: false, status: 422, code: "not_enough_points" });
    const c = await s.member("C", 5);
    const grant = (
      await pool.query("select id from points_ledger where org_id = $1 and member_id = $2", [
        s.orgId,
        c.id,
      ])
    ).rows[0].id;
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses)
       values ($1, $2, -5, 'reversal', $3, 'why', 'system', $4), ($1, $2, -2, 'purchase', $5, null, 'system', null)`,
      [s.orgId, c.id, randomUUID(), grant, randomUUID()],
    );
    expect(await spendOf(s, c)).toBe(-2);
    expect(await give(s, c, b, 1)).toEqual({ ok: false, status: 422, code: "not_enough_points" });
  });

  it("replay by the same sender: 200, same gift, no new rows, even after the balance is spent and the recipient left", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B");
    const rid = randomUUID();
    const first = await give(s, a, b, 10, { requestId: rid, message: "hi" });
    await pool.query("update members set left_org_at = now() where id = $1", [b.id]);
    const before = await counts(s.orgId);
    const again = await give(s, a, b, 10, { requestId: rid, message: "hi" });
    expect(again).toMatchObject({ ok: true, status: 200, value: { spend: 0 } });
    if (!first.ok || !again.ok) throw new Error("expected ok");
    expect(again.value.gift).toEqual(first.value.gift);
    expect(await counts(s.orgId)).toEqual(before);
  });

  it("replay of another sender's id: 409 not_allowed, nothing written", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B", 10);
    const c = await s.member("C");
    const rid = randomUUID();
    await give(s, a, c, 2, { requestId: rid });
    const before = await counts(s.orgId);
    expect(await give(s, b, c, 2, { requestId: rid })).toEqual({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
    expect(await counts(s.orgId)).toEqual(before);
  });

  it("two parallel gifts of 7 from a balance of 10: one 201, one 422 not_enough_points; balance 3", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B");
    const c = await s.member("C");
    const rs = await Promise.all([give(s, a, b, 7), give(s, a, c, 7)]);
    expect(rs.filter((r) => r.ok && r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok && r.code === "not_enough_points")).toHaveLength(1);
    expect(await spendOf(s, a)).toBe(3);
  });

  it("A->B and B->A in parallel both commit (no deadlock)", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B", 10);
    const rs = await Promise.all([give(s, a, b, 3), give(s, b, a, 4)]);
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await spendOf(s, a)).toBe(11);
    expect(await spendOf(s, b)).toBe(9);
  });

  it("earned: the recipient's earned figures rise by N; the sender's earned is unchanged", async () => {
    const s = await setup();
    const a = await s.member("A", 10);
    const b = await s.member("B");
    const before = await readMemberBalance(pool, s.scope, a.id);
    await give(s, a, b, 6);
    const sender = await readMemberBalance(pool, s.scope, a.id);
    const recipient = await readMemberBalance(pool, s.scope, b.id);
    expect(sender.earnedAllTime).toBe(before.earnedAllTime);
    expect(sender.earnedThisMonth).toBe(before.earnedThisMonth);
    expect(recipient).toMatchObject({ earnedAllTime: 6, earnedThisMonth: 6, spend: 6 });
  });
});
