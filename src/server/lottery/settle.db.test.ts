import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { verifyDraw } from "@/lib/lottery/commit";
import { canonicalDigits, canonicalNumber } from "@/lib/lottery/match";
import type { OrgScope } from "@/server/http/org-scope";
import {
  addMember,
  addRoom,
  assertTestDb,
  newOrg,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";
import {
  buyTicket,
  enablePoints,
  insertDraw,
  lotterySettings,
  placeKiosk,
} from "@/test/db/lottery";
import { lockLottery, settleDue, settleLocked, SYSTEM_ACTOR_SUB } from "./settle";

// SIM-215: settlement and opening against a real database. Test output never prints the drawn number or the salt.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const DUE = -600_000;

async function setup(o: { points?: boolean; lottery?: boolean; starting?: number } = {}) {
  const org = newOrg();
  await enablePoints(pool, org.orgId, o.points ?? true);
  await lotterySettings(pool, org.orgId, {
    enabled: o.lottery ?? true,
    startingJackpot: o.starting ?? 1000,
  });
  return org;
}
const member = (orgId: string) => addMember(pool, orgId);

type DrawRow = {
  id: string;
  draw_no: number;
  status: string;
  jackpot: number | null;
  winning_ticket_count: number | null;
  prize_per_ticket: number | null;
  remainder_out: number | null;
  settled_at: Date | null;
  carry_in: number;
  seed_added: number;
  ticket_price: number;
  opened_at: Date;
  sales_close_at: Date;
  draw_at: Date;
};
const draws = async (orgId: string) =>
  (
    await pool.query<DrawRow>(
      `select id, draw_no, status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at,
         carry_in, seed_added, ticket_price, opened_at, sales_close_at, draw_at
       from lottery_draws where org_id = $1 order by draw_no`,
      [orgId],
    )
  ).rows;
const prizes = async (orgId: string) =>
  (
    await pool.query(
      "select member_id, amount, ref, actor from points_ledger where org_id = $1 and source = 'lottery_prize'",
      [orgId],
    )
  ).rows;
const notes = async (orgId: string) =>
  (
    await pool.query(
      "select member_id, entity_type, entity_id, payload from notifications where org_id = $1 and kind = 'lottery_result'",
      [orgId],
    )
  ).rows;
const carried = async (orgId: string) =>
  (await pool.query("select carried_jackpot from lottery_settings where org_id = $1", [orgId]))
    .rows[0].carried_jackpot as number;
const counts = async (orgId: string) => {
  const q = (t: string) =>
    pool
      .query(`select count(*)::int as n from ${t} where org_id = $1`, [orgId])
      .then((r) => r.rows[0].n as number);
  return [
    await q("lottery_draws"),
    await q("points_ledger"),
    await q("notifications"),
    await q("lottery_tickets"),
  ];
};
const statuses = async (orgId: string) =>
  (
    await pool.query("select status from lottery_tickets where org_id = $1 order by number", [
      orgId,
    ])
  ).rows.map((r) => r.status as string);

describe("opening (db)", () => {
  it("points on + SiLoteri on + no draw: opens draw 1 one full interval after the rounded-up first-open moment, price copied, seed = starting, commitment verifies", async () => {
    const { orgId, scope } = await setup({ starting: 1500 });
    await lotterySettings(pool, orgId, {
      startingJackpot: 1500,
      ticketPrice: 25,
    });
    expect(await settleDue(pool, scope)).toEqual({ settling: false });
    const [d] = await draws(orgId);
    expect(d).toMatchObject({
      draw_no: 1,
      status: "open",
      ticket_price: 25,
      carry_in: 0,
      seed_added: 1500,
    });
    const now = Date.now();
    expect(d!.draw_at.getTime()).toBeGreaterThan(now + 60_000 - 2000);
    expect(d!.draw_at.getTime() % 60_000).toBe(0);
    expect(d!.draw_at.getTime()).toBeLessThanOrEqual(now + 4 * 3_600_000 + 60_000);
    expect(d!.sales_close_at.getTime()).toBe(d!.draw_at.getTime() - 60_000);
    expect(d!.opened_at.getTime()).toBeLessThanOrEqual(d!.sales_close_at.getTime());
    const s = (
      await pool.query(
        "select number, encode(salt, 'hex') as salt, encode(commitment, 'hex') as c from lottery_draws where org_id = $1",
        [orgId],
      )
    ).rows[0];
    expect(
      await verifyDraw({ orgId, drawNo: 1, number: s.number, saltHex: s.salt, commitmentHex: s.c }),
    ).toBe(true);
  });

  it("nothing opens with no settings row, SiLoteri off, or points off", async () => {
    const none = newOrg();
    await settleDue(pool, none.scope);
    const off = await setup({ lottery: false });
    await settleDue(pool, off.scope);
    const pOff = await setup({ points: false });
    await settleDue(pool, pOff.scope);
    const noPoints = newOrg();
    await lotterySettings(pool, noPoints.orgId, { enabled: true });
    await settleDue(pool, noPoints.scope);
    for (const o of [none, off, pOff, noPoints]) expect(await draws(o.orgId)).toEqual([]);
  });

  it("a second settleDue with a selling draw changes nothing", async () => {
    const { orgId, scope } = await setup();
    await settleDue(pool, scope);
    const before = await counts(orgId);
    await settleDue(pool, scope);
    expect(await counts(orgId)).toEqual(before);
    expect(before[0]).toBe(1);
  });
});

describe("sales close (db)", () => {
  it("inside the last minute draw N+1 opens (next slot), N stays open with the provisional carry 0/0 on N+1", async () => {
    const { orgId, scope } = await setup();
    await insertDraw(pool, orgId, {
      drawNo: 1,
      drawInMs: 30_000,
      salesCloseInMs: -30_000,
      seedAdded: 1000,
    });
    await settleDue(pool, scope);
    const ds = await draws(orgId);
    expect(ds.map((d) => [d.draw_no, d.status])).toEqual([
      [1, "open"],
      [2, "open"],
    ]);
    expect(ds[1]!.draw_at.getTime()).toBeGreaterThan(ds[0]!.draw_at.getTime());
    expect([ds[1]!.carry_in, ds[1]!.seed_added]).toEqual([0, 0]);
    await settleDue(pool, scope);
    expect((await draws(orgId)).length).toBe(2);
  });
});

describe("settlement (db)", () => {
  it("one winner: result written, one prize row, tickets won/lost, carried 0, successor carry 0 + seed", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7, seedAdded: 1000 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await buyTicket(pool, orgId, b, d.id, 8);
    await settleDue(pool, scope);
    const [s, next] = await draws(orgId);
    expect(s).toMatchObject({
      status: "settled",
      jackpot: 1020,
      winning_ticket_count: 1,
      prize_per_ticket: 1020,
      remainder_out: 0,
    });
    expect(s!.settled_at).not.toBeNull();
    expect(await prizes(orgId)).toEqual([
      { member_id: a, amount: 1020, ref: d.id, actor: "system" },
    ]);
    expect(await statuses(orgId)).toEqual(["won", "lost"]);
    expect(await carried(orgId)).toBe(0);
    expect(next).toMatchObject({ draw_no: 2, status: "open", carry_in: 0, seed_added: 1000 });
  });

  it("two winners with an odd jackpot: floor each, remainder carried, seed on top", async () => {
    const { orgId, scope } = await setup();
    const [a, b, c] = [await member(orgId), await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7, carryIn: 1001 });
    for (const m of [a, b]) await buyTicket(pool, orgId, m, d.id, 7);
    await buyTicket(pool, orgId, c, d.id, 9);
    await settleDue(pool, scope);
    const [s, next] = await draws(orgId);
    expect(s).toMatchObject({
      jackpot: 1031,
      winning_ticket_count: 2,
      prize_per_ticket: 515,
      remainder_out: 1,
    });
    expect((await prizes(orgId)).map((p) => p.amount)).toEqual([515, 515]);
    expect(await carried(orgId)).toBe(1);
    expect(next).toMatchObject({ carry_in: 1, seed_added: 1000 });
  });

  it("no winner: no prize row, every ticket lost, carried = jackpot, successor carry = jackpot, seed 0", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7, carryIn: 100 });
    await buyTicket(pool, orgId, a, d.id, 8);
    await buyTicket(pool, orgId, b, d.id, 9);
    await settleDue(pool, scope);
    const [s, next] = await draws(orgId);
    expect(s).toMatchObject({
      jackpot: 120,
      winning_ticket_count: 0,
      prize_per_ticket: 0,
      remainder_out: 120,
    });
    expect(await prizes(orgId)).toEqual([]);
    expect(await statuses(orgId)).toEqual(["lost", "lost"]);
    expect(await carried(orgId)).toBe(120);
    expect(next).toMatchObject({ carry_in: 120, seed_added: 0 });
  });

  it("ceiling: carry 99,999,990 and 2 tickets of 10 gives jackpot 99,999,999", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7, carryIn: 99_999_990 });
    await buyTicket(pool, orgId, a, d.id, 8);
    await buyTicket(pool, orgId, b, d.id, 9);
    await settleDue(pool, scope);
    const [s, next] = await draws(orgId);
    expect(s!.jackpot).toBe(99_999_999);
    expect(next).toMatchObject({ carry_in: 99_999_999, seed_added: 0 });
  });

  it("revenue counts only the draw's own tickets; another draw's tickets stay active", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d1 = await insertDraw(pool, orgId, { drawNo: 1, drawInMs: DUE, number: 7 });
    const d2 = await insertDraw(pool, orgId, { drawNo: 2, drawInMs: 3_600_000, number: 8 });
    await buyTicket(pool, orgId, a, d1.id, 1);
    await buyTicket(pool, orgId, a, d2.id, 8, 10);
    await settleDue(pool, scope);
    const ds = await draws(orgId);
    expect(ds[0]!.jackpot).toBe(10);
    expect(ds[1]).toMatchObject({ status: "open", carry_in: 10, seed_added: 0 });
    const t = await pool.query(
      "select status from lottery_tickets where org_id = $1 and draw_id = $2",
      [orgId, d2.id],
    );
    expect(t.rows).toEqual([{ status: "active" }]);
    expect(ds.length).toBe(2);
  });
});

