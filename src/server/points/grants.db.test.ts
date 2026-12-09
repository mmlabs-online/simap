import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { grantPoints, readGrantLimits } from "./grants";
import { listGrantedBy, listOwnHistory, readMemberPoints, readOwnBalance } from "./history";
import { reversePoints } from "./reversals";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const setup = async (enabled = true) => {
  const { orgId, scope } = newOrg();
  if (enabled)
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  const memberId = await addMember(pool, orgId);
  const grantor = randomUUID(); // a Manager sub; the grantor need not have a member row
  return { orgId, scope, memberId, grantor };
};
const mgr = (sub: string) => ({ sub, tier: "manager" as const });
const adm = (sub: string) => ({ sub, tier: "admin" as const });
const input = (memberId: string, amount = 10, requestId = randomUUID(), reason = "Great work") => ({
  memberId,
  amount,
  reason,
  requestId,
});
const count = async (orgId: string, table: string) =>
  (await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [orgId])).rows[0]
    .n;

describe("points off (db)", () => {
  it("no row and enabled=false -> 409 points_off on every path; ledger unchanged; turning on gives the same balance", async () => {
    for (const mode of ["none", "false"]) {
      const s = await setup(false);
      if (mode === "false")
        await pool.query("insert into points_settings (org_id, enabled) values ($1, false)", [
          s.orgId,
        ]);
      const sub: string = (await pool.query("select sub from members where id = $1", [s.memberId]))
        .rows[0].sub;
      const g = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
         values ($1, $2, 8, 'grant', 'seed', 'x', 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId],
      );
      const before = await readMemberBalance(pool, s.scope, s.memberId);
      const off = { ok: false, status: 409, code: "points_off" };
      const q = { limit: 5, before: null };
      const results = [
        await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId)),
        await reversePoints(pool, s.scope, adm(s.grantor), {
          ledgerId: g.rows[0].id,
          reason: "x",
          requestId: randomUUID(),
        }),
        await readGrantLimits(pool, s.scope, s.grantor, "manager"),
        await readOwnBalance(pool, s.scope, sub, "member"),
        await listOwnHistory(pool, s.scope, sub, "member", q),
        await readMemberPoints(pool, s.scope, s.memberId),
        await listGrantedBy(pool, s.scope, s.grantor, { ...q, memberId: null }),
      ];
      for (const r of results) expect(r).toEqual(off);
      expect(await count(s.orgId, "points_ledger")).toBe(1);
      expect(await readMemberBalance(pool, s.scope, s.memberId)).toEqual(before);
      await pool.query(
        "insert into points_settings (org_id, enabled) values ($1, true) on conflict (org_id) do update set enabled = true",
        [s.orgId],
      );
      expect(await readMemberBalance(pool, s.scope, s.memberId)).toEqual(before);
    }
  });
});

describe("grantPoints (db)", () => {
  it("writes one row (ref = requestId, actor = sub, reason NFC), one audit row without the reason, one notification; 201", async () => {
    const s = await setup();
    const inp = input(s.memberId, 20, randomUUID(), "Cảm ơn bạn".normalize("NFD"));
    const r = await grantPoints(pool, s.scope, mgr(s.grantor), { ...inp, reason: "Cảm ơn bạn" });
    expect(r).toMatchObject({
      ok: true,
      status: 201,
      entry: { amount: 20, source: "grant", reversed: false },
    });
    const l = (await pool.query("select * from points_ledger where org_id = $1", [s.orgId])).rows;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      source: "grant",
      ref: inp.requestId,
      actor: s.grantor,
      reason: "Cảm ơn bạn",
    });
    const a = (
      await pool.query("select * from audit_log where org_id = $1 and action = 'points.grant'", [
        s.orgId,
      ])
    ).rows;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      actor_sub: s.grantor,
      entity: "points_ledger",
      entity_id: l[0].id,
      meta: { memberId: s.memberId, amount: 20 },
    });
    expect(JSON.stringify(a[0].meta)).not.toContain("Cảm");
    const n = (await pool.query("select * from notifications where org_id = $1", [s.orgId])).rows;
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({
      member_id: s.memberId,
      kind: "points_granted",
      entity_type: "points",
      entity_id: l[0].id,
      payload: { amount: 20 },
    });
  });

  it("replay: second call 200 with the same entry, one row/audit/notification; other amount and reason -> first entry; after budget used up -> 200", async () => {
    const s = await setup();
    const inp = input(s.memberId, 50);
    const first = await grantPoints(pool, s.scope, mgr(s.grantor), inp);
    const second = await grantPoints(pool, s.scope, mgr(s.grantor), inp);
    const third = await grantPoints(pool, s.scope, mgr(s.grantor), {
      ...inp,
      amount: 7,
      reason: "other",
    });
    expect(second).toMatchObject({ ok: true, status: 200 });
    expect(second.ok && first.ok && second.entry).toEqual(first.ok && first.entry);
    expect(third.ok && third.entry).toEqual(first.ok && first.entry);
    for (const t of ["points_ledger", "notifications"]) expect(await count(s.orgId, t)).toBe(1);
    expect(
      (
        await pool.query(
          "select count(*)::int as n from audit_log where org_id = $1 and action = 'points.grant'",
          [s.orgId],
        )
      ).rows[0].n,
    ).toBe(1);
    // use the rest of the budget (300 - 50), then replay
    for (let i = 0; i < 5; i++) {
      const r = await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 50));
      expect(r.ok).toBe(true);
    }
    expect(await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 1))).toMatchObject({
      code: "grant_limit",
    });
    expect(await grantPoints(pool, s.scope, mgr(s.grantor), inp)).toMatchObject({
      ok: true,
      status: 200,
    });
  });

  it("a request id reused by another actor -> 409 not_allowed", async () => {
    const s = await setup();
    const inp = input(s.memberId);
    await grantPoints(pool, s.scope, mgr(s.grantor), inp);
    expect(await grantPoints(pool, s.scope, mgr(randomUUID()), inp)).toEqual({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
  });
});

