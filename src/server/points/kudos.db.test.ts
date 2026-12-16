import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { listMemberHistory, listOwnHistory } from "./history";
import { listSentKudos, readKudosBudget, sendKudos } from "./kudos";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Who = { id: string; sub: string };
const NOW = new Date("2026-12-09T10:00:00Z"); // Wednesday, UTC+7 week of Monday 2026-12-07

const setup = async (opts: { enabled?: boolean; budget?: number; pair?: number } = {}) => {
  const { orgId, scope } = newOrg();
  if (opts.enabled !== false) {
    await pool.query(
      `insert into points_settings (org_id, enabled, kudos_weekly_budget, kudos_pair_limit, kudos_points)
       values ($1, true, $2, $3, 5)`,
      [orgId, opts.budget ?? 3, opts.pair ?? 2],
    );
  }
  const member = async (name = "Test Member"): Promise<Who> => {
    const id = await addMember(pool, orgId);
    await pool.query("update members set display_name = $2 where id = $1", [id, name]);
    const sub: string = (await pool.query("select sub from members where id = $1", [id])).rows[0]
      .sub;
    return { id, sub };
  };
  return { orgId, scope, member };
};
const ctxOf = (w: Who) => ({ sub: w.sub, access: "member" as const });
const inp = (to: Who, requestId = randomUUID(), reason = "Great help") => ({
  memberId: to.id,
  reason,
  requestId,
});
const count = async (orgId: string, table: string) =>
  (await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [orgId])).rows[0]
    .n;
type S = Awaited<ReturnType<typeof setup>>;
const send = (s: S, from: Who, to: Who, now = NOW, requestId = randomUUID(), reason?: string) =>
  sendKudos(pool, s.scope, ctxOf(from), inp(to, requestId, reason), now);