describe("catch-up (db)", () => {
  it("N then N+1 settle in one pass; N+2 opens at the first future slot with the same carry; no row for a missed slot", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d1 = await insertDraw(pool, orgId, {
      drawNo: 1,
      drawInMs: -10_800_000,
      number: 7,
      seedAdded: 1000,
    });
    await insertDraw(pool, orgId, { drawNo: 2, drawInMs: -3_600_000, number: 7 });
    await buyTicket(pool, orgId, a, d1.id, 8);
    await settleDue(pool, scope);
    const ds = await draws(orgId);
    expect(ds.map((d) => [d.draw_no, d.status])).toEqual([
      [1, "settled"],
      [2, "settled"],
      [3, "open"],
    ]);
    expect([ds[0]!.jackpot, ds[1]!.jackpot, ds[1]!.carry_in]).toEqual([1010, 1010, 1010]);
    expect(ds[2]).toMatchObject({ carry_in: 1010, seed_added: 0 });
    expect(ds[2]!.draw_at.getTime()).toBeGreaterThan(Date.now() + 59_000);
  });
});

describe("off (db)", () => {
  it("SiLoteri off with a due draw holding tickets: settles and pays, nothing opens, a later settleDue writes nothing", async () => {
    const { orgId, scope } = await setup({ lottery: false });
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7, seedAdded: 1000 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await settleDue(pool, scope);
    expect((await draws(orgId)).map((x) => x.status)).toEqual(["settled"]);
    expect((await prizes(orgId)).length).toBe(1);
    const before = await counts(orgId);
    await settleDue(pool, scope);
    expect(await counts(orgId)).toEqual(before);
  });

  it("points switched off: the due draw settles and the prize row is written; no new draw", async () => {
    const { orgId, scope } = await setup({ points: false });
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await settleDue(pool, scope);
    expect((await draws(orgId)).length).toBe(1);
    expect((await prizes(orgId)).length).toBe(1);
  });

  it("re-enable after a no-win draw: carry = carried, seed 0; after a win: seed = starting", async () => {
    const lost = await setup({ lottery: false });
    const a = await member(lost.orgId);
    const d = await insertDraw(pool, lost.orgId, { drawInMs: DUE, number: 7, carryIn: 50 });
    await buyTicket(pool, lost.orgId, a, d.id, 8);
    await settleDue(pool, lost.scope);
    await pool.query("update lottery_settings set enabled = true where org_id = $1", [lost.orgId]);
    await settleDue(pool, lost.scope);
    const l = await draws(lost.orgId);
    expect(l[1]).toMatchObject({ draw_no: 2, carry_in: 60, seed_added: 0 });
    expect(l[1]!.draw_at.getTime()).toBeGreaterThan(Date.now() + 59_000);

    const won = await setup({ lottery: false });
    const b = await member(won.orgId);
    const w = await insertDraw(pool, won.orgId, { drawInMs: DUE, number: 7, carryIn: 50 });
    await buyTicket(pool, won.orgId, b, w.id, 7);
    await settleDue(pool, won.scope);
    await pool.query("update lottery_settings set enabled = true where org_id = $1", [won.orgId]);
    await settleDue(pool, won.scope);
    expect((await draws(won.orgId))[1]).toMatchObject({ carry_in: 0, seed_added: 1000 });
  });
});

