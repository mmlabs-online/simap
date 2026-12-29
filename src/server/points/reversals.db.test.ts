import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { grantPoints } from "./grants";
import { reversePoints } from "./reversals";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const setup = async () => {
  const { orgId, scope } = newOrg();
  await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  const memberId = await addMember(pool, orgId);
  const admin = randomUUID();
  const grant = async (amount = 20) => {
    const r = await grantPoints(
      pool,
      scope,
      { sub: admin, tier: "admin" },
      {
        memberId,
        amount,
        reason: "ok",
        requestId: randomUUID(),
      },
    );
    if (!r.ok) throw new Error("grant failed");
    return r.entry.id;
  };
  const reverse = (ledgerId: string, requestId: string = randomUUID(), sub: string = admin) =>
    reversePoints(pool, scope, { sub }, { ledgerId, reason: "Mistake", requestId });
  const count = async (table: string, where = "true") =>
    (
      await pool.query(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [
        orgId,
      ])
    ).rows[0].n;
  return { orgId, scope, memberId, admin, grant, reverse, count };
};

describe("reversePoints (db)", () => {
  it("reverses a +20 grant: -20, reverses = id, same earn month; one audit row, one notification; a spent grant leaves the spend balance below zero", async () => {
    const s = await setup();
    const id = await s.grant(20);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, -15, 'purchase', 'p1', 'system', '2000-01-01')`,
      [s.orgId, s.memberId],
    );
    const r = await s.reverse(id);
    expect(r).toMatchObject({
      ok: true,
      status: 201,
      entry: { amount: -20, source: "reversal", reverses: id },
    });
    const rows = (
      await pool.query(
        "select r.earn_month = o.earn_month as same, r.member_id, r.actor from points_ledger r join points_ledger o on o.id = r.reverses where r.org_id = $1",
        [s.orgId],
      )
    ).rows;
    expect(rows[0]).toMatchObject({ same: true, member_id: s.memberId, actor: s.admin });
    const a = (
      await pool.query("select * from audit_log where org_id = $1 and action = 'points.reverse'", [
        s.orgId,
      ])
    ).rows;
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({ memberId: s.memberId, amount: -20, reversesId: id });
    const n = (
      await pool.query(
        "select * from notifications where org_id = $1 and kind = 'points_reversed'",
        [s.orgId],
      )
    ).rows;
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({
      member_id: s.memberId,
      entity_type: "points",
      payload: { amount: 20 },
    });
    expect((await readMemberBalance(pool, s.scope, s.memberId)).spend).toBe(-15);
  });

  it("purchase and reversal rows -> 422 not_reversible; second reversal -> 409 already_reversed; replay -> 200 first entry; nothing written on refusals", async () => {
    const s = await setup();
    const id = await s.grant(20);
    const p = await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, -5, 'purchase', 'p1', 'system', '2000-01-01') returning id`,
      [s.orgId, s.memberId],
    );
    const req = randomUUID();
    const first = await s.reverse(id, req);
    const rows = await s.count("points_ledger");
    const refusal = { ok: false, status: 422, code: "not_reversible" };
    expect(await s.reverse(p.rows[0].id)).toEqual(refusal);
    expect(first.ok && (await s.reverse(first.entry.id))).toEqual(refusal);
    expect(await s.reverse(id)).toEqual({ ok: false, status: 409, code: "already_reversed" });
    const replay = await s.reverse(id, req);
    expect(replay).toMatchObject({ ok: true, status: 200 });
    expect(replay.ok && first.ok && replay.entry).toEqual(first.ok && first.entry);
    expect(await s.count("points_ledger")).toBe(rows);
    expect(await s.count("audit_log", "action = 'points.reverse'")).toBe(1);
    expect(await s.count("notifications", "kind = 'points_reversed'")).toBe(1);
  });

  it("two parallel reversals of one row with different request ids -> one 201, one already_reversed", async () => {
    const s = await setup();
    const id = await s.grant(20);
    const rs = await Promise.all([s.reverse(id), s.reverse(id)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, status: 409, code: "already_reversed" });
  });

  it("ledger id of another org -> 404; a deactivated member's row is reversible; an Admin reversing their own row writes an audit row but no notification", async () => {
    const s = await setup();
    const o = await setup();
    const foreign = await o.grant();
    expect(await s.reverse(foreign)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await o.count("points_ledger")).toBe(1);
    const id = await s.grant();
    await pool.query("update members set status = 'deactivated' where id = $1", [s.memberId]);
    expect(await s.reverse(id)).toMatchObject({ ok: true, status: 201 });
    // own row: the admin's sub is the member's sub
    const own = await setup();
    const sub: string = (await pool.query("select sub from members where id = $1", [own.memberId]))
      .rows[0].sub;
    const g = await own.grant();
    const before = await own.count("notifications");
    expect(await own.reverse(g, randomUUID(), sub)).toMatchObject({ ok: true });
    expect(await own.count("notifications")).toBe(before);
    expect(await own.count("audit_log", "action = 'points.reverse'")).toBe(1);
  });
});

