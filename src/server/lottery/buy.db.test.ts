import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid } from "@/lib/sprites/walk-path";
import type { BuyTicketsInput } from "@/lib/lottery/types";
import type { OrgScope } from "@/server/http/org-scope";
import { getRoomLayout } from "@/server/layout/layout";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type Positions,
} from "@/server/realtime/positions";
import {
  addMember,
  addRoom,
  addSeat,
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
import { buyTickets, type BuyResult } from "./buy";
import { lockLottery, settleDue } from "./settle";

// SIM-217: GAM-03 buying against a real database. Nothing here prints a drawn number or a salt.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const deps = (): Positions => ({
  store: createPositionStore({ now: () => Date.now() }),
  limiter: createMoveLimiter({ now: () => Date.now() }),
  grids: createGridCache(),
});

type W = {
  orgId: string;
  scope: OrgScope;
  room: string;
  draw: { id: string; drawNo: number };
  deps: Positions;
  seq: number;
};

async function world(
  o: {
    kiosk?: boolean;
    points?: boolean;
    lottery?: boolean;
    draw?: boolean;
    matchRule?: "exact" | "any_order";
  } = {},
): Promise<W> {
  const { orgId, scope } = newOrg();
  await enablePoints(pool, orgId, o.points ?? true);
  await lotterySettings(pool, orgId, { enabled: o.lottery ?? true, ticketPrice: 10 });
  const room = await addRoom(pool, orgId, "K01");
  if (o.kiosk !== false) await placeKiosk(pool, orgId, room, 5, 5);
  const draw =
    o.draw === false
      ? { id: "", drawNo: 0 }
      : await insertDraw(pool, orgId, { drawInMs: 3_600_000, matchRule: o.matchRule });
  return { orgId, scope, room, draw, deps: deps(), seq: 0 };
}

type M = { id: string; sub: string; seat: string; w: W };