describe("interval change (db)", () => {
  it("240 -> 60 min: the open draw keeps its time; the next one opens exactly 1 h after it", async () => {
    const { orgId, scope } = await setup();
    const d = await insertDraw(pool, orgId, {
      drawNo: 1,
      drawInMs: 30_000,
      salesCloseInMs: -30_000,
    });
    const before = (await draws(orgId))[0]!.draw_at.getTime();
    await pool.query("update lottery_settings set draw_interval_minutes = 60 where org_id = $1", [
      orgId,
    ]);
    await settleDue(pool, scope);
    const ds = await draws(orgId);
    expect(ds[0]!.id).toBe(d.id);
    expect(ds[0]!.draw_at.getTime()).toBe(before);
    expect(ds[1]!.draw_at.getTime()).toBe(before + 3_600_000);
  });
});

describe("schedule anchor (db)", () => {
  it("anchor NULL row (240 min) with an open draw: next draw = last draw_at + 240 min", async () => {
    const { orgId, scope } = await setup();
    await insertDraw(pool, orgId, { drawNo: 1, drawInMs: 30_000, salesCloseInMs: -30_000 });
    const last = (await draws(orgId))[0]!.draw_at.getTime();
    await settleDue(pool, scope);
    expect((await draws(orgId))[1]!.draw_at.getTime()).toBe(last + 4 * 3_600_000);
  });

  it("anchor NULL row (240 min), no draws: first draw = ceil(t) + interval", async () => {
    const { orgId, scope } = await setup();
    const before = Date.now();
    await settleDue(pool, scope);
    const t = (await draws(orgId))[0]!.draw_at.getTime() - 4 * 3_600_000;
    expect(t % 60_000).toBe(0);
    expect(t).toBeGreaterThanOrEqual(before - 1000);
    expect(t).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("1-minute interval stores sales_close_at = draw_at - 10 s", async () => {
    const org = newOrg();
    await enablePoints(pool, org.orgId, true);
    await lotterySettings(pool, org.orgId, {
      intervalMinutes: 1,
      anchorAt: new Date(Math.ceil(Date.now() / 60_000) * 60_000),
    });
    await settleDue(pool, org.scope);
    const [d] = await draws(org.orgId);
    expect(d!.sales_close_at.getTime()).toBe(d!.draw_at.getTime() - 10_000);
    expect(d!.draw_at.getTime()).toBeGreaterThan(Date.now() + 10_000 - 2000);
    expect(d!.draw_at.getTime() % 60_000).toBe(0);
  });

  it("idle gap: anchor 3 h ago, 1 min, old draw settled -> exactly one new draw on anchor + k x 1 min", async () => {
    const org = newOrg();
    await enablePoints(pool, org.orgId, true);
    const anchor = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 3 * 3_600_000);
    await lotterySettings(pool, org.orgId, { intervalMinutes: 1, anchorAt: anchor });
    await insertDraw(pool, org.orgId, {
      drawNo: 1,
      drawInMs: -2 * 3_600_000,
      salesCloseInMs: -2 * 3_600_000 - 10_000,
    });
    await settleDue(pool, org.scope);
    const ds = await draws(org.orgId);
    expect(ds.map((r) => r.status)).toEqual(["settled", "open"]);
    const k = (ds[1]!.draw_at.getTime() - anchor.getTime()) / 60_000;
    expect(Number.isInteger(k)).toBe(true);
    expect(ds[1]!.draw_at.getTime()).toBeGreaterThan(Date.now() + 10_000 - 2000);
    expect(ds[1]!.draw_at.getTime()).toBeLessThanOrEqual(Date.now() + 2 * 60_000);
  });
});

describe("deactivated winner (db)", () => {
  it("a member deactivated after buying wins: prize row and notification written", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await pool.query("update members set status = 'deactivated' where id = $1", [a]);
    await settleDue(pool, scope);
    expect((await prizes(orgId)).map((p) => p.member_id)).toEqual([a]);
    expect((await notes(orgId)).map((n) => n.member_id)).toEqual([a]);
  });
});