describe("reversePoints music rows (db)", () => {
  it("music rows -> 422 not_reversible, nothing written", async () => {
    const s = await setup();
    const rows: [string, number][] = [
      ["music_upload", -1],
      ["music_queue", -1],
      ["music_skip", -2],
      ["music_refund", 1],
    ];
    const ids: string[] = [];
    for (const [source, amount] of rows) {
      const r = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, $3, $4, $5, 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId, amount, source, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const before = [
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ];
    for (const id of ids) {
      expect(await s.reverse(id)).toEqual({ ok: false, status: 422, code: "not_reversible" });
    }
    expect([
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ]).toEqual(before);
  });
});

describe("reversePoints lottery rows (db)", () => {
  it("lottery rows -> 422 not_reversible, nothing written", async () => {
    const s = await setup();
    const rows: [string, number][] = [
      ["lottery_ticket", -10],
      ["lottery_prize", 25],
    ];
    const ids: string[] = [];
    for (const [source, amount] of rows) {
      const r = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, $3, $4, $5, 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId, amount, source, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const before = [
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ];
    for (const id of ids) {
      expect(await s.reverse(id)).toEqual({ ok: false, status: 422, code: "not_reversible" });
    }
    expect([
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ]).toEqual(before);
  });
});

describe("reversePoints battle rows (db)", () => {
  it("battle rows -> 422 not_reversible, nothing written", async () => {
    const s = await setup();
    const rows: [string, number][] = [
      ["battle_stake", -10],
      ["battle_payout", 20],
      ["battle_refund", 10],
    ];
    const ids: string[] = [];
    for (const [source, amount] of rows) {
      const r = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, $3, $4, $5, 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId, amount, source, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const before = [
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ];
    for (const id of ids) {
      expect(await s.reverse(id)).toEqual({ ok: false, status: 422, code: "not_reversible" });
    }
    expect([
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ]).toEqual(before);
  });
});

describe("reversePoints xidach rows (db)", () => {
  it("xidach rows -> 422 not_reversible, nothing written", async () => {
    const s = await setup();
    const rows: [string, number][] = [
      ["xidach_hold", -10],
      ["xidach_return", 20],
    ];
    const ids: string[] = [];
    for (const [source, amount] of rows) {
      const r = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, $3, $4, $5, 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId, amount, source, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const before = [
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ];
    for (const id of ids) {
      expect(await s.reverse(id)).toEqual({ ok: false, status: 422, code: "not_reversible" });
    }
    expect([
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ]).toEqual(before);
  });
});

describe("reversePoints tug rows (db)", () => {
  it("tug rows -> 422 not_reversible, nothing written", async () => {
    const s = await setup();
    const rows: [string, number][] = [
      ["tug_play", -50],
      ["tug_reward", 100],
    ];
    const ids: string[] = [];
    for (const [source, amount] of rows) {
      const r = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, $3, $4, $5, 'system', '2000-01-01') returning id`,
        [s.orgId, s.memberId, amount, source, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const before = [
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ];
    for (const id of ids) {
      expect(await s.reverse(id)).toEqual({ ok: false, status: 422, code: "not_reversible" });
    }
    expect([
      await s.count("points_ledger"),
      await s.count("audit_log"),
      await s.count("notifications"),
    ]).toEqual(before);
  });
});