describe("grant limits (db)", () => {
  it("Manager cap 50 -> 51 per_grant; 250 then 60 -> monthly remaining 50; last month and other actors not counted; mission counts; reversed grant still counts; Admin 500 ok / 501 per_grant", async () => {
    const s = await setup();
    const other = await setup();
    const g51 = await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 51));
    expect(g51).toEqual({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 50,
      remaining: 300,
    });
    // last month's grant (a UTC+7 month before this one) and another org's rows are not counted
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, created_at, earn_month)
       values ($1, $2, 200, 'grant', 'old', 'x', $3, now() - interval '40 days', '2000-01-01')`,
      [s.orgId, s.memberId, s.grantor],
    );
    const otherMgr = randomUUID();
    await grantPoints(pool, s.scope, mgr(otherMgr), input(s.memberId, 50));
    await pool.query("update points_settings set manager_grant_cap = 50 where org_id = $1", [
      other.orgId,
    ]);
    await grantPoints(pool, other.scope, mgr(s.grantor), input(other.memberId, 50));
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, 50, 'mission', 'm1', $3, date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date)`,
      [s.orgId, s.memberId, s.grantor],
    );
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 50));
      expect(r.ok).toBe(true);
      if (r.ok) ids.push(r.entry.id);
    }
    const lim = await readGrantLimits(pool, s.scope, s.grantor, "manager");
    expect(lim).toEqual({
      ok: true,
      value: { perGrantCap: 50, monthlyBudget: 300, used: 250, remaining: 50 },
    });
    const over = await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 50 + 10));
    expect(over).toMatchObject({ code: "grant_limit", limit: "per_grant" });
    await pool.query("update points_settings set manager_grant_cap = 100 where org_id = $1", [
      s.orgId,
    ]);
    expect(await grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 60))).toEqual({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "monthly",
      cap: 300,
      remaining: 50,
    });
    // a reversed grant still counts (no refund)
    const rv = await reversePoints(pool, s.scope, adm(randomUUID()), {
      ledgerId: ids[0],
      reason: "undo",
      requestId: randomUUID(),
    });
    expect(rv.ok).toBe(true);
    expect(await readGrantLimits(pool, s.scope, s.grantor, "manager")).toMatchObject({
      value: { used: 250 },
    });
    // Admin
    expect(
      await grantPoints(pool, s.scope, adm(randomUUID()), input(s.memberId, 500)),
    ).toMatchObject({ ok: true });
    expect(await grantPoints(pool, s.scope, adm(randomUUID()), input(s.memberId, 501))).toEqual({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 500,
      remaining: null,
    });
  });

  it("two parallel Manager grants of 200 with budget 300 and cap 200 -> one 201, one grant_limit remaining 100", async () => {
    const s = await setup();
    await pool.query("update points_settings set manager_grant_cap = 200 where org_id = $1", [
      s.orgId,
    ]);
    const rs = await Promise.all([
      grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 200)),
      grantPoints(pool, s.scope, mgr(s.grantor), input(s.memberId, 200)),
    ]);
    const ok = rs.filter((r) => r.ok);
    const bad = rs.filter((r) => !r.ok);
    expect(ok).toHaveLength(1);
    expect(bad[0]).toMatchObject({ code: "grant_limit", limit: "monthly", remaining: 100 });
  });

  it("readGrantLimits: Admin nulls", async () => {
    const s = await setup();
    expect(await readGrantLimits(pool, s.scope, s.grantor, "admin")).toEqual({
      ok: true,
      value: { perGrantCap: 500, monthlyBudget: null, used: null, remaining: null },
    });
  });
});

describe("grant eligibility and scoping (db)", () => {
  it("self grant -> 422 self_grant, nothing written", async () => {
    const s = await setup();
    const sub: string = (await pool.query("select sub from members where id = $1", [s.memberId]))
      .rows[0].sub;
    expect(await grantPoints(pool, s.scope, mgr(sub), input(s.memberId))).toEqual({
      ok: false,
      status: 422,
      code: "self_grant",
    });
    expect(await count(s.orgId, "points_ledger")).toBe(0);
  });

  it("deactivated, left-org and removal-pending grantee -> 422 member_not_assignable, nothing written", async () => {
    const s = await setup();
    for (const set of [
      "status = 'deactivated'",
      "left_org_at = now()",
      "removal_requested_at = now()",
    ]) {
      const m = await addMember(pool, s.orgId);
      await pool.query(`update members set ${set} where id = $1`, [m]);
      expect(await grantPoints(pool, s.scope, mgr(s.grantor), input(m))).toEqual({
        ok: false,
        status: 422,
        code: "member_not_assignable",
      });
    }
    expect(await count(s.orgId, "points_ledger")).toBe(0);
    expect(await count(s.orgId, "notifications")).toBe(0);
  });

  it("member of another org -> 404; a super-admin actor with no member row grants with the admin cap and the member is notified", async () => {
    const s = await setup();
    const o = await setup();
    expect(await grantPoints(pool, s.scope, mgr(s.grantor), input(o.memberId))).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    const r = await grantPoints(pool, s.scope, adm(randomUUID()), input(s.memberId, 400));
    expect(r).toMatchObject({ ok: true, status: 201, entry: { actor: { displayName: null } } });
    expect(await count(s.orgId, "notifications")).toBe(1);
    expect(await count(o.orgId, "points_ledger")).toBe(0);
  });
});