describe("notifications (db)", () => {
  it("one lottery_result per holder: winner {drawNo, number, amount}, loser {drawNo, number}; 3 tickets give one; entity points/draw id", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, {
      drawNo: 7,
      drawInMs: DUE,
      number: 7,
      seedAdded: 100,
    });
    for (const n of [7, 8, 9]) await buyTicket(pool, orgId, a, d.id, n);
    await buyTicket(pool, orgId, b, d.id, 5);
    await settleDue(pool, scope);
    const ns = await notes(orgId);
    expect(ns.length).toBe(2);
    const byMember = new Map(ns.map((n) => [n.member_id, n]));
    expect(byMember.get(a)).toMatchObject({
      entity_type: "points",
      entity_id: d.id,
      payload: { drawNo: 7, number: "007", amount: 140 },
    });
    expect(byMember.get(b)!.payload).toEqual({ drawNo: 7, number: "007" });
  });

  it("settled from a request by the winner: the system actor is no member's sub, so the winner is notified", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    expect(
      (
        await pool.query("select 1 from members where org_id = $1 and sub = $2", [
          orgId,
          SYSTEM_ACTOR_SUB,
        ])
      ).rows,
    ).toEqual([]);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await settleDue(pool, scope);
    expect((await notes(orgId)).length).toBe(1);
  });
});

