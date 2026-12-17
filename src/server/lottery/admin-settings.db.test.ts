import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LotterySettings } from "@/lib/lottery/settings";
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
import { readLotteryAdmin, saveLotterySettings } from "./admin-settings";
import { lockLottery, settleDue } from "./settle";

// SIM-216: the Gaming page's service against a real database. Test output never prints the drawn number or the salt.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const PUT: LotterySettings = {
  enabled: true,
  intervalMinutes: 240,
  ticketPrice: 10,
  startingJackpot: 1000,
  showWinnerNames: true,
  twoDigitPrize: 100,
};
const ACTOR = "11111111-1111-4111-8111-111111111111";

const setup = async (points = true) => {
  const o = newOrg();
  await enablePoints(pool, o.orgId, points);
  return o;
};
const save = (o: ReturnType<typeof newOrg>, put: Partial<LotterySettings> = {}) =>
  saveLotterySettings(pool, o.scope, ACTOR, { ...PUT, ...put });
const row = async (orgId: string) =>
  (await pool.query("select * from lottery_settings where org_id = $1", [orgId])).rows[0];
const audits = async (orgId: string) =>
  (
    await pool.query(
      "select action, entity, entity_id, actor_sub, meta from audit_log where org_id = $1 and action = 'lottery.settings_update' order by id",
      [orgId],
    )
  ).rows;
const dueDraws = async (orgId: string) =>
  (
    await pool.query(
      "select draw_at, sales_close_at from lottery_draws where org_id = $1 order by draw_no",
      [orgId],
    )
  ).rows;
const draws = async (orgId: string) =>
  (
    await pool.query(
      "select draw_no, status, ticket_price, carry_in, seed_added from lottery_draws where org_id = $1 order by draw_no",
      [orgId],
    )
  ).rows;

describe("readLotteryAdmin (db)", () => {
  it("no settings row: defaults, pointsOn false, draw null, kiosk null", async () => {
    const o = newOrg();
    expect(await readLotteryAdmin(pool, o.scope)).toEqual({
      settings: {
        enabled: false,
        intervalMinutes: 240,
        ticketPrice: 10,
        startingJackpot: 1000,
        showWinnerNames: true,
        twoDigitPrize: 100,
      },
      pointsOn: false,
      draw: null,
      kiosk: null,
    });
  });

  it("open draw with carry 500, seed 0 and 3 tickets of 10: jackpot 530, ticketsSold 3; the lower draw_no wins", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId);
    const d1 = await insertDraw(pool, o.orgId, { drawNo: 1, drawInMs: 60_000, carryIn: 500 });
    await insertDraw(pool, o.orgId, { drawNo: 2, drawInMs: 4 * 3_600_000, carryIn: 0 });
    for (const n of [1, 2, 3])
      await buyTicket(pool, o.orgId, await addMember(pool, o.orgId), d1.id, n);
    const v = await readLotteryAdmin(pool, o.scope);
    expect(v.pointsOn).toBe(true);
    expect(v.draw).toMatchObject({ drawNo: 1, jackpot: 530, ticketsSold: 3 });
    expect(new Date(v.draw!.drawAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("the view holds neither the salt nor a number key nor a member id", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId);
    const m = await addMember(pool, o.orgId);
    const d = await insertDraw(pool, o.orgId, { drawInMs: 60_000 });
    await buyTicket(pool, o.orgId, m, d.id, 5);
    const json = JSON.stringify(await readLotteryAdmin(pool, o.scope));
    expect(json).not.toContain(d.saltHex);
    expect(json).not.toContain(m);
    expect(json).not.toContain('"number"');
    expect(json).not.toContain("Test Member");
  });

  it("kiosk placed: room code and name; room disabled: roomDisabled true", async () => {
    const o = await setup();
    const room = await addRoom(pool, o.orgId, "C302");
    await placeKiosk(pool, o.orgId, room);
    expect((await readLotteryAdmin(pool, o.scope)).kiosk).toEqual({
      roomCode: "C302",
      roomName: "Room C302",
      roomDisabled: false,
    });
    await pool.query(
      "update rooms set disabled_at = now(), disabled_by = gen_random_uuid() where id = $1",
      [room],
    );
    expect((await readLotteryAdmin(pool, o.scope)).kiosk?.roomDisabled).toBe(true);
  });

  it("R6: another org's settings, draw and kiosk never appear", async () => {
    const a = await setup();
    const b = await setup();
    await lotterySettings(pool, b.orgId, { ticketPrice: 77 });
    await insertDraw(pool, b.orgId, { drawInMs: 60_000 });
    await placeKiosk(pool, b.orgId, await addRoom(pool, b.orgId, "B1"));
    const v = await readLotteryAdmin(pool, a.scope);
    expect(v.settings.ticketPrice).toBe(10);
    expect(v.draw).toBeNull();
    expect(v.kiosk).toBeNull();
  });
});

