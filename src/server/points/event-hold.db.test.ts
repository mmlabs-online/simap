import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool, waitForLockWait } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { holdAllCookies, readEventHold, returnHeldCookies } from "./event-hold";
import { sendGift } from "./gifts";
import { listOwnHistory } from "./history";
import { reversePoints } from "./reversals";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const NOW = new Date("2026-12-28T00:00:00Z");

const setup = async () => {
  const { orgId, scope } = newOrg();
  await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  const admin = randomUUID();
  const ctx = { sub: admin };
  const member = () => addMember(pool, orgId);
  const earn = async (
    memberId: string,
    amount: number,
    source = "grant",
    reverses: string | null = null,
    q: Pick<pg.Pool, "query"> = pool,
  ): Promise<string> =>
    (
      await q.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses)
         values ($1, $2, $3, $4, $5, $6, 'system', $7) returning id`,
        [
          orgId,
          memberId,
          amount,
          source,
          randomUUID(),
          source === "grant" || source === "reversal" ? "why" : null,
          reverses,
        ],
      )
    ).rows[0].id;
  const balance = async (memberId: string) =>
    (await readMemberBalance(pool, scope, memberId, NOW)).spend;
  const earned = async (memberId: string) =>
    (await readMemberBalance(pool, scope, memberId, NOW)).earnedAllTime;
  const hold = (requestId: string = randomUUID()) => holdAllCookies(pool, scope, ctx, requestId);
  const giveBack = (holdId: string) => returnHeldCookies(pool, scope, ctx, holdId);
  const rows = async (source: "event_hold" | "event_return") =>
    (
      await pool.query(
        "select member_id, amount, ref, actor, reason from points_ledger where org_id = $1 and source = $2",
        [orgId, source],
      )
    ).rows;
  const ledgerCount = async () =>
    (await pool.query("select count(*)::int as n from points_ledger where org_id = $1", [orgId]))
      .rows[0].n;
  const audits = async (action: string) =>
    (
      await pool.query(
        "select actor_sub, entity, entity_id, meta from audit_log where org_id = $1 and action = $2",
        [orgId, action],
      )
    ).rows;
  const setEnabled = (on: boolean) =>
    pool.query("update points_settings set enabled = $2 where org_id = $1", [orgId, on]);
  return {
    orgId,
    scope,
    admin,
    member,
    earn,
    balance,
    earned,
    hold,
    giveBack,
    rows,
    ledgerCount,
    audits,
    setEnabled,
  };
};

/** Members with 120, 0, -5 (after a reversal), an Admin's 30 and a deactivated member's 7. */
async function seeded() {
  const s = await setup();
  const rich = await s.member();
  const zero = await s.member();
  const owing = await s.member();
  const admin = await s.member();
  const gone = await s.member();
  await s.earn(rich, 120);
  const spent = await s.earn(owing, 5);
  await s.earn(owing, -5, "purchase");
  await s.earn(owing, -5, "reversal", spent);
  await pool.query("update members set tier = 'admin' where id = $1", [admin]);
  await s.earn(admin, 30);
  await s.earn(gone, 7);
  await pool.query("update members set status = 'deactivated' where id = $1", [gone]);
  const all = [rich, zero, owing, admin, gone];
  const balances = () => Promise.all(all.map(s.balance));
  const earnedAll = () => Promise.all(all.map(s.earned));
  return { ...s, rich, zero, owing, adminMember: admin, gone, balances, earnedAll };
}

const amounts = (rows: { member_id: string; amount: number }[]) =>
  Object.fromEntries(rows.map((r) => [r.member_id, r.amount]));

describe("event hold (db, D242)", () => {
  it("holds every positive balance, one row per member; audit carries the member count only, no notification", async () => {
    const s = await seeded();
    expect(await s.balances()).toEqual([120, 0, -5, 30, 7]);
    const id = randomUUID();
    const r = await s.hold(id);
    expect(r).toMatchObject({ ok: true, status: 201, hold: { id, members: 3 } });
    expect(await s.balances()).toEqual([0, 0, -5, 0, 0]);
    expect(amounts(await s.rows("event_hold"))).toEqual({
      [s.rich]: -120,
      [s.adminMember]: -30,
      [s.gone]: -7,
    });
    for (const row of await s.rows("event_hold")) {
      expect(row).toMatchObject({ ref: id, actor: s.admin, reason: null });
    }
    expect(await s.audits("points.event_hold")).toEqual([
      { actor_sub: s.admin, entity: "points_ledger", entity_id: id, meta: { members: 3 } },
    ]);
    const n = await pool.query("select 1 from notifications where org_id = $1", [s.orgId]);
    expect(n.rows).toHaveLength(0);
  });

  it("return gives exactly the held amounts, keeps event earnings, and never moves earned totals", async () => {
    const s = await seeded();
    const earnedBefore = await s.earnedAll();
    const id = randomUUID();
    await s.hold(id);
    expect(await s.earnedAll()).toEqual(earnedBefore);
    await s.earn(s.rich, 11);
    await s.earn(s.zero, 4);
    const earnedDuring = await s.earnedAll();

    expect(await s.giveBack(id)).toEqual({ ok: true, status: 200, hold: null });
    expect(await s.balances()).toEqual([131, 4, -5, 30, 7]);
    expect(await s.earnedAll()).toEqual(earnedDuring);
    expect(amounts(await s.rows("event_return"))).toEqual({
      [s.rich]: 120,
      [s.adminMember]: 30,
      [s.gone]: 7,
    });
    expect(await s.audits("points.event_return")).toEqual([
      { actor_sub: s.admin, entity: "points_ledger", entity_id: id, meta: { members: 3 } },
    ]);
    const n = await pool.query("select 1 from notifications where org_id = $1", [s.orgId]);
    expect(n.rows).toHaveLength(0);
  });

  it("nobody has cookies: 200, no hold, no row, no audit", async () => {
    const s = await setup();
    await s.member();
    expect(await s.hold()).toEqual({ ok: true, status: 200, hold: null });
    expect(await s.ledgerCount()).toBe(0);
    expect(await s.audits("points.event_hold")).toEqual([]);
  });

  it("the same request id holds once, also after the return; a second hold while open is refused", async () => {
    const s = await seeded();
    const id = randomUUID();
    await s.hold(id);
    const count = await s.ledgerCount();
    expect(await s.hold(id)).toMatchObject({ ok: true, status: 200, hold: { id, members: 3 } });
    // New cookies during the hold must not be swept by a second one.
    await s.earn(s.rich, 9);
    expect(await s.hold()).toEqual({ ok: false, status: 409, code: "not_allowed" });
    expect(await s.ledgerCount()).toBe(count + 1);
    expect(await s.audits("points.event_hold")).toHaveLength(1);

    await s.giveBack(id);
    const after = await s.ledgerCount();
    expect(await s.hold(id)).toEqual({ ok: true, status: 200, hold: null });
    expect(await s.ledgerCount()).toBe(after);
    expect(await s.balance(s.rich)).toBe(129);
    expect(await s.audits("points.event_hold")).toHaveLength(1);
  });

  it("returns once; an unknown hold id is 404 and writes nothing", async () => {
    const s = await seeded();
    const id = randomUUID();
    await s.hold(id);
    const count = await s.ledgerCount();
    expect(await s.giveBack(randomUUID())).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await s.ledgerCount()).toBe(count);
    await s.giveBack(id);
    expect(await s.giveBack(id)).toEqual({ ok: true, status: 200, hold: null });
    expect(await s.rows("event_return")).toHaveLength(3);
    expect(await s.audits("points.event_return")).toHaveLength(1);
    expect(await s.balances()).toEqual([120, 0, -5, 30, 7]);
  });

  it("a new hold works after a return; a late retry of the first return does not touch it", async () => {
    const s = await seeded();
    const first = randomUUID();
    const second = randomUUID();
    await s.hold(first);
    await s.giveBack(first);
    expect(await s.hold(second)).toMatchObject({ ok: true, status: 201, hold: { id: second } });
    expect(await s.giveBack(first)).toMatchObject({
      ok: true,
      status: 200,
      hold: { id: second, members: 3 },
    });
    expect(await s.balances()).toEqual([0, 0, -5, 0, 0]);
    expect(await s.rows("event_return")).toHaveLength(3);
    await s.giveBack(second);
    expect(await s.balances()).toEqual([120, 0, -5, 30, 7]);
  });

  it("two parallel holds: one wins, one gets 409; two parallel returns: one set of rows", async () => {
    const s = await seeded();
    const rs = await Promise.all([s.hold(), s.hold()]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await s.rows("event_hold")).toHaveLength(3);
    expect(await s.balances()).toEqual([0, 0, -5, 0, 0]);

    const id = (await readEventHold(pool, s.scope))!.id;
    const back = await Promise.all([s.giveBack(id), s.giveBack(id)]);
    expect(back.every((r) => r.ok)).toBe(true);
    expect(await s.rows("event_return")).toHaveLength(3);
    expect(await s.audits("points.event_return")).toHaveLength(1);
    expect(await s.balances()).toEqual([120, 0, -5, 30, 7]);
  });

  it("a spend in flight is counted: the hold waits for the member lock and holds what is left", async () => {
    const s = await setup();
    const m = await s.member();
    await s.earn(m, 100);
    const spender = await pool.connect();
    let pending: ReturnType<typeof s.hold> | undefined;
    try {
      await spender.query("begin");
      await spender.query("select id from members where id = $1 for no key update", [m]);
      await s.earn(m, -40, "purchase", null, spender);
      pending = s.hold();
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      expect(await s.rows("event_hold")).toHaveLength(0);
      await spender.query("commit");
    } finally {
      spender.release();
    }
    expect(await pending).toMatchObject({ ok: true, status: 201 });
    expect(amounts(await s.rows("event_hold"))).toEqual({ [m]: -60 });
    expect(await s.balance(m)).toBe(0);
  });

  it("in parallel with a gift of the whole balance the sender never goes below 0", async () => {
    for (let i = 0; i < 5; i++) {
      const s = await setup();
      const sender = await s.member();
      const receiver = await s.member();
      await s.earn(sender, 50);
      const sub: string = (await pool.query("select sub from members where id = $1", [sender]))
        .rows[0].sub;
      const [held, gift] = await Promise.all([
        s.hold(),
        sendGift(
          pool,
          s.scope,
          { sub, access: "member" },
          { memberId: receiver, amount: 50, message: null, requestId: randomUUID() },
        ),
      ]);
      expect(held.ok).toBe(true);
      expect(await s.balance(sender)).toBe(0);
      // Either the gift ran first (the receiver's cookies are held) or it was refused.
      expect(await s.balance(receiver)).toBe(0);
      const moved = amounts(await s.rows("event_hold"));
      expect(moved).toEqual(gift.ok ? { [receiver]: -50 } : { [sender]: -50 });
    }
  });

  it("a reversal of an older grant during the hold: balance -X, and the old balance -X after the return", async () => {
    const s = await setup();
    const m = await s.member();
    await s.earn(m, 80);
    const grant = await s.earn(m, 20);
    const id = randomUUID();
    await s.hold(id);
    const r = await reversePoints(
      pool,
      s.scope,
      { sub: s.admin },
      { ledgerId: grant, reason: "Mistake", requestId: randomUUID() },
    );
    expect(r.ok).toBe(true);
    expect(await s.balance(m)).toBe(-20);
    await s.giveBack(id);
    expect(await s.balance(m)).toBe(80);
  });

  it("cookies off: hold and return write nothing; the hold stays readable and returns once on again", async () => {
    const s = await seeded();
    const off = { ok: false, status: 409, code: "points_off" };
    await s.setEnabled(false);
    const count = await s.ledgerCount();
    expect(await s.hold()).toEqual(off);
    expect(await s.ledgerCount()).toBe(count);

    await s.setEnabled(true);
    const id = randomUUID();
    await s.hold(id);
    await s.setEnabled(false);
    const held = await s.ledgerCount();
    expect(await s.giveBack(id)).toEqual(off);
    expect(await s.hold(id)).toEqual(off);
    expect(await s.ledgerCount()).toBe(held);
    expect(await readEventHold(pool, s.scope)).toMatchObject({ id, members: 3 });

    await s.setEnabled(true);
    expect(await s.giveBack(id)).toMatchObject({ ok: true });
    expect(await s.balances()).toEqual([120, 0, -5, 30, 7]);
  });

  it("another org is untouched and its Admin gets 404 for this hold id", async () => {
    const s = await seeded();
    const other = await setup();
    const om = await other.member();
    await other.earn(om, 40);
    const id = randomUUID();
    await s.hold(id);
    expect(await other.balance(om)).toBe(40);
    expect(await other.rows("event_hold")).toHaveLength(0);
    expect(await readEventHold(pool, other.scope)).toBeNull();
    expect(await other.giveBack(id)).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await other.ledgerCount()).toBe(1);
    expect(await s.rows("event_return")).toHaveLength(0);
    // The same id in the other org is its own hold.
    expect(await other.hold(id)).toMatchObject({ ok: true, status: 201, hold: { members: 1 } });
    await other.giveBack(id);
    expect(await s.balances()).toEqual([0, 0, -5, 0, 0]);
  });

  it("the member sees both rows in their own history, without a reason", async () => {
    const s = await setup();
    const m = await s.member();
    await s.earn(m, 12);
    const id = randomUUID();
    await s.hold(id);
    await s.giveBack(id);
    const sub: string = (await pool.query("select sub from members where id = $1", [m])).rows[0]
      .sub;
    const h = await listOwnHistory(pool, s.scope, sub, "member", {
      limit: 10,
      before: null,
    });
    if (!h.ok) throw new Error("points off");
    const own = h.value.items
      .filter((i) => i.source !== "grant")
      .map((i) => [i.source, i.amount, i.reason]);
    expect(own).toEqual([
      ["event_return", 12, null],
      ["event_hold", -12, null],
    ]);
  });
});