describe("signal (db)", () => {
  it("a LISTEN client gets one {org, room, kind: lottery} after a settle; none when nothing was due; none without a kiosk", async () => {
    const got: { org: string; room: string; kind: string }[] = [];
    const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await listener.connect();
    listener.on("notification", (m) => got.push(JSON.parse(m.payload ?? "{}")));
    await listener.query("listen simap_room_events");
    try {
      const a = await setup();
      const room = await addRoom(pool, a.orgId, "L01");
      await placeKiosk(pool, a.orgId, room);
      await insertDraw(pool, a.orgId, { drawInMs: DUE });
      const b = await setup();
      await insertDraw(pool, b.orgId, { drawInMs: DUE });
      await settleDue(pool, a.scope);
      await settleDue(pool, b.scope);
      await settleDue(pool, a.scope);
      await new Promise((r) => setTimeout(r, 300));
      expect(got.filter((g) => g.org === a.orgId)).toEqual([
        { org: a.orgId, room, kind: "lottery" },
      ]);
      expect(got.filter((g) => g.org === b.orgId)).toEqual([]);
    } finally {
      await listener.end();
    }
  });
});

describe("concurrency (db)", () => {
  it("five parallel settleDue calls: settled once, one prize per winner, one notification per holder, one new draw", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await buyTicket(pool, orgId, b, d.id, 8);
    await Promise.all(Array.from({ length: 5 }, () => settleDue(pool, scope)));
    const ds = await draws(orgId);
    expect(ds.map((x) => x.status)).toEqual(["settled", "open"]);
    expect((await prizes(orgId)).length).toBe(1);
    expect((await notes(orgId)).length).toBe(2);
  });

  it("lock held by another transaction: settling true and nothing written; after release it settles", async () => {
    const { orgId, scope } = await setup();
    await insertDraw(pool, orgId, { drawInMs: DUE });
    const c = await pool.connect();
    try {
      await c.query("begin");
      await lockLottery(c, scope, "wait");
      expect(await settleDue(pool, scope)).toEqual({ settling: true });
      expect((await draws(orgId)).map((x) => x.status)).toEqual(["open"]);
      await c.query("rollback");
    } finally {
      c.release();
    }
    expect(await settleDue(pool, scope)).toEqual({ settling: false });
    expect((await draws(orgId))[0]!.status).toBe("settled");
  });

  it("two transactions take the blocking lock and run settleLocked: the second waits and finds nothing due; one payout", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await c1.query("begin");
      await lockLottery(c1, scope, "wait");
      await c2.query("begin");
      const second = lockLottery(c2, scope, "wait").then(() => settleLocked(c2, scope));
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      expect((await settleLocked(c1, scope)).changed).toBe(true);
      await c1.query("commit");
      expect((await second).changed).toBe(false);
      await c2.query("commit");
    } finally {
      c1.release();
      c2.release();
    }
    expect((await prizes(orgId)).length).toBe(1);
    expect((await draws(orgId)).length).toBe(2);
  });
});