async function member(
  w: W,
  o: { balance?: number; room?: string; checkedIn?: boolean; tile?: [number, number] | null } = {},
): Promise<M> {
  const id = await addMember(pool, w.orgId);
  const sub = (await pool.query("select sub from members where id = $1", [id])).rows[0].sub;
  const room = o.room ?? w.room;
  const seat = await addSeat(pool, w.orgId, room, "S", ++w.seq, { occupantId: id });
  if (o.checkedIn !== false) {
    await pool.query(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self')`,
      [w.orgId, id, seat, workDateUtc7(new Date())],
    );
  }
  const balance = o.balance ?? 1000;
  if (balance > 0) {
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
       values ($1, $2, $3, 'grant', $4, 'because', 'system', '2000-01-01')`,
      [w.orgId, id, balance, randomUUID()],
    );
  }
  const m = { id, sub, seat, w };
  if (o.tile !== null && o.checkedIn !== false) await standAt(m, ...(o.tile ?? [5, 6]));
  return m;
}

/** A live PRE-09 entry for the member's active presence, at a tile. */
async function standAt(m: M, x: number, y: number, presenceId?: string) {
  const { rows } = await pool.query(
    `select p.id, to_char(p.checked_in_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
            r.layout_version
     from presence p join seats s on s.org_id = p.org_id and s.id = p.seat_id
       join rooms r on r.org_id = s.org_id and r.id = s.room_id
     where p.org_id = $1 and p.member_id = $2 and p.checked_out_at is null`,
    [m.w.orgId, m.id],
  );
  const p = rows[0];
  const roomId = (await pool.query("select room_id from seats where id = $1", [m.seat])).rows[0]
    .room_id;
  m.w.deps.store.set(m.w.orgId, roomId, {
    memberId: m.id,
    x,
    y,
    sit: false,
    workDate: workDateUtc7(new Date()),
    layoutVersion: p.layout_version,
    gridKey: "k",
    presence: { id: presenceId ?? p.id, roomId, seatId: m.seat, checkedInAt: p.at },
    updatedAt: Date.now(),
    heldSince: Date.now(),
  });
}

const nums = (...n: number[]) => n.map((x) => String(x).padStart(3, "0"));
const input = (w: W, numbers: string[], extra: Partial<BuyTicketsInput> = {}): BuyTicketsInput => ({
  requestId: randomUUID(),
  drawId: w.draw.id,
  numbers,
  expectedPrice: null,
  ...extra,
});
const buy = (
  m: M,
  i: BuyTicketsInput,
  o: { access?: "member" | "super_admin"; tier?: "user" | "manager" | "admin" } = {},
) =>
  buyTickets(
    pool,
    m.w.scope,
    { sub: m.sub, access: o.access ?? "member", tier: o.tier ?? "user" },
    i,
    m.w.deps,
  );

const counts = async (orgId: string) => ({
  ledger: Number(
    (await pool.query("select count(*) from points_ledger where org_id = $1", [orgId])).rows[0]
      .count,
  ),
  tickets: Number(
    (await pool.query("select count(*) from lottery_tickets where org_id = $1", [orgId])).rows[0]
      .count,
  ),
});
const spend = async (orgId: string, id: string) =>
  Number(
    (
      await pool.query(
        "select coalesce(sum(amount), 0) as s from points_ledger where org_id = $1 and member_id = $2",
        [orgId, id],
      )
    ).rows[0].s,
  );

/** One refusal leaves ledger and ticket counts as they were. */
async function refused(m: M, i: BuyTicketsInput, status: number, code: string) {
  const before = await counts(m.w.orgId);
  const r = await buy(m, i);
  expect(r).toMatchObject({ ok: false, status, code });
  expect(await counts(m.w.orgId)).toEqual(before);
  return r;
}

/** `count` tickets held (numbers 0..count-1): set-based, ledger rows first. */
async function holdTickets(w: W, drawId: string, memberId: string, count: number) {
  await pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
     select $1, $2, -10, 'lottery_ticket', x.id::text, 'system', '2000-01-01'
     from (select gen_random_uuid() as id from generate_series(0, $3::int - 1)) x`,
    [w.orgId, memberId, count],
  );
  await pool.query(
    `insert into lottery_tickets (org_id, id, draw_id, member_id, number, price_paid, request_id, ledger_id)
     select $1, l.ref::uuid, $2, $3, (row_number() over (order by l.ref) - 1)::int, 10, gen_random_uuid(), l.id
     from points_ledger l where l.org_id = $1 and l.member_id = $3 and l.source = 'lottery_ticket'`,
    [w.orgId, drawId, memberId],
  );
}

async function seatSpot(m: M): Promise<{ x: number; y: number }> {
  const roomId = (await pool.query("select room_id from seats where id = $1", [m.seat])).rows[0]
    .room_id;
  const r = await getRoomLayout(pool, m.w.scope, m.sub, roomId, "user");
  if (!r.ok) throw new Error("no layout");
  const v = r.value;
  const g = walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes);
  return g.spots[m.seat]!;
}

describe("purchase (db)", () => {
  it("3 numbers at price 10: 201; tickets, one lottery_ticket row each (-10, ref = ticket id, actor = sub)", async () => {
    const w = await world();
    const m = await member(w, { balance: 100 });
    const i = input(w, nums(7, 1, 500));
    const r = await buy(m, i);
    expect(r).toMatchObject({ ok: true, replay: false });
    if (!r.ok) throw new Error();
    expect(r.value).toMatchObject({ drawId: w.draw.id, drawNo: 1, charged: 30, balance: 70 });
    expect(r.value.tickets.map((t) => t.number)).toEqual(["001", "007", "500"]);
    const t = await pool.query(
      `select t.id, t.number, t.status, t.price_paid, t.request_id, l.amount, l.ref, l.actor, l.source
       from lottery_tickets t join points_ledger l on l.org_id = t.org_id and l.id = t.ledger_id
       where t.org_id = $1 order by t.number`,
      [w.orgId],
    );
    expect(
      t.rows.map((x) => [x.number, x.status, x.price_paid, x.amount, x.source, x.actor]),
    ).toEqual([
      [1, "active", 10, -10, "lottery_ticket", m.sub],
      [7, "active", 10, -10, "lottery_ticket", m.sub],
      [500, "active", 10, -10, "lottery_ticket", m.sub],
    ]);
    for (const x of t.rows) {
      expect(x.ref).toBe(x.id);
      expect(x.request_id).toBe(i.requestId);
    }
    expect(await spend(w.orgId, m.id)).toBe(70);
  });

  it("the price comes from the draw row", async () => {
    const w = await world();
    await lotterySettings(pool, w.orgId, { ticketPrice: 50 });
    const m = await member(w, { balance: 100 });
    const r = await buy(m, input(w, nums(1)));
    expect(r).toMatchObject({ ok: true, value: { charged: 10 } });
  });

  it("an Admin-tier member can buy", async () => {
    const w = await world();
    const m = await member(w);
    expect(await buy(m, input(w, nums(1)), { tier: "admin" })).toMatchObject({ ok: true });
  });

  it("no per-draw total: a second member buys after another holds 500", async () => {
    const w = await world();
    const a = await member(w);
    await holdTickets(w, w.draw.id, a.id, 500);
    const b = await member(w);
    expect(await buy(b, input(w, nums(1)))).toMatchObject({ ok: true });
  });
});