describe("saveLotterySettings (db)", () => {
  it("first save inserts the row with the six values, updated_by = actor, updated_at set", async () => {
    const o = await setup();
    expect(
      await save(o, {
        enabled: false,
        intervalMinutes: 360,
        ticketPrice: 25,
        startingJackpot: 0,
        showWinnerNames: false,
        twoDigitPrize: 0,
      }),
    ).toEqual({ ok: true });
    expect(await row(o.orgId)).toMatchObject({
      enabled: false,
      draw_interval_minutes: 360,
      ticket_price: 25,
      starting_jackpot: 0,
      show_winner_names: false,
      two_digit_prize: 0,
      updated_by: ACTOR,
    });
    expect((await row(o.orgId)).updated_at).toBeInstanceOf(Date);
  });

  it("second save updates the values; readLotteryAdmin shows them", async () => {
    const o = await setup();
    await save(o, { enabled: false });
    await save(o, { enabled: false, ticketPrice: 30, intervalMinutes: 120 });
    expect((await readLotteryAdmin(pool, o.scope)).settings).toMatchObject({
      ticketPrice: 30,
      intervalMinutes: 120,
    });
  });

  it("saves 1 minute and 1440 minutes", async () => {
    const o = await setup();
    for (const intervalMinutes of [1, 1440]) {
      expect(await save(o, { enabled: false, intervalMinutes })).toEqual({ ok: true });
      expect((await row(o.orgId)).draw_interval_minutes).toBe(intervalMinutes);
    }
  });

  it("read returns intervalMinutes: a minutes row gives its minutes; a NULL-minutes row gives 240", async () => {
    const o = await setup();
    await pool.query("insert into lottery_settings (org_id, enabled) values ($1, false)", [
      o.orgId,
    ]);
    expect((await readLotteryAdmin(pool, o.scope)).settings.intervalMinutes).toBe(240);
    await lotterySettings(pool, o.orgId, { enabled: false, intervalMinutes: 90 });
    expect((await readLotteryAdmin(pool, o.scope)).settings.intervalMinutes).toBe(90);
  });

  it("carried_jackpot unchanged by saves: 777 before and after an update; a new row gets the default", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false, carried: 777 });
    await save(o, { enabled: false, ticketPrice: 20 });
    expect((await row(o.orgId)).carried_jackpot).toBe(777);
    const n = await setup();
    await save(n, { enabled: false, ticketPrice: 20 });
    expect((await row(n.orgId)).carried_jackpot).toBe(0);
  });
});

describe("two-digit prize (db)", () => {
  it("saves 0, 100 and 10000 and reads them back", async () => {
    const o = await setup();
    for (const twoDigitPrize of [0, 100, 10000]) {
      await save(o, { enabled: false, twoDigitPrize });
      expect((await readLotteryAdmin(pool, o.scope)).settings.twoDigitPrize).toBe(twoDigitPrize);
    }
  });

  it("audits old and new; the same value writes no row; the open draw keeps its snapshot", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false });
    await insertDraw(pool, o.orgId, {
      drawInMs: 60_000,
      matchRule: "any_order",
      twoDigitPrize: 100,
    });
    await save(o, { enabled: false, twoDigitPrize: 250 });
    const rows = await audits(o.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ changed: { twoDigitPrize: { old: 100, new: 250 } } });
    await save(o, { enabled: false, twoDigitPrize: 250 });
    expect(await audits(o.orgId)).toHaveLength(1);
    const d = await pool.query("select two_digit_prize from lottery_draws where org_id = $1", [
      o.orgId,
    ]);
    expect(d.rows[0].two_digit_prize).toBe(100);
  });

  it("org B's setting is untouched by org A's save", async () => {
    const a = await setup();
    const b = await setup();
    await lotterySettings(pool, b.orgId, { enabled: false, twoDigitPrize: 40 });
    await save(a, { enabled: false, twoDigitPrize: 900 });
    expect((await row(b.orgId)).two_digit_prize).toBe(40);
    expect((await row(a.orgId)).two_digit_prize).toBe(900);
  });
});

