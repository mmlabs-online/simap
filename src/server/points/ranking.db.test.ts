import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { RANKING_SQL, readRanking } from "./ranking";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const NOW = new Date("2026-12-15T05:00:00Z");

const setup = async (enabled = true) => {
  const { orgId, scope } = newOrg();
  await pool.query("insert into points_settings (org_id, enabled) values ($1, $2)", [
    orgId,
    enabled,
  ]);
  return { orgId, scope };
};

async function member(orgId: string, name: string): Promise<{ id: string; sub: string }> {
  const id = await addMember(pool, orgId);
  await pool.query("update members set display_name = $2 where id = $1", [id, name]);
  const sub: string = (await pool.query("select sub from members where id = $1", [id])).rows[0].sub;
  return { id, sub };
}

async function earn(
  orgId: string,
  memberId: string,
  amount: number,
  o: { source?: string; at?: string; reverses?: string } = {},
): Promise<string> {
  const source = o.source ?? "grant";
  const r = await pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, created_at, earn_month)
     values ($1, $2, $3, $4, $5, $6, 'system', $7, $8::timestamptz, '2000-01-01') returning id`,
    [
      orgId,
      memberId,
      amount,
      source,
      randomUUID(),
      source === "grant" || source === "reversal" ? "why" : null,
      o.reverses ?? null,
      o.at ?? "2026-12-05T03:00:00Z",
    ],
  );
  return r.rows[0].id;
}

const names = (v: { items: { displayName: string }[] }) => v.items.map((i) => i.displayName);

describe("readRanking (db)", () => {
  it("points off: 409 points_off before any read", async () => {
    const s = await setup(false);
    const m = await member(s.orgId, "A");
    await earn(s.orgId, m.id, 5);
    const r = await readRanking(pool, s.scope, m.sub, "member", "current", NOW);
    expect(r).toEqual({ ok: false, status: 409, code: "points_off" });
  });

  it("a 2147483647 grant plus another earned row: balance and ranking reads still succeed (clamped)", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 2147483647);
    await earn(s.orgId, a.id, 5);
    await earn(s.orgId, b.id, 7);
    const bal = await readMemberBalance(pool, s.scope, a.id, NOW);
    expect(bal).toMatchObject({ spend: 2147483647, earnedAllTime: 2147483647 });
    const r = await readRanking(pool, s.scope, b.sub, "member", "current", NOW);
    if (!r.ok) throw new Error("ranking off");
    expect(names(r.value)).toEqual(["A", "B"]);
    expect(r.value.items[0].points).toBe(2147483647);
  });

  it("purchases never lower the rank", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 50);
    await earn(s.orgId, a.id, -40, { source: "purchase" });
    const r = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(r.ok && r.value.items[0]).toMatchObject({ points: 50, rank: 1, isMe: true });
  });

  it("same-month reversal lowers earned", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 30);
    const g = await earn(s.orgId, a.id, 20);
    await earn(s.orgId, a.id, -20, { source: "reversal", reverses: g });
    const r = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(r.ok && r.value.items[0].points).toBe(30);
  });

  it("later reversal nets into the original month; net 0 is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const g = await earn(s.orgId, a.id, 20, { at: "2026-11-10T03:00:00Z" });
    await earn(s.orgId, a.id, -20, { source: "reversal", reverses: g, at: "2026-12-02T03:00:00Z" });
    await earn(s.orgId, a.id, 7, { at: "2026-12-03T03:00:00Z" });
    const prev = await readRanking(pool, s.scope, a.sub, "member", "previous", NOW);
    expect(prev.ok && prev.value.items).toEqual([]);
    expect(prev.ok && prev.value.own).toEqual({ rank: null, points: 0 });
    expect(prev.ok && prev.value.month).toBe("2026-11");
    const cur = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(cur.ok && cur.value.items[0].points).toBe(7);
  });

  it("UTC+7 boundary: 17:30Z on the 30th is December, 16:59Z is November", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 5, { at: "2026-11-30T17:30:00Z" });
    await earn(s.orgId, b.id, 6, { at: "2026-11-30T16:59:00Z" });
    const cur = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    const prev = await readRanking(pool, s.scope, a.sub, "member", "previous", NOW);
    expect(cur.ok && names(cur.value)).toEqual(["A"]);
    expect(prev.ok && names(prev.value)).toEqual(["B"]);
  });

  it("every positive source counts", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const sources = [
      "checkin_early",
      "device_return_on_time",
      "profile_complete",
      "mission",
      "grant",
    ];
    for (const source of sources) await earn(s.orgId, a.id, 1, { source });
    const r = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(r.ok && r.value.items[0].points).toBe(5);
  });

  it("ties share a rank and order by display name", async () => {
    const s = await setup();
    const hs = await member(s.orgId, "Hà");
    const an = await member(s.orgId, "Ánh");
    const top = await member(s.orgId, "Zed");
    const low = await member(s.orgId, "Low");
    await earn(s.orgId, top.id, 20);
    await earn(s.orgId, hs.id, 10);
    await earn(s.orgId, an.id, 10);
    await earn(s.orgId, low.id, 4);
    const r = await readRanking(pool, s.scope, low.sub, "member", "current", NOW);
    expect(r.ok && names(r.value)).toEqual(["Zed", "Ánh", "Hà", "Low"]);
    expect(r.ok && r.value.items.map((i) => i.rank)).toEqual([1, 2, 2, 4]);
  });

  it("own rank outside the top 10", async () => {
    const s = await setup();
    let me: { id: string; sub: string } | null = null;
    for (let i = 0; i < 12; i++) {
      const m = await member(s.orgId, `M${String(i).padStart(2, "0")}`);
      await earn(s.orgId, m.id, 100 - i);
      if (i === 11) me = m;
    }
    const r = await readRanking(pool, s.scope, me!.sub, "member", "current", NOW);
    expect(r.ok && r.value.items).toHaveLength(10);
    expect(r.ok && r.value.items.some((i) => i.isMe)).toBe(false);
    expect(r.ok && r.value.own).toEqual({ rank: 12, points: 89 });
  });

  it("deactivated, left and removal-pending members are excluded and do not shift ranks", async () => {
    const s = await setup();
    const dead = await member(s.orgId, "Dead");
    const left = await member(s.orgId, "Left");
    const pend = await member(s.orgId, "Pending");
    const ok = await member(s.orgId, "Ok");
    for (const m of [dead, left, pend]) await earn(s.orgId, m.id, 500);
    await earn(s.orgId, ok.id, 5);
    await pool.query("update members set status = 'deactivated' where id = $1", [dead.id]);
    await pool.query("update members set left_org_at = now() where id = $1", [left.id]);
    await pool.query("update members set removal_requested_at = now() where id = $1", [pend.id]);
    const r = await readRanking(pool, s.scope, ok.sub, "member", "current", NOW);
    expect(r.ok && names(r.value)).toEqual(["Ok"]);
    expect(r.ok && r.value.own).toEqual({ rank: 1, points: 5 });
  });

  it("super-admin viewer: list returned, own null", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 5);
    const r = await readRanking(pool, s.scope, randomUUID(), "super_admin", "current", NOW);
    expect(r.ok && names(r.value)).toEqual(["A"]);
    expect(r.ok && r.value.own).toBeNull();
  });

  it("Admins (members.tier) are not listed; an Admin viewer gets no own row (D187)", async () => {
    const s = await setup();
    const boss = await member(s.orgId, "Boss");
    const mgr = await member(s.orgId, "Mgr");
    const usr = await member(s.orgId, "Usr");
    await earn(s.orgId, boss.id, 90);
    await earn(s.orgId, mgr.id, 20);
    await earn(s.orgId, usr.id, 10);
    await pool.query("update members set tier = 'admin' where id = $1", [boss.id]);
    await pool.query("update members set tier = 'manager' where id = $1", [mgr.id]);
    const r = await readRanking(pool, s.scope, usr.sub, "member", "current", NOW);
    expect(r.ok && names(r.value)).toEqual(["Mgr", "Usr"]);
    expect(r.ok && r.value.own).toEqual({ rank: 2, points: 10 });
    const asAdmin = await readRanking(pool, s.scope, boss.sub, "member", "current", NOW);
    expect(asAdmin.ok && names(asAdmin.value)).toEqual(["Mgr", "Usr"]);
    expect(asAdmin.ok && asAdmin.value.own).toBeNull();
  });

  it("another org's members and rows never appear", async () => {
    const a = await setup();
    const b = await setup();
    const ma = await member(a.orgId, "Alpha");
    const mb = await member(b.orgId, "Bravo");
    await earn(a.orgId, ma.id, 5);
    await earn(b.orgId, mb.id, 500);
    const r = await readRanking(pool, a.scope, ma.sub, "member", "current", NOW);
    expect(r.ok && names(r.value)).toEqual(["Alpha"]);
    expect(r.ok && r.value.items[0].rank).toBe(1);
  });

  it("an item carries only the DTO keys", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 5);
    const r = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(r.ok && Object.keys(r.value.items[0]).sort()).toEqual([
      "character",
      "displayName",
      "isMe",
      "points",
      "rank",
    ]);
  });
});

describe("lottery rows in the ranking (db)", () => {
  it("lottery rows never change the rank; a member with only a lottery_prize is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 50);
    await earn(s.orgId, a.id, -10, { source: "lottery_ticket" });
    await earn(s.orgId, a.id, 25, { source: "lottery_prize" });
    await earn(s.orgId, b.id, 100, { source: "lottery_prize" });
    const ra = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(ra.ok && ra.value.items).toHaveLength(1);
    expect(ra.ok && ra.value.items[0]).toMatchObject({ points: 50, rank: 1, isMe: true });
    const rb = await readRanking(pool, s.scope, b.sub, "member", "current", NOW);
    expect(rb.ok && rb.value.items.map((i) => i.displayName)).toEqual(["A"]);
    expect(rb.ok && rb.value.own).toEqual({ rank: null, points: 0 });
  });
});

describe("music rows in the ranking (db)", () => {
  it("music rows never change the rank; a member with only a music_refund is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 50);
    await earn(s.orgId, a.id, -1, { source: "music_queue" });
    await earn(s.orgId, a.id, -2, { source: "music_skip" });
    await earn(s.orgId, b.id, 1, { source: "music_refund" });
    const ra = await readRanking(pool, s.scope, a.sub, "member", "current", NOW);
    expect(ra.ok && ra.value.items).toHaveLength(1);
    expect(ra.ok && ra.value.items[0]).toMatchObject({ points: 50, rank: 1, isMe: true });
    const rb = await readRanking(pool, s.scope, b.sub, "member", "current", NOW);
    expect(rb.ok && rb.value.items.map((i) => i.displayName)).toEqual(["A"]);
    expect(rb.ok && rb.value.own).toEqual({ rank: null, points: 0 });
  });

  const TARGET_IDX = "points_ledger_org_month_member_idx";
  const COMPETING_IDX = [
    "points_ledger_org_member_created_idx",
    "points_ledger_org_actor_month_idx",
  ];
  // Constraint-backed indexes that also lead with org_id (dropping the constraint drops the index).
  // The cascade drops the foreign keys that depend on points_ledger_org_id_key
  // (points_ledger_reverses_fkey, wardrobe_unlocks_ledger_fkey, lottery_tickets_ledger_fkey), inside the
  // rolled-back transaction.
  const COMPETING_CONSTRAINTS = [
    "points_ledger_org_id_key",
    "points_ledger_org_member_source_ref_key",
  ];

  async function seedLedger(): Promise<string> {
    const s = await setup();
    const m = await member(s.orgId, "A");
    const sources = ["grant", "checkin", "purchase", "music_upload", "music_skip", "music_refund"];
    for (let i = 0; i < 300; i++) {
      const source = sources[i % sources.length];
      const amount =
        source === "music_refund" || source === "grant" || source === "checkin" ? 3 : -1;
      const day = String(1 + (i % 28)).padStart(2, "0");
      const month = i % 3 === 0 ? "11" : "12";
      await earn(s.orgId, m.id, amount, { source, at: `2026-${month}-${day}T03:00:00Z` });
    }
    await pool.query("analyze points_ledger");
    return s.orgId;
  }

  type PlanNode = {
    "Relation Name"?: string;
    "Index Name"?: string;
    Plans?: PlanNode[];
  };

  // Index names used anywhere under a points_ledger scan (bitmap index scans are children of it).
  function ledgerIndexNames(node: PlanNode, inLedger = false): string[] {
    const here = inLedger || node["Relation Name"] === "points_ledger";
    const own = here && node["Index Name"] ? [node["Index Name"]] : [];
    return [...own, ...(node.Plans ?? []).flatMap((c) => ledgerIndexNames(c, here))];
  }

  // Drops the competing indexes and the constraint-backed org_id indexes inside a transaction that
  // is always rolled back, so the target is the only usable access path and the plan does not
  // depend on table statistics (BUG-031).
  async function explainWithout(orgId: string, dropIndexes: string[]): Promise<string[]> {
    const c = await pool.connect();
    let broken: Error | undefined;
    try {
      await c.query("begin");
      await c.query("set local lock_timeout = '5s'");
      await c.query("set local enable_seqscan = off");
      for (const name of dropIndexes) await c.query(`drop index ${name}`);
      await c.query(
        `alter table points_ledger drop constraint ${COMPETING_CONSTRAINTS[0]} cascade, drop constraint ${COMPETING_CONSTRAINTS[1]}`,
      );
      const plan = await c.query(`explain (format json) ${RANKING_SQL}`, [orgId, "2026-12-01"]);
      return [...new Set(ledgerIndexNames(plan.rows[0]["QUERY PLAN"][0].Plan))].sort();
    } finally {
      try {
        await c.query("rollback");
      } catch (err) {
        broken = err as Error;
        throw err;
      } finally {
        c.release(broken);
      }
    }
  }

  it("EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx", async () => {
    const orgId = await seedLedger();
    expect(await explainWithout(orgId, COMPETING_IDX)).toEqual([TARGET_IDX]);
  });

  it("EXPLAIN control: with every org_id index dropped the plan uses no index", async () => {
    const orgId = await seedLedger();
    // No index path is left, so the planner falls back to a Seq Scan (no index listed).
    expect(await explainWithout(orgId, [...COMPETING_IDX, TARGET_IDX])).toEqual([]);
  });
});