describe("where (db)", () => {
  it("live entry at Chebyshev 2 -> 201; at 3 -> 422 too_far, nothing written", async () => {
    const w = await world();
    const ok = await member(w, { tile: [7, 7] });
    expect(await buy(ok, input(w, nums(1)))).toMatchObject({ ok: true });
    const far = await member(w, { tile: [9, 5] });
    await refused(far, input(w, nums(2)), 422, "too_far");
  });

  it("2 x 1 kiosk (D214): near the right tile only (x+3 from the left tile) -> bought; x+4 -> 422 too_far", async () => {
    const w = await world();
    const near = await member(w, { tile: [8, 5] });
    expect(await buy(near, input(w, nums(1)))).toMatchObject({ ok: true });
    const far = await member(w, { tile: [9, 5] });
    await refused(far, input(w, nums(2)), 422, "too_far");
  });

  it("no position entry: seat spot within 2 -> 201; at 3 -> 422", async () => {
    const w = await world({ kiosk: false });
    const a = await member(w, { tile: null });
    const sa = await seatSpot(a);
    await placeKiosk(pool, w.orgId, w.room, sa.x + 2, sa.y);
    expect(await buy(a, input(w, nums(1)))).toMatchObject({ ok: true });
    await pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]);
    await placeKiosk(pool, w.orgId, w.room, sa.x + 3, sa.y);
    await refused(a, input(w, nums(2)), 422, "too_far");
  });

  it("a stale entry (other presence id) near the kiosk while the seat spot is far -> too_far", async () => {
    const w = await world();
    const m = await member(w, { tile: null });
    const sa = await seatSpot(m);
    await pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]);
    await placeKiosk(pool, w.orgId, w.room, sa.x + 6, sa.y + 6);
    await standAt(m, sa.x + 6, sa.y + 5, randomUUID());
    await refused(m, input(w, nums(1)), 422, "too_far");
  });

  it("not checked in -> 409; another room -> 422", async () => {
    const w = await world();
    const none = await member(w, { checkedIn: false });
    await refused(none, input(w, nums(1)), 409, "not_checked_in");
    const other = await addRoom(pool, w.orgId, "O01");
    const away = await member(w, { room: other, tile: null });
    await refused(away, input(w, nums(1)), 422, "not_checked_in_here");
  });

  it("no kiosk placed -> 409 no_kiosk; kiosk room disabled -> 409 no_kiosk", async () => {
    const w = await world({ kiosk: false });
    const m = await member(w);
    await refused(m, input(w, nums(1)), 409, "no_kiosk");
    const empty = await addRoom(pool, w.orgId, "D01");
    await placeKiosk(pool, w.orgId, empty, 5, 5);
    await pool.query(
      "update rooms set disabled_at = now(), disabled_by = 'test' where org_id = $1 and id = $2",
      [w.orgId, empty],
    );
    await refused(m, input(w, nums(2)), 409, "no_kiosk");
  });
});