describe("sendKudos (db)", () => {
  it("writes one kudos row, one kudos ledger row (ref = kudos id) and one kudos_received notification; 201", async () => {
    const s = await setup();
    const a = await s.member("Lan");
    const b = await s.member("Minh");
    const rid = randomUUID();
    const r = await send(s, a, b, NOW, rid, "Cảm ơn bạn".normalize("NFC"));
    expect(r).toMatchObject({
      ok: true,
      status: 201,
      value: {
        kudos: { id: rid, to: { id: b.id, displayName: "Minh" }, reason: "Cảm ơn bạn", points: 5 },
        budget: { weeklyBudget: 3, used: 1, remaining: 2, points: 5, weekStart: "2026-12-07" },
      },
    });
    const k = (await pool.query("select * from kudos where org_id = $1", [s.orgId])).rows;
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({
      id: rid,
      from_member_id: a.id,
      to_member_id: b.id,
      points: 5,
      reason: "Cảm ơn bạn",
    });
    expect(k[0].created_at.toISOString()).toBe(NOW.toISOString());
    const l = (await pool.query("select * from points_ledger where org_id = $1", [s.orgId])).rows;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      member_id: b.id,
      amount: 5,
      source: "kudos",
      ref: rid,
      reason: "Cảm ơn bạn",
      actor: a.sub,
    });
    const n = (await pool.query("select * from notifications where org_id = $1", [s.orgId])).rows;
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({
      member_id: b.id,
      kind: "kudos_received",
      entity_type: "points",
      entity_id: l[0].id,
      payload: { amount: 5, sender: "Lan" },
    });
  });

  it("the sender's balance is unchanged; the recipient's history and the Admin's member view show it; the sender's ledger gains nothing", async () => {
    const s = await setup();
    const a = await s.member("Lan");
    const b = await s.member("Minh");
    const before = await readMemberBalance(pool, s.scope, a.id, NOW);
    await send(s, a, b, NOW, randomUUID(), "Giúp đỡ nhiệt tình");
    expect(await readMemberBalance(pool, s.scope, a.id, NOW)).toEqual(before);
    expect(
      (
        await pool.query("select 1 from points_ledger where org_id = $1 and member_id = $2", [
          s.orgId,
          a.id,
        ])
      ).rows,
    ).toHaveLength(0);
    const q = { limit: 10, before: null };
    const own = await listOwnHistory(pool, s.scope, b.sub, "member", q);
    const admin = await listMemberHistory(pool, s.scope, b.id, q);
    for (const h of [own, admin]) {
      const items = (h as any).value.items;
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        amount: 5,
        source: "kudos",
        reason: "Giúp đỡ nhiệt tình",
        actor: { displayName: "Lan" },
      });
    }
  });

  it("rollback: a pre-existing ledger row with the same key makes send throw and leaves no kudos row and no notification", async () => {
    const s = await setup();
    const a = await s.member();
    const b = await s.member();
    const rid = randomUUID();
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, 5, 'kudos', $3, 'system', '2026-12-01')`,
      [s.orgId, b.id, rid],
    );
    await expect(send(s, a, b, NOW, rid)).rejects.toThrow();
    expect(await count(s.orgId, "kudos")).toBe(0);
    expect(await count(s.orgId, "notifications")).toBe(0);
    expect(await count(s.orgId, "points_ledger")).toBe(1);
  });

  it("writes no audit row; the notification payload has no reason text", async () => {
    const s = await setup();
    const a = await s.member("Lan");
    const b = await s.member();
    await send(s, a, b, NOW, randomUUID(), "Secret reason text");
    expect(await count(s.orgId, "audit_log")).toBe(0);
    const n = (await pool.query("select payload from notifications where org_id = $1", [s.orgId]))
      .rows[0];
    expect(JSON.stringify(n.payload)).not.toContain("Secret");
    expect(Object.keys(n.payload).sort()).toEqual(["amount", "sender"]);
  });

  it("replay: same sender and requestId -> 200, one row each, even after the budget is used up; another sender -> 409 not_allowed", async () => {
    const s = await setup({ budget: 1 });
    const a = await s.member();
    const b = await s.member();
    const c = await s.member();
    const rid = randomUUID();
    const first = await send(s, a, b, NOW, rid);
    expect(first).toMatchObject({ ok: true, status: 201 });
    const again = await send(s, a, b, NOW, rid);
    expect(again).toMatchObject({ ok: true, status: 200 });
    expect((again as any).value.kudos).toEqual((first as any).value.kudos);
    expect((again as any).value.budget.remaining).toBe(0);
    expect(await count(s.orgId, "kudos")).toBe(1);
    expect(await count(s.orgId, "points_ledger")).toBe(1);
    expect(await count(s.orgId, "notifications")).toBe(1);
    expect(await send(s, c, b, NOW, rid)).toEqual({ ok: false, status: 409, code: "not_allowed" });
    expect(await send(s, a, c, NOW)).toMatchObject({ ok: false, code: "kudos_budget" });
  });

  it("over budget -> 422 kudos_budget {cap, remaining 0}; budget 0 refuses the first send; a new UTC+7 week resets", async () => {
    const s = await setup({ budget: 2, pair: 10 });
    const a = await s.member();
    const [b, c, d] = [await s.member(), await s.member(), await s.member()];
    expect(await send(s, a, b)).toMatchObject({ ok: true });
    expect(await send(s, a, c)).toMatchObject({ ok: true });
    expect(await send(s, a, d)).toEqual({
      ok: false,
      status: 422,
      code: "kudos_budget",
      cap: 2,
      remaining: 0,
    });
    // Sunday 16:59Z is still this week; 17:00Z is Monday 00:00 UTC+7
    expect(await send(s, a, d, new Date("2026-12-13T16:59:00Z"))).toMatchObject({
      code: "kudos_budget",
    });
    expect(await send(s, a, d, new Date("2026-12-13T17:00:00Z"))).toMatchObject({ ok: true });
    const z = await setup({ budget: 0 });
    const x = await z.member();
    const y = await z.member();
    expect(await send(z, x, y)).toMatchObject({ ok: false, code: "kudos_budget", cap: 0 });
  });

  it("self -> 422 self_kudos; a direct insert with from = to -> 23514 kudos_not_self_check", async () => {
    const s = await setup();
    const a = await s.member();
    expect(await send(s, a, a)).toEqual({ ok: false, status: 422, code: "self_kudos" });
    expect(await count(s.orgId, "kudos")).toBe(0);
    await expect(
      pool.query(
        `insert into kudos (org_id, id, from_member_id, to_member_id, reason, points, week, created_at)
         values ($1, $2, $3, $3, 'x', 5, '2026-12-07', $4)`,
        [s.orgId, randomUUID(), a.id, NOW],
      ),
    ).rejects.toMatchObject({ code: "23514", constraint: "kudos_not_self_check" });
  });

  it("pair limit counts both directions per UTC+7 week; Sun 23:59 still refused, Mon 00:00 allowed; other pairs are independent", async () => {
    const s = await setup({ budget: 10, pair: 2 });
    const a = await s.member();
    const b = await s.member();
    const c = await s.member();
    expect(await send(s, a, b)).toMatchObject({ ok: true });
    expect(await send(s, b, a)).toMatchObject({ ok: true });
    expect(await send(s, a, b)).toEqual({
      ok: false,
      status: 422,
      code: "kudos_pair_limit",
      cap: 2,
    });
    expect(await send(s, b, a)).toMatchObject({ code: "kudos_pair_limit" });
    expect(await send(s, a, c)).toMatchObject({ ok: true });
    // 2026-12-13T17:00Z is Monday 2026-12-14 00:00 UTC+7
    expect(await send(s, a, b, new Date("2026-12-13T16:59:00Z"))).toMatchObject({
      code: "kudos_pair_limit",
    });
    expect(await send(s, a, b, new Date("2026-12-13T17:00:00Z"))).toMatchObject({ ok: true });
  });

  it("pair limit 50 is enforced at 50", async () => {
    const s = await setup({ budget: 100, pair: 50 });
    const a = await s.member();
    const b = await s.member();
    await pool.query(
      `insert into kudos (org_id, id, from_member_id, to_member_id, reason, points, week, created_at)
       select $1, gen_random_uuid(), $2, $3, 'x', 5, '2026-12-07', $4::timestamptz from generate_series(1, 49)`,
      [s.orgId, a.id, b.id, NOW],
    );
    expect(await send(s, b, a)).toMatchObject({ ok: true });
    expect(await send(s, a, b)).toEqual({
      ok: false,
      status: 422,
      code: "kudos_pair_limit",
      cap: 50,
    });
  });

  it("parallel: 5 sends from A to 5 recipients against budget 3 -> exactly 3 succeed", async () => {
    const s = await setup({ budget: 3, pair: 10 });
    const a = await s.member();
    const to = await Promise.all([1, 2, 3, 4, 5].map(() => s.member()));
    const rs = await Promise.all(to.map((t) => send(s, a, t)));
    expect(rs.filter((r) => r.ok)).toHaveLength(3);
    expect(rs.filter((r) => !r.ok && r.code === "kudos_budget")).toHaveLength(2);
    expect(await count(s.orgId, "kudos")).toBe(3);
    expect(await count(s.orgId, "points_ledger")).toBe(3);
  });

  it("parallel A->B x2 and B->A x2 against pair limit 2 -> exactly 2 succeed, no deadlock", async () => {
    const s = await setup({ budget: 10, pair: 2 });
    const a = await s.member();
    const b = await s.member();
    const rs = await Promise.all([send(s, a, b), send(s, b, a), send(s, a, b), send(s, b, a)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(2);
    expect(rs.filter((r) => !r.ok && r.code === "kudos_pair_limit")).toHaveLength(2);
    expect(await count(s.orgId, "kudos")).toBe(2);
  });

  it("GET budget equals send enforcement after each send; the send's budget equals the next GET", async () => {
    const s = await setup({ budget: 3, pair: 10 });
    const a = await s.member();
    for (let used = 0; used < 3; used++) {
      const g = await readKudosBudget(pool, s.scope, ctxOf(a), NOW);
      expect(g).toMatchObject({ ok: true, value: { used, remaining: 3 - used, weeklyBudget: 3 } });
      const r = await send(s, a, await s.member());
      expect(r).toMatchObject({ ok: true });
      const after = await readKudosBudget(pool, s.scope, ctxOf(a), NOW);
      expect((r as any).value.budget).toEqual((after as any).value);
    }
    const last = await readKudosBudget(pool, s.scope, ctxOf(a), NOW);
    expect(last).toMatchObject({ value: { remaining: 0, resetsAt: "2026-12-13T17:00:00.000Z" } });
    expect(await send(s, a, await s.member())).toMatchObject({ code: "kudos_budget" });
  });

  it("recipient in another org -> 404; the budget is per org", async () => {
    const s = await setup({ budget: 1 });
    const o = await setup({ budget: 1 });
    const a = await s.member();
    const foreign = await o.member();
    expect(await send(s, a, foreign)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await count(s.orgId, "kudos")).toBe(0);
    // the same sub as a member of another org spends that org's budget only
    const a2 = await o.member();
    await pool.query("update members set sub = $2 where id = $1", [a2.id, a.sub]);
    expect(await send(s, a, await s.member())).toMatchObject({ ok: true });
    expect(await send(o, { ...a2, sub: a.sub }, await o.member())).toMatchObject({ ok: true });
  });

  it("inactive recipient or sender -> 422 member_not_assignable; no row written", async () => {
    const s = await setup();
    const a = await s.member();
    const refused = { ok: false, status: 422, code: "member_not_assignable" };
    for (const sql of [
      "update members set status = 'deactivated' where id = $1",
      "update members set left_org_at = now() where id = $1",
      "update members set removal_requested_at = now() where id = $1",
    ]) {
      const b = await s.member();
      await pool.query(sql, [b.id]);
      expect(await send(s, a, b)).toEqual(refused);
      const x = await s.member();
      await pool.query(sql, [x.id]);
      expect(await send(s, x, await s.member())).toEqual(refused);
    }
    expect(await count(s.orgId, "kudos")).toBe(0);
    expect(await count(s.orgId, "points_ledger")).toBe(0);
  });

  it("points off -> 409 points_off for send, budget and sent", async () => {
    const s = await setup({ enabled: false });
    const a = await s.member();
    const b = await s.member();
    const off = { ok: false, status: 409, code: "points_off" };
    expect(await send(s, a, b)).toEqual(off);
    expect(await readKudosBudget(pool, s.scope, ctxOf(a))).toEqual(off);
    expect(await listSentKudos(pool, s.scope, ctxOf(a), { limit: 5, before: null })).toEqual(off);
    expect(await count(s.orgId, "kudos")).toBe(0);
  });

  it("super-admin access (no member row) -> 422 no_linked_member on send and budget; sent is an empty page", async () => {
    const s = await setup();
    const b = await s.member();
    const sa = { sub: randomUUID(), access: "super_admin" as const };
    const none = { ok: false, status: 422, code: "no_linked_member" };
    expect(await sendKudos(pool, s.scope, sa, inp(b), NOW)).toEqual(none);
    expect(await readKudosBudget(pool, s.scope, sa)).toEqual(none);
    expect(await listSentKudos(pool, s.scope, sa, { limit: 5, before: null })).toEqual({
      ok: true,
      value: { items: [], nextCursor: null },
    });
    const noRow = { sub: randomUUID(), access: "member" as const };
    expect(await sendKudos(pool, s.scope, noRow, inp(b), NOW)).toEqual(none);
  });

  it("sent list: newest first, keyset before, own sent kudos only, recipient name with diacritics", async () => {
    const s = await setup({ budget: 10, pair: 10 });
    const a = await s.member("Lan");
    const other = await s.member("Other");
    const to = await s.member("Nguyễn Thị Hồng");
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const rid = randomUUID();
      ids.unshift(rid);
      await send(s, a, to, new Date(NOW.getTime() + i * 1000), rid, `Reason ${i}`);
    }
    await send(s, other, to);
    const p1 = await listSentKudos(pool, s.scope, ctxOf(a), { limit: 2, before: null });
    expect(p1).toMatchObject({ ok: true });
    const v1 = (p1 as any).value;
    expect(v1.items.map((i: any) => i.id)).toEqual(ids.slice(0, 2));
    expect(v1.items[0].to).toEqual({ id: to.id, displayName: "Nguyễn Thị Hồng" });
    expect(v1.nextCursor).toBe(ids[1]);
    const p2 = await listSentKudos(pool, s.scope, ctxOf(a), { limit: 2, before: v1.nextCursor });
    expect((p2 as any).value.items.map((i: any) => i.id)).toEqual([ids[2]]);
    expect((p2 as any).value.nextCursor).toBeNull();
    const o = await listSentKudos(pool, s.scope, ctxOf(to), { limit: 5, before: null });
    expect((o as any).value.items).toEqual([]);
    const foreign = await setup();
    const f = await listSentKudos(pool, foreign.scope, ctxOf(a), { limit: 5, before: null });
    expect((f as any).value.items).toEqual([]);
  });

  it("kudos update, delete and truncate are refused (55000)", async () => {
    const s = await setup();
    const a = await s.member();
    const b = await s.member();
    await send(s, a, b);
    for (const sql of ["update kudos set reason = 'y'", "delete from kudos", "truncate kudos"]) {
      await expect(pool.query(sql)).rejects.toMatchObject({ code: "55000" });
    }
    expect(await count(s.orgId, "kudos")).toBe(1);
  });
});