describe("audit (db)", () => {
  it("one lottery.settings_update row with meta.changed old and new", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false });
    await save(o, { enabled: false, ticketPrice: 20, intervalMinutes: 120 });
    const rows = await audits(o.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: "lottery_settings",
      entity_id: null,
      actor_sub: ACTOR,
    });
    expect(rows[0].meta).toEqual({
      changed: {
        ticketPrice: { old: 10, new: 20 },
        intervalMinutes: { old: 240, new: 120 },
      },
    });
  });

  it("a save with no change writes no update and no audit row", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: true });
    const before = (await row(o.orgId)).updated_at;
    expect(await save(o)).toEqual({ ok: true });
    expect((await row(o.orgId)).updated_at).toEqual(before);
    expect(await audits(o.orgId)).toHaveLength(0);
  });

  it("the first save against no row records old = the defaults", async () => {
    const o = await setup();
    await save(o, { enabled: false, startingJackpot: 500 });
    expect((await audits(o.orgId))[0].meta).toEqual({
      changed: { startingJackpot: { old: 1000, new: 500 } },
    });
  });
});

describe("lock (db)", () => {
  it("a save waits while another transaction holds the lottery lock, then commits", async () => {
    const o = await setup();
    const c = await pool.connect();
    try {
      await c.query("begin");
      await lockLottery(c, o.scope, "wait");
      let done = false;
      const p = save(o, { enabled: false, ticketPrice: 20 }).then((r) => {
        done = true;
        return r;
      });
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      expect(done).toBe(false);
      await c.query("commit");
      expect(await p).toEqual({ ok: true });
      expect(await row(o.orgId)).toBeTruthy();
    } finally {
      c.release();
    }
  });
});

describe("points off (db)", () => {
  it("stored off + points off + enabled true: points_off; no row, no audit, no draw", async () => {
    const o = await setup(false);
    expect(await save(o)).toEqual({ ok: false, code: "points_off" });
    expect(await row(o.orgId)).toBeUndefined();
    expect(await audits(o.orgId)).toHaveLength(0);
    expect(await draws(o.orgId)).toHaveLength(0);
  });

  it("stored on + points off + same enabled with a new price: saved and audited", async () => {
    const o = await setup(false);
    await lotterySettings(pool, o.orgId, { enabled: true });
    expect(await save(o, { ticketPrice: 40 })).toEqual({ ok: true });
    expect((await row(o.orgId)).ticket_price).toBe(40);
    expect(await audits(o.orgId)).toHaveLength(1);
  });
});

describe("off (db)", () => {
  it("enabled true to false with an open draw holding tickets: draw, tickets, ledger and carry unchanged", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: true, carried: 321 });
    const d = await insertDraw(pool, o.orgId, { drawInMs: 3_600_000 });
    await buyTicket(pool, o.orgId, await addMember(pool, o.orgId), d.id, 4);
    const snap = async () => ({
      draws: await draws(o.orgId),
      tickets: (
        await pool.query("select id, status from lottery_tickets where org_id = $1", [o.orgId])
      ).rows,
      ledger: (
        await pool.query("select id, amount, source from points_ledger where org_id = $1", [
          o.orgId,
        ])
      ).rows,
      carried: (await row(o.orgId)).carried_jackpot,
    });
    const before = await snap();
    expect(await save(o, { enabled: false })).toEqual({ ok: true });
    await settleDue(pool, o.scope);
    expect(await snap()).toEqual(before);
  });

  it("off with a due draw holding a winning ticket: settleDue settles and pays it and opens no new draw", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: true });
    const d = await insertDraw(pool, o.orgId, {
      drawInMs: -1000,
      salesCloseInMs: -61_000,
      number: 7,
    });
    await buyTicket(pool, o.orgId, await addMember(pool, o.orgId), d.id, 7);
    await save(o, { enabled: false });
    await settleDue(pool, o.scope);
    expect((await draws(o.orgId)).map((x) => [x.draw_no, x.status])).toEqual([[1, "settled"]]);
    const prize = await pool.query(
      "select amount from points_ledger where org_id = $1 and source = 'lottery_prize'",
      [o.orgId],
    );
    expect(prize.rows).toHaveLength(1);
  });
});