describe("refusals (db)", () => {
  it("points off -> points_off; SiLoteri off -> lottery_off", async () => {
    const w = await world();
    const m = await member(w);
    await lotterySettings(pool, w.orgId, { enabled: false });
    await refused(m, input(w, nums(1)), 409, "lottery_off");
    await lotterySettings(pool, w.orgId, { enabled: true });
    await enablePoints(pool, w.orgId, false);
    await refused(m, input(w, nums(1)), 409, "points_off");
  });

  it("unknown draw id -> 404 not_found", async () => {
    const w = await world();
    const m = await member(w);
    await refused(m, input(w, nums(1), { drawId: randomUUID() }), 404, "not_found");
  });

  it("number_taken, ticket_cap with remaining, price_changed, not_enough_points", async () => {
    const w = await world();
    const m = await member(w, { balance: 29 });
    await buyTicket(pool, w.orgId, m.id, w.draw.id, 7);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
       values ($1, $2, 10, 'grant', $3, 'x', 'system', '2000-01-01')`,
      [w.orgId, m.id, randomUUID()],
    );
    await refused(m, input(w, nums(7)), 422, "number_taken");
    await refused(m, input(w, nums(1, 2, 3), { expectedPrice: 11 }), 409, "price_changed");
    await refused(m, input(w, nums(1, 2, 3)), 422, "not_enough_points");
    const big = await member(w);
    await holdTickets(w, w.draw.id, big.id, 499);
    const r = await refused(big, input(w, nums(998, 999)), 422, "ticket_cap");
    expect(r).toMatchObject({ cap: 500, remaining: 1 });
  });

  it("super-admin access -> 422 not_allowed", async () => {
    const w = await world();
    const m = await member(w);
    const before = await counts(w.orgId);
    expect(await buy(m, input(w, nums(1)), { access: "super_admin" })).toMatchObject({
      ok: false,
      status: 422,
      code: "not_allowed",
    });
    expect(await counts(w.orgId)).toEqual(before);
  });
});

describe("sales close (db)", () => {
  it("past sales close: the buy's settle opens the next draw; 409 draw_closed with next; buying next.id works", async () => {
    const w = await world({ draw: false });
    const d = await insertDraw(pool, w.orgId, { drawInMs: 30_000, salesCloseInMs: -30_000 });
    w.draw = d;
    const m = await member(w);
    const r = await buy(m, input(w, nums(1)));
    expect(r).toMatchObject({ ok: false, status: 409, code: "draw_closed" });
    if (r.ok || r.code !== "draw_closed") throw new Error("expected draw_closed");
    expect(r.next).not.toBeNull();
    expect(Object.keys(r.next!).sort()).toEqual([
      "drawAt",
      "drawNo",
      "id",
      "salesCloseAt",
      "ticketPrice",
    ]);
    expect(r.next!.drawNo).toBe(2);
    expect(await counts(w.orgId)).toEqual({ ledger: 1, tickets: 0 });
    const ok = await buy(m, input(w, nums(1), { drawId: r.next!.id }));
    expect(ok).toMatchObject({ ok: true, value: { drawNo: 2 } });
  });

  it("10 s close: a buy 5 s before a 1-minute draw gets 409 draw_closed with next, whose sales close 10 s before its draw", async () => {
    const w = await world({ draw: false });
    await lotterySettings(pool, w.orgId, {
      intervalMinutes: 1,
      anchorAt: new Date(Math.ceil(Date.now() / 60_000) * 60_000),
    });
    w.draw = await insertDraw(pool, w.orgId, { drawInMs: 5_000, salesCloseInMs: -5_000 });
    const m = await member(w);
    const r = await buy(m, input(w, nums(1)));
    expect(r).toMatchObject({ ok: false, status: 409, code: "draw_closed" });
    if (r.ok || r.code !== "draw_closed") throw new Error("expected draw_closed");
    expect(r.next).not.toBeNull();
    expect(new Date(r.next!.drawAt).getTime() - new Date(r.next!.salesCloseAt).getTime()).toBe(
      10_000,
    );
    expect(await counts(w.orgId)).toEqual({ ledger: 1, tickets: 0 });
  });

  it("a settled draw id -> 409 draw_closed", async () => {
    const w = await world({ draw: false });
    const m = await member(w);
    const d = await insertDraw(pool, w.orgId, { drawInMs: -600_000 });
    w.draw = d;
    await settleDue(pool, w.scope);
    await refused(m, input(w, nums(1)), 409, "draw_closed");
  });
});

describe("replay (db)", () => {
  it("same requestId twice: second is 200 with the same tickets; counts unchanged", async () => {
    const w = await world();
    const m = await member(w);
    const i = input(w, nums(3, 4));
    const a = await buy(m, i);
    const before = await counts(w.orgId);
    const b = await buy(m, i);
    if (!a.ok || !b.ok) throw new Error();
    expect(a.replay).toBe(false);
    expect(b.replay).toBe(true);
    expect(b.value.tickets).toEqual(a.value.tickets);
    expect(b.value.charged).toBe(a.value.charged);
    expect(await counts(w.orgId)).toEqual(before);
  });

  it("same requestId with other numbers or drawId -> the first result", async () => {
    const w = await world();
    const m = await member(w);
    const i = input(w, nums(3));
    const a = await buy(m, i);
    const b = await buy(m, { ...i, numbers: nums(9, 10), drawId: randomUUID() });
    if (!a.ok || !b.ok) throw new Error();
    expect(b.replay).toBe(true);
    expect(b.value.tickets).toEqual(a.value.tickets);
  });

  it("replay after SiLoteri off and after the member moved out of reach", async () => {
    const w = await world();
    const m = await member(w);
    const i = input(w, nums(3));
    await buy(m, i);
    await lotterySettings(pool, w.orgId, { enabled: false });
    await standAt(m, 0, 0);
    expect(await buy(m, i)).toMatchObject({ ok: true, replay: true });
  });

  it("replay after the draw's sales closed -> 200 with the first result, nothing written", async () => {
    const w = await world({ draw: false });
    w.draw = await insertDraw(pool, w.orgId, { drawInMs: 60_000, salesCloseInMs: 1_500 });
    const m = await member(w);
    const i = input(w, nums(3, 4));
    const a = await buy(m, i);
    await new Promise((r) => setTimeout(r, 1_700));
    const before = await counts(w.orgId);
    const b = await buy(m, i);
    if (!a.ok || !b.ok) throw new Error();
    expect(b.replay).toBe(true);
    expect(b.value.tickets).toEqual(a.value.tickets);
    expect(await counts(w.orgId)).toEqual(before);
  });

  it("parallel: the same requestId twice at once -> one 201, one 200, one set of rows", async () => {
    const w = await world();
    const m = await member(w);
    const i = input(w, nums(3, 4));
    const [a, b] = await Promise.all([buy(m, i), buy(m, i)]);
    if (!a.ok || !b.ok) throw new Error();
    expect([a.replay, b.replay].sort()).toEqual([false, true]);
    expect(a.value.tickets).toEqual(b.value.tickets);
    expect(await counts(w.orgId)).toEqual({ ledger: 3, tickets: 2 });
  });
});

const codes = (rs: BuyResult[]) => rs.map((r) => (r.ok ? "ok" : r.code)).sort();

describe("concurrency (db)", () => {
  it("two members buy the same number in parallel -> both ok", async () => {
    const w = await world();
    const [a, b] = [await member(w), await member(w)];
    const rs = await Promise.all([buy(a, input(w, nums(5))), buy(b, input(w, nums(5)))]);
    expect(codes(rs)).toEqual(["ok", "ok"]);
  });

  it("one member, parallel requests sharing a number -> one ok, one number_taken", async () => {
    const w = await world();
    const m = await member(w);
    const rs = await Promise.all([buy(m, input(w, nums(1, 2))), buy(m, input(w, nums(2, 3)))]);
    expect(codes(rs)).toEqual(["number_taken", "ok"]);
    expect((await counts(w.orgId)).tickets).toBe(2);
  });

  it("cap race: 498 held, two parallel requests of 2 -> one ok, one ticket_cap remaining 0", async () => {
    const w = await world();
    const m = await member(w, { balance: 100_000 });
    await holdTickets(w, w.draw.id, m.id, 498);
    const rs = await Promise.all([
      buy(m, input(w, nums(900, 901))),
      buy(m, input(w, nums(902, 903))),
    ]);
    expect(codes(rs)).toEqual(["ok", "ticket_cap"]);
    expect(rs.find((r) => !r.ok)).toMatchObject({ cap: 500, remaining: 0 });
    expect((await counts(w.orgId)).tickets).toBe(500);
  });

  it("balance race: 20 points, two parallel requests of 2 x 10 -> one ok, one not_enough_points", async () => {
    const w = await world();
    const m = await member(w, { balance: 20 });
    const rs = await Promise.all([buy(m, input(w, nums(1, 2))), buy(m, input(w, nums(3, 4)))]);
    expect(codes(rs)).toEqual(["not_enough_points", "ok"]);
    expect(await spend(w.orgId, m.id)).toBe(0);
  });
});

describe("settle and lock order (db)", () => {
  it("a transaction holding the lottery lock blocks the buy until it commits", async () => {
    const w = await world();
    const m = await member(w);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await lockLottery(c, w.scope, "wait");
      const p = buy(m, input(w, nums(1)));
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      await c.query("commit");
      expect(await p).toMatchObject({ ok: true });
    } finally {
      c.release();
    }
  });

  it("a due draw with tickets is settled inside the buy; the buy goes to the draw named", async () => {
    const w = await world();
    const holder = await member(w);
    const due = await insertDraw(pool, w.orgId, { drawNo: 0 + 5, drawInMs: -600_000, number: 1 });
    await buyTicket(pool, w.orgId, holder.id, due.id, 1);
    const m = await member(w);
    const r = await buy(m, input(w, nums(2)));
    expect(r).toMatchObject({ ok: true });
    const st = await pool.query("select status from lottery_draws where org_id = $1 and id = $2", [
      w.orgId,
      due.id,
    ]);
    expect(st.rows[0].status).toBe("settled");
    expect(
      (
        await pool.query(
          "select 1 from points_ledger where org_id = $1 and source = 'lottery_prize'",
          [w.orgId],
        )
      ).rowCount,
    ).toBe(1);
  });

  it("a buy and a settleDue in parallel on a due draw: one settlement, the buy ok, no deadlock", async () => {
    const w = await world();
    const holder = await member(w);
    const due = await insertDraw(pool, w.orgId, { drawNo: 5, drawInMs: -600_000, number: 1 });
    await buyTicket(pool, w.orgId, holder.id, due.id, 1);
    const m = await member(w);
    const [r] = await Promise.all([buy(m, input(w, nums(2))), settleDue(pool, w.scope)]);
    expect(r).toMatchObject({ ok: true });
    expect(
      (
        await pool.query(
          "select 1 from points_ledger where org_id = $1 and source = 'lottery_prize'",
          [w.orgId],
        )
      ).rowCount,
    ).toBe(1);
  });
});

describe("signal (db)", () => {
  it("one lottery signal after a first buy; none after a refusal or a replay", async () => {
    const got: { org: string; room: string; kind: string }[] = [];
    const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await listener.connect();
    listener.on("notification", (m) => got.push(JSON.parse(m.payload ?? "{}")));
    await listener.query("listen simap_room_events");
    try {
      const w = await world();
      const m = await member(w);
      const i = input(w, nums(1));
      await buy(m, i);
      await buy(m, i);
      await buy(m, input(w, nums(2), { drawId: randomUUID() }));
      await new Promise((r) => setTimeout(r, 300));
      expect(got.filter((g) => g.org === w.orgId)).toEqual([
        { org: w.orgId, room: w.room, kind: "lottery" },
      ]);
    } finally {
      await listener.end();
    }
  });
});

describe("R6 (db)", () => {
  it("another org's draw -> 404; org A without a kiosk -> no_kiosk while org B has one; B unchanged", async () => {
    const a = await world({ kiosk: false });
    const b = await world();
    const m = await member(a);
    const before = await counts(b.orgId);
    await refused(m, input(a, nums(1), { drawId: b.draw.id }), 409, "no_kiosk");
    await placeKiosk(pool, a.orgId, a.room, 5, 5);
    await refused(m, input(a, nums(1), { drawId: b.draw.id }), 404, "not_found");
    expect(await counts(b.orgId)).toEqual(before);
  });
});

describe("any_order purchase (db, SIM-235)", () => {
  const rows = async (w: W) =>
    (
      await pool.query(
        "select number, digit_set from lottery_tickets where org_id = $1 order by number",
        [w.orgId],
      )
    ).rows;

  it("held set in another order -> number_taken, no ledger row, balance unchanged", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w, { balance: 100 });
    expect(await buy(m, input(w, nums(581)))).toMatchObject({ ok: true });
    const before = await spend(w.orgId, m.id);
    await refused(m, input(w, nums(158)), 422, "number_taken");
    await refused(m, input(w, nums(815, 7)), 422, "number_taken");
    expect(await spend(w.orgId, m.id)).toBe(before);
  });

  it("two orderings in one request -> number_taken, nothing written", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w);
    await refused(m, input(w, nums(581, 815)), 422, "number_taken");
    expect(await rows(w)).toEqual([]);
  });

  it("stored as entered with sorted digit_set: 581 -> 581 / '158'; 105 -> 105 / '015'; 51 refused as same", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w);
    const r = await buy(m, input(w, nums(581, 105)));
    if (!r.ok) throw new Error("buy refused");
    expect(r.value.tickets.map((t) => t.number)).toEqual(["105", "581"]);
    expect(await rows(w)).toEqual([
      { number: 105, digit_set: "015" },
      { number: 581, digit_set: "158" },
    ]);
    await refused(m, input(w, nums(51)), 422, "number_taken");
  });

  it("replay returns the entered numbers", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w);
    const i = input(w, nums(581));
    const a = await buy(m, i);
    const spent = await spend(w.orgId, m.id);
    const b = await buy(m, i);
    if (!a.ok || !b.ok) throw new Error("buy refused");
    expect(b.replay).toBe(true);
    expect(b.value.tickets[0]!.number).toBe("581");
    expect(await spend(w.orgId, m.id)).toBe(spent);
  });

  it("another member may hold the same set", async () => {
    const w = await world({ matchRule: "any_order" });
    const [a, b] = [await member(w), await member(w)];
    expect(await buy(a, input(w, nums(581)))).toMatchObject({ ok: true });
    expect(await buy(b, input(w, nums(158)))).toMatchObject({ ok: true });
  });

  it("81st ticket -> ticket_cap cap 80 remaining 0", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w, { balance: 5000 });
    // ascending-digit numbers are their own canonical form: 220 distinct sets
    const asc: number[] = [];
    for (let n = 0; n < 1000 && asc.length < 81; n++)
      if (String(n).padStart(3, "0") === [...String(n).padStart(3, "0")].sort().join(""))
        asc.push(n);
    expect(
      await buy(
        m,
        input(
          w,
          asc.slice(0, 80).map((n) => String(n).padStart(3, "0")),
        ),
      ),
    ).toMatchObject({
      ok: true,
    });
    const r = await refused(m, input(w, nums(asc[80]!)), 422, "ticket_cap");
    expect(r).toMatchObject({ cap: 80, remaining: 0 });
  });

  it("parallel requests with 581 and 158 -> one ok, one number_taken, one ticket", async () => {
    const w = await world({ matchRule: "any_order" });
    const m = await member(w);
    const rs = await Promise.all([buy(m, input(w, nums(581))), buy(m, input(w, nums(158)))]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, status: 422, code: "number_taken" }]);
    expect(await rows(w)).toHaveLength(1);
  });

  it("exact draw stores a null digit_set, number as given", async () => {
    const w = await world();
    const m = await member(w);
    expect(await buy(m, input(w, nums(581, 158)))).toMatchObject({ ok: true });
    expect(await rows(w)).toEqual([
      { number: 158, digit_set: null },
      { number: 581, digit_set: null },
    ]);
  });
});
