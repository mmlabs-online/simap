import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { canonicalDigits, canonicalNumber } from "@/lib/lottery/match";
import { NEGATIVE_SOURCES } from "@/lib/points/sources";
import { buyTicket, insertDraw, lotterySettings } from "@/test/db/lottery";
import {
  addFighter,
  ageOpens,
  backdateRound,
  battleWorld,
  running,
  type Fighter,
} from "@/test/db/pet-battle";
import { giveUpMatch } from "@/server/pet-battle/play";
import { settleBattlesDue } from "@/server/pet-battle/settle";
import { settleDue } from "@/server/lottery/settle";
import {
  listGrantedBy,
  listMemberHistory,
  listOwnHistory,
  readMemberPoints,
  readOwnBalance,
} from "./history";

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
  const sub: string = (await pool.query("select sub from members where id = $1", [memberId]))
    .rows[0].sub;
  return { orgId, scope, memberId, sub };
};

async function row(
  orgId: string,
  memberId: string,
  o: {
    source?: string;
    amount?: number;
    ref?: string;
    actor?: string;
    at: string;
    reverses?: string;
  },
): Promise<string> {
  const source = o.source ?? "grant";
  const r = await pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, created_at, earn_month)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, '2000-01-01') returning id`,
    [
      orgId,
      memberId,
      o.amount ?? ((NEGATIVE_SOURCES as readonly string[]).includes(source) ? -5 : 5),
      source,
      o.ref ?? randomUUID(),
      source === "grant" || source === "reversal" ? "why" : null,
      o.actor ?? "system",
      o.reverses ?? null,
      o.at,
    ],
  );
  return r.rows[0].id;
}

describe("points history (db)", () => {
  it("own history newest first, paged by 2 with nextCursor = last id; checkin_early has no createdAt; reversed flag; actor name", async () => {
    const s = await setup();
    const boss = await addMember(pool, s.orgId);
    const bossSub = (await pool.query("select sub from members where id = $1", [boss])).rows[0].sub;
    const g1 = await row(s.orgId, s.memberId, { at: "2026-12-01T01:00:00Z", actor: bossSub });
    const c = await row(s.orgId, s.memberId, {
      source: "checkin_early",
      ref: "2026-12-02",
      at: "2026-12-02T01:23:00Z",
    });
    const rv = await row(s.orgId, s.memberId, {
      source: "reversal",
      at: "2026-12-03T01:00:00Z",
      actor: bossSub,
      reverses: g1,
    });
    const p1 = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 2, before: null });
    expect(p1.ok && p1.value.items.map((i) => i.id)).toEqual([rv, c]);
    if (!p1.ok) return;
    expect(p1.value.nextCursor).toBe(c);
    const p2 = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 2, before: c });
    expect(p2.ok && p2.value.items.map((i) => i.id)).toEqual([g1]);
    expect(p2.ok && p2.value.nextCursor).toBeNull();
    const [, checkin] = p1.value.items;
    expect(checkin).toMatchObject({ createdAt: null, date: "2026-12-02", actor: null });
    expect(JSON.stringify(p1.value)).not.toContain("01:23");
    expect(p2.ok && p2.value.items[0]).toMatchObject({ reversed: true, actor: null });
    expect(p1.value.items[0].reversed).toBe(false);
    const bal = await readOwnBalance(pool, s.scope, s.sub, "member");
    expect(bal).toMatchObject({ ok: true, value: { spend: 5, earnedAllTime: 5 } });
  });

  it("own history hides the granter on grant rows; mission and kudos keep the actor; Admin member history still shows the granter", async () => {
    const s = await setup();
    const boss = await addMember(pool, s.orgId);
    const bossSub = (await pool.query("select sub from members where id = $1", [boss])).rows[0].sub;
    const g = await row(s.orgId, s.memberId, { at: "2026-12-01T01:00:00Z", actor: bossSub });
    const m = await row(s.orgId, s.memberId, {
      source: "mission",
      at: "2026-12-02T01:00:00Z",
      actor: bossSub,
    });
    const k = await row(s.orgId, s.memberId, {
      source: "kudos",
      at: "2026-12-03T01:00:00Z",
      actor: bossSub,
    });
    const own = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 10, before: null });
    if (!own.ok) throw new Error("points off");
    const by = (id: string) => own.value.items.find((i) => i.id === id);
    expect(by(g)?.actor).toBeNull();
    expect(by(m)?.actor).toEqual({ displayName: "Test Member" });
    expect(by(k)?.actor).toEqual({ displayName: "Test Member" });
    const admin = await listMemberHistory(pool, s.scope, s.memberId, { limit: 10, before: null });
    expect(admin.ok && admin.value.items.find((i) => i.id === g)?.actor).toEqual({
      displayName: "Test Member",
    });
  });

  it("a checkin row has the work date only: no createdAt, date = ref, no ref key", async () => {
    const s = await setup();
    const c = await row(s.orgId, s.memberId, {
      source: "checkin",
      ref: "2026-12-02",
      amount: 2,
      at: "2026-12-01T17:00:00Z",
    });
    const h = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 5, before: null });
    expect(h.ok && h.value.items).toHaveLength(1);
    if (!h.ok) return;
    const [item] = h.value.items;
    expect(item).toMatchObject({ id: c, source: "checkin", date: "2026-12-02", createdAt: null });
    expect("ref" in item).toBe(false);
    expect(JSON.stringify(h.value)).not.toContain("17:00");
  });

  it("gift rows carry the other member (recipient on gift_sent, giver on gift_received); other rows have no gift key; a check-in row next to a gift does not break the uuid cast", async () => {
    const s = await setup();
    const other = await addMember(pool, s.orgId);
    await pool.query("update members set display_name = 'Lan' where id = $1", [other]);
    const out = randomUUID();
    const inn = randomUUID();
    await pool.query(
      `insert into cookie_gifts (org_id, id, from_member_id, to_member_id, amount, message)
       values ($1, $2, $3, $4, 4, 'Thanks'), ($1, $5, $4, $3, 6, null)`,
      [s.orgId, out, s.memberId, other, inn],
    );
    const sent = await row(s.orgId, s.memberId, {
      source: "gift_sent",
      amount: -4,
      ref: out,
      at: "2026-12-03T03:00:00Z",
    });
    const got = await row(s.orgId, s.memberId, {
      source: "gift_received",
      amount: 6,
      ref: inn,
      at: "2026-12-04T03:00:00Z",
    });
    const checkin = await row(s.orgId, s.memberId, {
      source: "checkin",
      ref: "2026-12-02",
      amount: 2,
      at: "2026-12-02T03:00:00Z",
    });
    const lan = { member: { id: other, displayName: "Lan" } };
    for (const h of [
      await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 10, before: null }),
      await listMemberHistory(pool, s.scope, s.memberId, { limit: 10, before: null }),
    ]) {
      expect(h.ok).toBe(true);
      if (!h.ok) return;
      const by = (id: string) => h.value.items.find((i) => i.id === id);
      expect(by(sent)?.gift).toEqual(lan);
      expect(by(got)?.gift).toEqual(lan);
      expect(by(checkin) && "gift" in by(checkin)!).toBe(false);
    }
    // The other member's own view names this member the other way round.
    const sub2: string = (await pool.query("select sub from members where id = $1", [other]))
      .rows[0].sub;
    await row(s.orgId, other, {
      source: "gift_received",
      amount: 4,
      ref: out,
      at: "2026-12-03T03:00:00Z",
    });
    const h2 = await listOwnHistory(pool, s.scope, sub2, "member", { limit: 10, before: null });
    expect(h2.ok && h2.value.items[0].gift).toEqual({
      member: { id: s.memberId, displayName: "Test Member" },
    });
  });

  it("super-admin (no member row) -> empty / zeros", async () => {
    const s = await setup();
    const h = await listOwnHistory(pool, s.scope, randomUUID(), "super_admin", {
      limit: 5,
      before: null,
    });
    expect(h).toEqual({ ok: true, value: { items: [], nextCursor: null } });
    const b = await readOwnBalance(pool, s.scope, randomUUID(), "super_admin");
    expect(b).toMatchObject({
      ok: true,
      value: { spend: 0, earnedThisMonth: 0, earnedAllTime: 0 },
    });
  });

  it("cursor of another member or org -> empty page; Admin read of a foreign member -> 404; deactivated member readable", async () => {
    const s = await setup();
    const o = await setup();
    const mine = await addMember(pool, s.orgId);
    await row(s.orgId, s.memberId, { at: "2026-12-01T01:00:00Z" });
    const mineRow = await row(s.orgId, mine, { at: "2026-12-01T02:00:00Z" });
    const foreign = await row(o.orgId, o.memberId, { at: "2026-12-01T03:00:00Z" });
    for (const before of [mineRow, foreign]) {
      const p = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 5, before });
      expect(p).toEqual({ ok: true, value: { items: [], nextCursor: null } });
    }
    expect(
      await listMemberHistory(pool, s.scope, o.memberId, { limit: 5, before: null }),
    ).toMatchObject({
      status: 404,
    });
    expect(await readMemberPoints(pool, s.scope, o.memberId)).toMatchObject({ status: 404 });
    await pool.query("update members set status = 'deactivated' where id = $1", [mine]);
    const r = await readMemberPoints(pool, s.scope, mine);
    expect(r).toMatchObject({ ok: true, value: { member: { id: mine, active: false }, spend: 5 } });
    const h = await listMemberHistory(pool, s.scope, mine, { limit: 5, before: null });
    expect(h.ok && h.value.items).toHaveLength(1);
  });

  it("listGrantedBy returns only the caller's grant/mission rows; memberId narrows; foreign memberId -> 404", async () => {
    const s = await setup();
    const m2 = await addMember(pool, s.orgId);
    const me = randomUUID();
    const mine = await row(s.orgId, s.memberId, { at: "2026-12-01T01:00:00Z", actor: me });
    const mission = await row(s.orgId, m2, {
      source: "mission",
      at: "2026-12-01T02:00:00Z",
      actor: me,
    });
    await row(s.orgId, s.memberId, {
      source: "checkin_early",
      ref: "2026-12-01",
      at: "2026-12-01T03:00:00Z",
    });
    await row(s.orgId, s.memberId, { source: "kudos", at: "2026-12-01T04:00:00Z", actor: me });
    await row(s.orgId, s.memberId, { at: "2026-12-01T05:00:00Z", actor: randomUUID() });
    await row(s.orgId, s.memberId, {
      source: "reversal",
      at: "2026-12-01T06:00:00Z",
      actor: me,
      reverses: mine,
    });
    const all = await listGrantedBy(pool, s.scope, me, { limit: 10, before: null, memberId: null });
    expect(all.ok && all.value.items.map((i) => i.id)).toEqual([mission, mine]);
    expect(all.ok && all.value.items[0].member).toEqual({ id: m2, displayName: "Test Member" });
    const one = await listGrantedBy(pool, s.scope, me, {
      limit: 10,
      before: null,
      memberId: s.memberId,
    });
    expect(one.ok && one.value.items.map((i) => i.id)).toEqual([mine]);
    const o = await setup();
    expect(
      await listGrantedBy(pool, s.scope, me, { limit: 10, before: null, memberId: o.memberId }),
    ).toMatchObject({ status: 404 });
  });
});

describe("points history lottery rows (db)", () => {
  it("own history returns draw no and ticket number; admin member history and granted return null", async () => {
    const s = await setup();
    const { rows } = await pool.query(
      `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, commitment, number, salt, status)
       values ($1, 12, '2026-12-01T00:00:00Z', '2026-12-01T05:00:00Z', '2026-12-01T06:00:00Z', 10, $2, 472, $3, 'open') returning id`,
      [s.orgId, Buffer.alloc(32), Buffer.alloc(16)],
    );
    const drawId: string = rows[0].id;
    const ticketId = randomUUID();
    const ledgerId = await row(s.orgId, s.memberId, {
      source: "lottery_ticket",
      ref: ticketId,
      amount: -10,
      at: "2026-12-01T01:00:00Z",
    });
    await pool.query(
      `insert into lottery_tickets (id, org_id, draw_id, member_id, number, price_paid, request_id, ledger_id)
       values ($1, $2, $3, $4, 472, 10, $5, $6)`,
      [ticketId, s.orgId, drawId, s.memberId, randomUUID(), ledgerId],
    );
    await row(s.orgId, s.memberId, {
      source: "lottery_prize",
      ref: drawId,
      amount: 500,
      at: "2026-12-01T06:01:00Z",
    });
    const own = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 5, before: null });
    expect(own.ok && own.value.items.map((i) => [i.source, i.lottery])).toEqual([
      ["lottery_prize", { drawNo: 12, number: null, jackpotShare: 0, twoDigitCount: 0 }],
      ["lottery_ticket", { drawNo: 12, number: "472" }],
    ]);
    const admin = await listMemberHistory(pool, s.scope, s.memberId, { limit: 5, before: null });
    expect(admin.ok && admin.value.items.map((i) => i.lottery)).toEqual([null, null]);
  });

  it("own history: an any_order prize row carries jackpotShare and twoDigitCount from the member's own tickets only", async () => {
    const a = await setup();
    const b = await addMember(pool, a.orgId);
    const bSub: string = (await pool.query("select sub from members where id = $1", [b])).rows[0]
      .sub;
    await lotterySettings(pool, a.orgId, { enabled: true });
    const buy = (orgId: string, m: string, drawId: string, n: number) =>
      buyTicket(pool, orgId, m, drawId, canonicalNumber(n), 10, canonicalDigits(n));
    const d = await insertDraw(pool, a.orgId, {
      drawNo: 12,
      drawInMs: -600_000,
      number: 158,
      seedAdded: 90,
      matchRule: "any_order",
      twoDigitPrize: 100,
    });
    // Member A: 1 jackpot, 2 two-digit, 1 lost. Member B: 2 two-digit.
    for (const n of [158, 159, 501, 999]) await buy(a.orgId, a.memberId, d.id, n);
    for (const n of [258, 358]) await buy(a.orgId, b, d.id, n);
    // Another org with its own settled draw must not leak in.
    const other = await setup();
    await lotterySettings(pool, other.orgId, { enabled: true });
    const od = await insertDraw(pool, other.orgId, {
      drawNo: 12,
      drawInMs: -600_000,
      number: 158,
      matchRule: "any_order",
      twoDigitPrize: 100,
    });
    await buy(other.orgId, other.memberId, od.id, 159);
    await settleDue(pool, a.scope);
    await settleDue(pool, other.scope);

    const own = await listOwnHistory(pool, a.scope, a.sub, "member", { limit: 20, before: null });
    expect(own.ok).toBe(true);
    const items = own.ok ? own.value.items : [];
    const prize = items.find((i) => i.source === "lottery_prize")!;
    expect(prize.lottery).toMatchObject({ drawNo: 12, number: null, twoDigitCount: 2 });
    // The ledger amount is the jackpot share plus the 2-digit part (2 tickets x 100).
    expect(prize.lottery?.jackpotShare).toBeGreaterThan(0);
    expect(prize.lottery?.jackpotShare).toBe(prize.amount - 200);
    for (const t of items.filter((i) => i.source === "lottery_ticket")) {
      expect(t.lottery).not.toHaveProperty("twoDigitCount");
      expect(t.lottery).not.toHaveProperty("jackpotShare");
    }
    const ownB = await listOwnHistory(pool, a.scope, bSub, "member", { limit: 20, before: null });
    const prizeB = ownB.ok ? ownB.value.items.find((i) => i.source === "lottery_prize") : null;
    expect(prizeB?.lottery).toMatchObject({ jackpotShare: 0, twoDigitCount: 2 });
    const admin = await listMemberHistory(pool, a.scope, a.memberId, { limit: 20, before: null });
    expect(admin.ok && admin.value.items.every((i) => i.lottery === null)).toBe(true);
  });

  it("own history: an exact prize row has twoDigitCount 0", async () => {
    const s = await setup();
    await lotterySettings(pool, s.orgId, { enabled: true });
    const d = await insertDraw(pool, s.orgId, { drawNo: 3, drawInMs: -600_000, number: 472 });
    await buyTicket(pool, s.orgId, s.memberId, d.id, 472);
    await settleDue(pool, s.scope);
    const own = await listOwnHistory(pool, s.scope, s.sub, "member", { limit: 20, before: null });
    const prize = own.ok ? own.value.items.find((i) => i.source === "lottery_prize") : null;
    expect(prize?.lottery).toMatchObject({ drawNo: 3, twoDigitCount: 0 });
  });
});

describe("points history pet battle rows (db)", () => {
  const page = { limit: 50, before: null };
  const name = (f: Fighter, n: string) =>
    pool.query("update members set display_name = $2 where id = $1", [f.id, n]);

  async function history(f: Fighter) {
    const own = await listOwnHistory(pool, f.w.scope, f.sub, "member", page);
    const admin = await listMemberHistory(pool, f.w.scope, f.id, page);
    if (!own.ok || !admin.ok) throw new Error("points off");
    return [own.value.items, admin.value.items];
  }

  it("battle rows name the opponent, to the fighter and to an Admin, after the opponent left", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const b = await addFighter(w);
    await name(a, "Lan");
    await name(b, "Đặng Thị Huệ");
    // `a` gives up the first match; nobody chooses in the second (one refund each).
    const lost = await running(a, b);
    await giveUpMatch(pool, w.scope, a.caller, lost);
    const even = await running(b, a);
    await backdateRound(w, even, 3_600_000);
    await settleBattlesDue(pool, w.scope);
    await row(w.orgId, a.id, { source: "checkin", ref: "2026-12-02", at: "2026-12-02T01:00:00Z" });
    await pool.query("update members set left_org_at = now() where id = $1", [b.id]);

    const expected = [
      [a, b, "Đặng Thị Huệ", ["battle_refund", "battle_stake", "battle_stake", "checkin"]],
      [b, a, "Lan", ["battle_payout", "battle_refund", "battle_stake", "battle_stake"]],
    ] as const;
    for (const [me, other, otherName, sources] of expected) {
      for (const items of await history(me)) {
        const battles = items.filter((i) => i.source.startsWith("battle_"));
        for (const i of battles) {
          expect(i.battle).toEqual({ opponent: { id: other.id, displayName: otherName } });
        }
        const listed = items.map((i) => i.source).filter((s) => s !== "grant");
        expect(listed.sort()).toEqual([...sources]);
        expect(items.filter((i) => i.source === "checkin" && "battle" in i)).toEqual([]);
      }
    }
  });

  it("a match id of another org, or of a match the member did not fight, gives no battle key", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const b = await addFighter(w);
    const bystander = await addFighter(w);
    const mine = await running(a, b);
    const other = await battleWorld(pool);
    const foreign = await running(await addFighter(other), await addFighter(other));
    const at = "2026-12-02T01:00:00Z";
    const unfought = await row(w.orgId, bystander.id, { source: "battle_payout", ref: mine, at });
    const crossOrg = await row(w.orgId, bystander.id, {
      source: "battle_refund",
      ref: foreign,
      at,
    });

    for (const items of await history(bystander)) {
      for (const rowId of [unfought, crossOrg]) {
        const item = items.find((i) => i.id === rowId);
        expect(item && "battle" in item).toBe(false);
      }
    }
  });

  it("pages battle rows without repeating or dropping one", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const b = await addFighter(w);
    for (let n = 0; n < 2; n++) {
      await giveUpMatch(pool, w.scope, a.caller, await running(a, b));
      await ageOpens(a);
    }
    const all = (await history(a))[0];
    const seen: string[] = [];
    let before: string | null = null;
    do {
      const r = await listOwnHistory(pool, w.scope, a.sub, "member", { limit: 1, before });
      if (!r.ok) throw new Error("points off");
      seen.push(...r.value.items.map((i) => i.id));
      before = r.value.nextCursor;
    } while (before !== null);
    expect(seen).toEqual(all.map((i) => i.id));
    expect(new Set(seen).size).toBe(3);
  });
});