describe("enable opens a draw (db)", () => {
  it("first enable + settleDue: draw 1 more than 1 minute away with the starting jackpot", async () => {
    const o = await setup();
    expect(await save(o, { startingJackpot: 1200 })).toEqual({ ok: true });
    await settleDue(pool, o.scope);
    const v = await readLotteryAdmin(pool, o.scope);
    expect(v.draw).toMatchObject({ drawNo: 1, jackpot: 1200, ticketsSold: 0 });
    expect(new Date(v.draw!.drawAt).getTime() - Date.now()).toBeGreaterThan(60_000);
  });

  it("re-enable after a not-won settled draw with carried_jackpot 500: next draw_no, jackpot 500, no seed", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false, carried: 500 });
    await pool.query(
      `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, commitment, number,
         salt, status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at)
       values ($1, 1, now() - interval '5 hours', now() - interval '4 hours', now() - interval '4 hours', 10,
         decode(repeat('00', 32), 'hex'), 1, decode(repeat('00', 32), 'hex'), 'settled', 500, 0, 0, 500, now() - interval '4 hours')`,
      [o.orgId],
    );
    await save(o, { enabled: true });
    await settleDue(pool, o.scope);
    expect((await readLotteryAdmin(pool, o.scope)).draw).toMatchObject({ drawNo: 2, jackpot: 500 });
    expect((await draws(o.orgId))[1]).toMatchObject({ draw_no: 2, carry_in: 500, seed_added: 0 });
  });

  it("price change with a selling draw: the draw keeps its ticket_price", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: true, ticketPrice: 10 });
    await insertDraw(pool, o.orgId, { drawInMs: 3_600_000, ticketPrice: 10 });
    await save(o, { ticketPrice: 50 });
    await settleDue(pool, o.scope);
    expect((await draws(o.orgId))[0].ticket_price).toBe(10);
  });

  it("boundary values (price 1000, starting jackpot 100000, interval 1440 minutes) are accepted by the schema checks", async () => {
    const o = await setup();
    expect(
      await save(o, {
        enabled: false,
        ticketPrice: 1000,
        startingJackpot: 100000,
        intervalMinutes: 1440,
      }),
    ).toEqual({ ok: true });
    expect(await row(o.orgId)).toMatchObject({
      ticket_price: 1000,
      starting_jackpot: 100000,
      draw_interval_minutes: 1440,
    });
  });
});