describe("idempotency (db)", () => {
  it("settleDue after settlement writes nothing", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await settleDue(pool, scope);
    const before = await counts(orgId);
    await settleDue(pool, scope);
    expect(await counts(orgId)).toEqual(before);
  });

  it("a pre-existing lottery_prize row for (member, draw id) is not doubled", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await insertDraw(pool, orgId, { drawInMs: DUE, number: 7 });
    await buyTicket(pool, orgId, a, d.id, 7);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, 5, 'lottery_prize', $3, 'system', '2000-01-01')`,
      [orgId, a, d.id],
    );
    await settleDue(pool, scope);
    expect((await prizes(orgId)).length).toBe(1);
    expect((await draws(orgId))[0]!.status).toBe("settled");
  });
});

describe("R6 (db)", () => {
  it("a due draw in org B is untouched by org A's settle; org A's lock does not block org B", async () => {
    const A = await setup();
    const B = await setup();
    await insertDraw(pool, B.orgId, { drawInMs: DUE });
    await settleDue(pool, A.scope);
    expect((await draws(B.orgId)).map((x) => x.status)).toEqual(["open"]);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await lockLottery(c, A.scope as OrgScope, "wait");
      expect(await settleDue(pool, B.scope)).toEqual({ settling: false });
      await c.query("rollback");
    } finally {
      c.release();
    }
    expect((await draws(B.orgId))[0]!.status).toBe("settled");
  });
});

// SIM-236: any-order settlement. Ticket numbers on an `any_order` draw are stored as entered (D228) with the sorted digit_set; helpers below store sorted rows, valid too.
const buyAny = (orgId: string, m: string, drawId: string, n: number) =>
  buyTicket(pool, orgId, m, drawId, canonicalNumber(n), 10, canonicalDigits(n));
const anyDraw = (orgId: string, o: Parameters<typeof insertDraw>[2] = {}) =>
  insertDraw(pool, orgId, { drawInMs: DUE, matchRule: "any_order", twoDigitPrize: 100, ...o });
const ticketRows = async (orgId: string) =>
  (
    await pool.query(
      "select number, status, digits_matched from lottery_tickets where org_id = $1 order by number",
      [orgId],
    )
  ).rows as { number: number; status: string; digits_matched: number | null }[];
const twoDigit = async (orgId: string, drawNo = 1) =>
  (
    await pool.query(
      `select match_rule, two_digit_prize, two_digit_ticket_count as n, two_digit_total_paid::text as total
       from lottery_draws where org_id = $1 and draw_no = $2`,
      [orgId, drawNo],
    )
  ).rows[0] as { match_rule: string; two_digit_prize: number; n: number; total: string };

describe("any-order settlement (db)", () => {
  it("drawn 158: 581 won (3), 501 won_2 (2), 123 lost (1)", async () => {
    const { orgId, scope } = await setup();
    const [a, b, c] = [await member(orgId), await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 158, seedAdded: 1000 });
    await buyAny(orgId, a, d.id, 581);
    await buyAny(orgId, b, d.id, 501);
    await buyAny(orgId, c, d.id, 123);
    await settleDue(pool, scope);
    expect(await ticketRows(orgId)).toEqual([
      { number: 15, status: "won_2", digits_matched: 2 },
      { number: 123, status: "lost", digits_matched: 1 },
      { number: 158, status: "won", digits_matched: 3 },
    ]);
    const [s] = await draws(orgId);
    expect(s).toMatchObject({ winning_ticket_count: 1, prize_per_ticket: 1030 });
    const rows = new Map((await prizes(orgId)).map((p) => [p.member_id, p.amount]));
    expect(rows.size).toBe(2);
    expect(rows.get(a)).toBe(1030);
    expect(rows.get(b)).toBe(100);
  });

  it("ticket stored as entered (581 / '158') wins 3 against drawn 158; 105 / '015' is won_2", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 158, seedAdded: 1000 });
    await buyTicket(pool, orgId, a, d.id, 581, 10, "158");
    await buyTicket(pool, orgId, b, d.id, 105, 10, "015");
    await settleDue(pool, scope);
    expect(await ticketRows(orgId)).toEqual([
      { number: 105, status: "won_2", digits_matched: 2 },
      { number: 581, status: "won", digits_matched: 3 },
    ]);
  });

  it("drawn 115: 155 won_2 (2), 151 won (3), 999 lost (0)", async () => {
    const { orgId, scope } = await setup();
    const [a, b, c] = [await member(orgId), await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 115 });
    await buyAny(orgId, a, d.id, 155);
    await buyAny(orgId, b, d.id, 151);
    await buyAny(orgId, c, d.id, 999);
    await settleDue(pool, scope);
    expect(await ticketRows(orgId)).toEqual([
      { number: 115, status: "won", digits_matched: 3 },
      { number: 155, status: "won_2", digits_matched: 2 },
      { number: 999, status: "lost", digits_matched: 0 },
    ]);
  });

  it("one member with a jackpot ticket and three 2-digit tickets gets one row = share + 3 x prize; a second settleDue writes nothing", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await anyDraw(orgId, { number: 158 });
    for (const n of [158, 159, 258, 501]) await buyAny(orgId, a, d.id, n);
    await settleDue(pool, scope);
    const [s] = await draws(orgId);
    expect(s!.prize_per_ticket).toBe(40);
    expect(await prizes(orgId)).toEqual([
      { member_id: a, amount: 40 + 3 * 100, ref: d.id, actor: "system" },
    ]);
    const before = await counts(orgId);
    await settleDue(pool, scope);
    expect(await counts(orgId)).toEqual(before);
  });

  it("only 2-digit winners: winning_ticket_count 0, whole jackpot carried, successor seed 0, rows paid", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await anyDraw(orgId, { number: 158, seedAdded: 1000 });
    await buyAny(orgId, a, d.id, 501);
    await settleDue(pool, scope);
    const [s, next] = await draws(orgId);
    expect(s).toMatchObject({ jackpot: 1010, winning_ticket_count: 0, remainder_out: 1010 });
    expect(next).toMatchObject({ carry_in: 1010, seed_added: 0 });
    expect(await carried(orgId)).toBe(1010);
    expect((await prizes(orgId)).map((p) => p.amount)).toEqual([100]);
  });

  it("ceiling: jackpot capped at 99,999,999 while a 2-digit row is paid on top", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 158, carryIn: 99_999_990 });
    await buyAny(orgId, a, d.id, 158);
    await buyAny(orgId, b, d.id, 501);
    await settleDue(pool, scope);
    const [s] = await draws(orgId);
    expect(s).toMatchObject({ jackpot: 99_999_999, winning_ticket_count: 1 });
    const rows = new Map((await prizes(orgId)).map((p) => [p.member_id, p.amount]));
    expect(rows.get(a)).toBe(99_999_999);
    expect(rows.get(b)).toBe(100);
  });

  it("reconciliation: two_digit_ticket_count = count(won_2); total = count x prize; sum of rows = prize_per_ticket x winners + total", async () => {
    const { orgId, scope } = await setup();
    const [a, b, c] = [await member(orgId), await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 158, twoDigitPrize: 250, seedAdded: 500 });
    for (const n of [158, 159, 258]) await buyAny(orgId, a, d.id, n);
    for (const n of [159, 168, 123]) await buyAny(orgId, b, d.id, n);
    await buyAny(orgId, c, d.id, 999);
    await settleDue(pool, scope);
    const rows = await ticketRows(orgId);
    const won2 = rows.filter((r) => r.status === "won_2").length;
    const [s] = await draws(orgId);
    const t = await twoDigit(orgId);
    expect(t.n).toBe(won2);
    expect(won2).toBeGreaterThan(0);
    expect(t.total).toBe(String(won2 * 250));
    const sum = (await prizes(orgId)).reduce((x, p) => x + (p.amount as number), 0);
    expect(sum).toBe(s!.prize_per_ticket! * s!.winning_ticket_count! + won2 * 250);
  });

  it("prize 0: 2-match tickets lost with digits_matched 2; count/total 0/0; no 2-digit amount; jackpot share still paid", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { number: 158, twoDigitPrize: 0 });
    await buyAny(orgId, a, d.id, 158);
    await buyAny(orgId, b, d.id, 501);
    await settleDue(pool, scope);
    expect(await ticketRows(orgId)).toEqual([
      { number: 15, status: "lost", digits_matched: 2 },
      { number: 158, status: "won", digits_matched: 3 },
    ]);
    expect(await twoDigit(orgId)).toMatchObject({ n: 0, total: "0" });
    expect(await prizes(orgId)).toEqual([{ member_id: a, amount: 20, ref: d.id, actor: "system" }]);
    const ns = new Map((await notes(orgId)).map((n) => [n.member_id, n.payload]));
    expect(ns.get(a)).toEqual({ drawNo: 1, number: "158", amount: 20 });
    expect(ns.get(b)).toEqual({ drawNo: 1, number: "158" });
  });

  it("overlap: exact draw N and any_order N+1 due in one pass: N settles exact, its carry flows into N+1", async () => {
    const { orgId, scope } = await setup();
    const [a, b] = [await member(orgId), await member(orgId)];
    const d1 = await insertDraw(pool, orgId, {
      drawNo: 1,
      drawInMs: DUE - 300_000,
      number: 158,
      seedAdded: 1000,
    });
    await buyTicket(pool, orgId, a, d1.id, 581);
    const d2 = await anyDraw(orgId, { drawNo: 2, number: 158 });
    await buyAny(orgId, b, d2.id, 581);
    await settleDue(pool, scope);
    const [s1, s2] = await draws(orgId);
    expect(s1).toMatchObject({ status: "settled", winning_ticket_count: 0, jackpot: 1010 });
    expect(await twoDigit(orgId, 1)).toMatchObject({ match_rule: "exact", n: 0, total: "0" });
    expect(s2).toMatchObject({ status: "settled", carry_in: 1010, winning_ticket_count: 1 });
    const rows = (
      await pool.query(
        "select number, status, digits_matched from lottery_tickets where org_id = $1 order by draw_id = $2 desc",
        [orgId, d1.id],
      )
    ).rows;
    expect(rows).toEqual([
      { number: 581, status: "lost", digits_matched: null },
      { number: 158, status: "won", digits_matched: 3 },
    ]);
    expect((await prizes(orgId)).map((p) => [p.member_id, p.amount])).toEqual([[b, 1020]]);
  });

  it("settings prize changed while the draw is open: settlement pays the draw's own prize", async () => {
    const { orgId, scope } = await setup();
    const a = await member(orgId);
    const d = await anyDraw(orgId, { number: 158, twoDigitPrize: 100 });
    await buyAny(orgId, a, d.id, 501);
    await lotterySettings(pool, orgId, { twoDigitPrize: 500 });
    await settleDue(pool, scope);
    expect((await prizes(orgId)).map((p) => p.amount)).toEqual([100]);
    expect(await twoDigit(orgId)).toMatchObject({ two_digit_prize: 100, n: 1, total: "100" });
  });

  it("notifications: any-order payloads {drawNo, number, amount, twoDigitCount, twoDigitAmount}; amount = ledger row", async () => {
    const { orgId, scope } = await setup();
    const [a, b, c] = [await member(orgId), await member(orgId), await member(orgId)];
    const d = await anyDraw(orgId, { drawNo: 4, number: 158 });
    for (const n of [158, 159, 258]) await buyAny(orgId, a, d.id, n);
    await buyAny(orgId, b, d.id, 123);
    await buyAny(orgId, c, d.id, 501);
    await settleDue(pool, scope);
    const ns = new Map((await notes(orgId)).map((n) => [n.member_id, n.payload]));
    const rows = new Map((await prizes(orgId)).map((p) => [p.member_id, p.amount as number]));
    expect(ns.get(a)).toEqual({
      drawNo: 4,
      number: "158",
      amount: rows.get(a),
      twoDigitCount: 2,
      twoDigitAmount: 200,
    });
    expect(ns.get(b)).toEqual({ drawNo: 4, number: "158" });
    expect(ns.get(c)).toEqual({
      drawNo: 4,
      number: "158",
      amount: 100,
      twoDigitCount: 1,
      twoDigitAmount: 100,
    });
    expect(rows.get(c)).toBe(100);
  });
});

describe("opening any_order (db)", () => {
  it("opens any_order with two_digit_prize copied from settings; a later settings change leaves the draw unchanged", async () => {
    const { orgId, scope } = await setup();
    await lotterySettings(pool, orgId, { twoDigitPrize: 250 });
    await settleDue(pool, scope);
    await lotterySettings(pool, orgId, { twoDigitPrize: 400 });
    expect(await twoDigit(orgId)).toMatchObject({ match_rule: "any_order", two_digit_prize: 250 });
  });

  it("the settings default (100) is copied when the column was not set", async () => {
    const { orgId, scope } = await setup();
    await settleDue(pool, scope);
    expect(await twoDigit(orgId)).toMatchObject({ match_rule: "any_order", two_digit_prize: 100 });
  });

  it("refused open: a bad two_digit_prize throws a fixed message, no draw row, no detail", async () => {
    const { orgId, scope } = await setup();
    const wrapped = {
      query: pool.query.bind(pool),
      connect: async () => {
        const c = await pool.connect();
        const q = c.query.bind(c) as (...a: unknown[]) => Promise<any>;
        const release = c.release.bind(c);
        // Rewrite the settings row for this one checkout; the original methods return to the pool on release.
        (c as any).query = async (text: unknown, ...rest: unknown[]) => {
          const r = await q(text, ...rest);
          if (typeof text === "string" && text.includes("from lottery_settings") && r.rows[0]) {
            r.rows[0].two_digit_prize = 10_001;
          }
          return r;
        };
        (c as any).release = () => {
          (c as any).query = q;
          release();
        };
        return c;
      },
    };
    const err = await settleDue(wrapped as never, scope).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("lottery_open_invalid_values");
    expect((err as { detail?: unknown }).detail).toBeUndefined();
    expect(await draws(orgId)).toEqual([]);
  });
});
