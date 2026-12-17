import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { NEGATIVE_SOURCES } from "@/lib/points/sources";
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
      ["lottery_prize", { drawNo: 12, number: null }],
      ["lottery_ticket", { drawNo: 12, number: "472" }],
    ]);
    const admin = await listMemberHistory(pool, s.scope, s.memberId, { limit: 5, before: null });
    expect(admin.ok && admin.value.items.map((i) => i.lottery)).toEqual([null, null]);
  });
});