describe("schedule anchor (db)", () => {
  it("enable sets anchor = a whole minute at or after the save, and the first draw = anchor + 90 min", async () => {
    const o = await setup();
    const t0 = Date.now();
    await save(o, { intervalMinutes: 90 });
    const r = await row(o.orgId);
    const a = (r.schedule_anchor_at as Date).getTime();
    expect(a % 60_000).toBe(0);
    expect(a).toBeGreaterThanOrEqual(t0 - 1000);
    expect(a).toBeLessThanOrEqual(Date.now() + 60_000);
    expect(r.draw_interval_minutes).toBe(90);
    await settleDue(pool, o.scope);
    expect((await dueDraws(o.orgId))[0]!.draw_at.getTime()).toBe(a + 90 * 60_000);
  });

  it("1-minute enable: first draw = anchor + 1 min, sales_close_at = draw_at - 10 s", async () => {
    const o = await setup();
    await save(o, { intervalMinutes: 1 });
    const a = ((await row(o.orgId)).schedule_anchor_at as Date).getTime();
    await settleDue(pool, o.scope);
    const [d] = await dueDraws(o.orgId);
    expect(d!.draw_at.getTime()).toBe(a + 60_000);
    expect(d!.sales_close_at.getTime()).toBe(d!.draw_at.getTime() - 10_000);
  });

  it("re-enable with a still-selling pre-switch-off draw: anchor = its draw_at, no new draw while it sells", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false });
    await insertDraw(pool, o.orgId, { drawInMs: 3_600_000 });
    const at = (await dueDraws(o.orgId))[0]!.draw_at.getTime();
    await save(o, {});
    expect(((await row(o.orgId)).schedule_anchor_at as Date).getTime()).toBe(at);
    await settleDue(pool, o.scope);
    expect(await dueDraws(o.orgId)).toHaveLength(1);
  });

  it("re-enable with a closed-but-unsettled draw: anchor = ceil(t), next draw after that draw", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { enabled: false });
    await insertDraw(pool, o.orgId, { drawInMs: 30_000, salesCloseInMs: -30_000 });
    const at = (await dueDraws(o.orgId))[0]!.draw_at.getTime();
    await save(o, {});
    const a = ((await row(o.orgId)).schedule_anchor_at as Date).getTime();
    expect(a % 60_000).toBe(0);
    expect(a).not.toBe(at);
    await settleDue(pool, o.scope);
    const ds = await dueDraws(o.orgId);
    expect(ds).toHaveLength(2);
    expect(ds[1]!.draw_at.getTime()).toBeGreaterThan(at);
  });

  it("interval change: a selling draw anchors it; without one ceil(t); while disabled the anchor is untouched", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, {
      enabled: true,
      intervalMinutes: 240,
      anchorAt: new Date("2026-01-01T00:00:00Z"),
    });
    await insertDraw(pool, o.orgId, { drawInMs: 3_600_000 });
    const at = (await dueDraws(o.orgId))[0]!.draw_at.getTime();
    await save(o, { intervalMinutes: 1 });
    expect(((await row(o.orgId)).schedule_anchor_at as Date).getTime()).toBe(at);

    const p = await setup();
    await lotterySettings(pool, p.orgId, {
      enabled: true,
      intervalMinutes: 240,
      anchorAt: new Date("2026-01-01T00:00:00Z"),
    });
    await save(p, { intervalMinutes: 1 });
    const a = ((await row(p.orgId)).schedule_anchor_at as Date).getTime();
    expect(a % 60_000).toBe(0);
    expect(a).toBeGreaterThan(new Date("2026-01-01T00:00:00Z").getTime());

    const q = await setup();
    await lotterySettings(pool, q.orgId, {
      enabled: false,
      intervalMinutes: 240,
      anchorAt: new Date("2026-01-01T00:00:00Z"),
    });
    await save(q, { enabled: false, intervalMinutes: 1 });
    expect(((await row(q.orgId)).schedule_anchor_at as Date).toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  it("saves write minutes only: hours keeps its value after saves of 90 and 360", async () => {
    const o = await setup();
    await save(o, { intervalMinutes: 90 });
    expect((await row(o.orgId)).draw_interval_hours).toBe(4);
    await save(o, { intervalMinutes: 360 });
    expect(await row(o.orgId)).toMatchObject({
      draw_interval_hours: 4,
      draw_interval_minutes: 360,
    });
  });

  it("a row at 240 min re-saved as 360 writes minutes 360 and audits intervalMinutes", async () => {
    const o = await setup();
    await lotterySettings(pool, o.orgId, { intervalMinutes: 240 });
    await save(o, { intervalMinutes: 360 });
    expect((await row(o.orgId)).draw_interval_minutes).toBe(360);
    expect((await audits(o.orgId))[0].meta.changed).toMatchObject({
      intervalMinutes: { old: 240, new: 360 },
    });
  });

  it("a no-op save changes nothing: no audit row, anchor kept", async () => {
    const o = await setup();
    await save(o, { intervalMinutes: 240 });
    const before = await row(o.orgId);
    await save(o, { intervalMinutes: 240 });
    expect(await row(o.orgId)).toEqual(before);
    expect(await audits(o.orgId)).toHaveLength(1);
  });

  it("the previous image's upsert still works on a row written by the new image", async () => {
    const o = await setup();
    await save(o, { intervalMinutes: 90 });
    await pool.query(
      `insert into lottery_settings (org_id, enabled, draw_interval_hours, ticket_price, starting_jackpot,
         show_winner_names, two_digit_prize, updated_by, updated_at)
       select o.org_id, $2, $3, $4, $5, $6, $7, $8::uuid, now()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set enabled = excluded.enabled,
         draw_interval_hours = excluded.draw_interval_hours, ticket_price = excluded.ticket_price,
         starting_jackpot = excluded.starting_jackpot, show_winner_names = excluded.show_winner_names,
         two_digit_prize = excluded.two_digit_prize,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [o.orgId, true, 2, 20, 1000, true, 100, ACTOR],
    );
    expect(await row(o.orgId)).toMatchObject({ draw_interval_hours: 2, ticket_price: 20 });
  });
});
