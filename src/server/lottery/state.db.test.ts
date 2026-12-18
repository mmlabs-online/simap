import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyDraw } from "@/lib/lottery/commit";
import { canonicalDigits, canonicalNumber } from "@/lib/lottery/match";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  buyTicket,
  enablePoints,
  insertDraw,
  lotterySettings,
  placeKiosk,
} from "@/test/db/lottery";
import { settleDue } from "./settle";
import { readLotteryState } from "./state";

// SIM-215: GET /api/lottery state against a real database. Test output never prints the drawn number or the salt.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const sub = async (memberId: string) =>
  (await pool.query("select sub from members where id = $1", [memberId])).rows[0].sub as string;
const read = async (
  o: ReturnType<typeof newOrg>,
  memberId: string | null,
  access: "member" | "super_admin" = "member",
) =>
  readLotteryState(pool, o.scope, memberId ? await sub(memberId) : "none", access, {
    settling: false,
  });
const setup = async (lottery = true) => {
  const o = newOrg();
  await enablePoints(pool, o.orgId, true);
  await lotterySettings(pool, o.orgId, { enabled: lottery });
  return o;
};

describe("readLotteryState (db)", () => {
  it("no settings row: enabled false, selling/closing null, results [], maxTicketsPerMember 500", async () => {
    const o = newOrg();
    const s = await read(o, await addMember(pool, o.orgId));
    expect(s).toMatchObject({
      enabled: false,
      pointsOn: false,
      selling: null,
      closing: null,
      results: [],
      myResults: [],
      maxTicketsPerMember: 500,
      kiosk: null,
      kioskClosed: false,
      orgId: o.orgId,
    });
  });

  it("settings.twoDigitPrize: 100 with no row, then the saved value", async () => {
    const o = newOrg();
    const m = await addMember(pool, o.orgId);
    expect((await read(o, m)).settings.twoDigitPrize).toBe(100);
    await lotterySettings(pool, o.orgId, { twoDigitPrize: 250 });
    expect((await read(o, m)).settings.twoDigitPrize).toBe(250);
  });

  it("settings has intervalMinutes and no intervalHours; a minutes row gives its minutes; a row inserted without minutes gives 240", async () => {
    const o = newOrg();
    const m = await addMember(pool, o.orgId);
    const s = (await read(o, m)).settings;
    expect(s).toMatchObject({ intervalMinutes: 240 });
    expect(s).not.toHaveProperty("intervalHours");
    await lotterySettings(pool, o.orgId, { intervalMinutes: 90 });
    expect((await read(o, m)).settings.intervalMinutes).toBe(90);
    const p = newOrg();
    await pool.query("insert into lottery_settings (org_id, enabled) values ($1, true)", [p.orgId]);
    expect((await read(p, await addMember(pool, p.orgId))).settings.intervalMinutes).toBe(240);
  });

  it("selling draw: jackpot = carry + seed + revenue, only the caller's numbers, myRemaining = 500 - count, no cap key", async () => {
    const o = await setup();
    const [a, b] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
    const d = await insertDraw(pool, o.orgId, { carryIn: 100, seedAdded: 1000 });
    await buyTicket(pool, o.orgId, a, d.id, 42);
    await buyTicket(pool, o.orgId, a, d.id, 7);
    await buyTicket(pool, o.orgId, b, d.id, 999);
    const s = await read(o, a);
    expect(s.selling).toMatchObject({
      drawNo: 1,
      jackpot: 1130,
      jackpotPending: false,
      myTickets: ["007", "042"],
      myRemaining: 498,
      ticketPrice: 10,
    });
    expect(s.selling!.commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(s.selling!.myTickets).not.toContain("999");
    expect(Object.keys(s.selling!)).not.toContain("number");
    expect(JSON.stringify(s).toLowerCase()).not.toContain("ticketcap");
    expect(s.closing).toBeNull();
  });

  it("no secret of an unsettled draw in the state JSON: no number/salt key, the stored salt hex does not occur", async () => {
    const o = await setup();
    const a = await addMember(pool, o.orgId);
    const d = await insertDraw(pool, o.orgId, { number: 321 });
    await buyTicket(pool, o.orgId, a, d.id, 5);
    const s = await read(o, a);
    const json = JSON.stringify(s);
    expect(json).not.toContain(d.saltHex);
    expect(Object.keys(s.selling!)).not.toContain("number");
    expect(Object.keys(s.selling!)).not.toContain("salt");
  });

  it("closing and selling: the closing draw is the one past its sales close; the selling one is jackpotPending", async () => {
    const o = await setup();
    await insertDraw(pool, o.orgId, { drawNo: 1, drawInMs: 30_000, salesCloseInMs: -30_000 });
    await settleDue(pool, o.scope);
    const s = await read(o, await addMember(pool, o.orgId));
    expect(s.closing).toMatchObject({ drawNo: 1, jackpotPending: false });
    expect(s.selling).toMatchObject({ drawNo: 2, jackpotPending: true });
  });

  it("results: last 10 settled draws, drawNo desc (12 settled -> 10); number/salt/commitment verify", async () => {
    const o = await setup(false);
    for (let i = 1; i <= 12; i++) {
      await insertDraw(pool, o.orgId, { drawNo: i, drawInMs: -(13 - i) * 3_600_000, number: i });
    }
    await settleDue(pool, o.scope);
    const s = await read(o, await addMember(pool, o.orgId));
    expect(s.results.map((r) => r.drawNo)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    for (const r of s.results) {
      expect(r.number).toBe(String(r.drawNo).padStart(3, "0"));
      expect(
        await verifyDraw({
          orgId: s.orgId,
          drawNo: r.drawNo,
          number: Number(r.number),
          saltHex: r.salt,
          commitmentHex: r.commitment,
        }),
      ).toBe(true);
    }
  });

  it("winners: display names while show_winner_names, null when off; never losers", async () => {
    const o = await setup();
    const [a, b] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
    await pool.query("update members set display_name = 'Winner Wendy' where id = $1", [a]);
    await pool.query("update members set display_name = 'Loser Larry' where id = $1", [b]);
    const d = await insertDraw(pool, o.orgId, { drawInMs: -600_000, number: 7 });
    await buyTicket(pool, o.orgId, a, d.id, 7);
    await buyTicket(pool, o.orgId, b, d.id, 8);
    await settleDue(pool, o.scope);
    expect((await read(o, b)).results[0]!.winners).toEqual(["Winner Wendy"]);
    await pool.query("update lottery_settings set show_winner_names = false where org_id = $1", [
      o.orgId,
    ]);
    expect((await read(o, b)).results[0]!.winners).toBeNull();
  });

  it("myResults: the caller's settled draws with tickets, won flags and prize", async () => {
    const o = await setup();
    const [a, b] = [await addMember(pool, o.orgId), await addMember(pool, o.orgId)];
    const d = await insertDraw(pool, o.orgId, { drawInMs: -600_000, number: 7, seedAdded: 90 });
    await buyTicket(pool, o.orgId, a, d.id, 7);
    await buyTicket(pool, o.orgId, a, d.id, 8);
    await buyTicket(pool, o.orgId, b, d.id, 9);
    await settleDue(pool, o.scope);
    const mine = (await read(o, a)).myResults;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      drawNo: 1,
      number: "007",
      prize: 120,
      myTickets: [
        { number: "007", won: true },
        { number: "008", won: false },
      ],
    });
    expect((await read(o, b)).myResults[0]).toMatchObject({ prize: 0 });
  });

  it("super-admin access: myTickets [], myRemaining 0, myResults []", async () => {
    const o = await setup();
    const a = await addMember(pool, o.orgId);
    const d = await insertDraw(pool, o.orgId);
    await buyTicket(pool, o.orgId, a, d.id, 5);
    const s = await read(o, null, "super_admin");
    expect(s.selling).toMatchObject({ myTickets: [], myRemaining: 0 });
    expect(s.myResults).toEqual([]);
  });

  it("kiosk: placed -> room fields; room disabled -> kiosk null, kioskClosed true; none -> null, false", async () => {
    const o = await setup();
    const m = await addMember(pool, o.orgId);
    expect(await read(o, m)).toMatchObject({ kiosk: null, kioskClosed: false });
    const room = await addRoom(pool, o.orgId, "K01");
    await placeKiosk(pool, o.orgId, room, 3, 4);
    expect((await read(o, m)).kiosk).toEqual({
      roomId: room,
      roomCode: "K01",
      roomName: "Room K01",
      tileX: 3,
      tileY: 4,
      w: 2,
      h: 1,
    });
    await pool.query(
      "update rooms set disabled_at = now(), disabled_by = gen_random_uuid() where id = $1",
      [room],
    );
    expect(await read(o, m)).toMatchObject({ kiosk: null, kioskClosed: true });
  });

  it("R6: org B's draws, tickets, settings and kiosk never appear in org A's state", async () => {
    const A = await setup(false);
    const B = await setup();
    const b = await addMember(pool, B.orgId);
    const d = await insertDraw(pool, B.orgId, { drawInMs: -600_000 });
    await buyTicket(pool, B.orgId, b, d.id, 5);
    await insertDraw(pool, B.orgId, { drawNo: 2 });
    await placeKiosk(pool, B.orgId, await addRoom(pool, B.orgId, "B01"));
    await settleDue(pool, B.scope);
    const s = await read(A, await addMember(pool, A.orgId));
    expect(s).toMatchObject({
      enabled: false,
      selling: null,
      closing: null,
      results: [],
      kiosk: null,
    });
  });

  it("myRemaining follows the match rule: 80 minus held on any_order, 500 on exact", async () => {
    const o = await setup();
    const a = await addMember(pool, o.orgId);
    const any = await insertDraw(pool, o.orgId, { drawNo: 1, matchRule: "any_order" });
    const ex = await insertDraw(pool, o.orgId, { drawNo: 2, drawInMs: 7_200_000 });
    await buyTicket(pool, o.orgId, a, any.id, 158, 10, "158");
    await buyTicket(pool, o.orgId, a, ex.id, 158);
    const s = await read(o, a);
    expect(s.selling).toMatchObject({ drawNo: 1, myRemaining: 79 });
    expect(s.closing).toMatchObject({ drawNo: 2, myRemaining: 499 });
  });
});

describe("any-order results (db)", () => {
  const buyAny = (orgId: string, m: string, drawId: string, n: number) =>
    buyTicket(pool, orgId, m, drawId, canonicalNumber(n), 10, canonicalDigits(n));

  it("an unsettled draw carries matchRule and twoDigitPrize", async () => {
    const o = await setup();
    await insertDraw(pool, o.orgId, { matchRule: "any_order", twoDigitPrize: 250 });
    const s = await read(o, await addMember(pool, o.orgId));
    expect(s.selling).toMatchObject({ matchRule: "any_order", twoDigitPrize: 250 });
  });

  it('any_order ticket stored as 581 reads "581" in myTickets and in my results', async () => {
    const o = await setup();
    const a = await addMember(pool, o.orgId);
    const d = await insertDraw(pool, o.orgId, {
      drawInMs: -600_000,
      number: 158,
      seedAdded: 90,
      matchRule: "any_order",
      twoDigitPrize: 100,
    });
    await buyTicket(pool, o.orgId, a, d.id, 581, 10, "158");
    await settleDue(pool, o.scope);
    const s = await read(o, a);
    expect(s.myResults[0]!.myTickets).toEqual([
      { number: "581", won: true, result: "won", digitsMatched: 3 },
    ]);
  });

  it("a won_2-only member is not in winners; twoDigitTicketCount is a count; myResults prize = share + 2-digit part", async () => {
    const o = await setup();
    const [a, b, c] = [
      await addMember(pool, o.orgId),
      await addMember(pool, o.orgId),
      await addMember(pool, o.orgId),
    ];
    await pool.query("update members set display_name = 'Jackpot Jane' where id = $1", [a]);
    await pool.query("update members set display_name = 'Pair Pat' where id = $1", [b]);
    const d = await insertDraw(pool, o.orgId, {
      drawInMs: -600_000,
      number: 158,
      seedAdded: 90,
      matchRule: "any_order",
      twoDigitPrize: 100,
    });
    for (const n of [158, 159, 501]) await buyAny(o.orgId, a, d.id, n);
    await buyAny(o.orgId, b, d.id, 258);
    await buyAny(o.orgId, c, d.id, 999);
    await settleDue(pool, o.scope);
    const s = await read(o, a);
    expect(s.results[0]).toMatchObject({
      matchRule: "any_order",
      twoDigitPrize: 100,
      twoDigitTicketCount: 3,
      winningTicketCount: 1,
    });
    expect(s.results[0]!.winners).toEqual(["Jackpot Jane"]);
    expect(JSON.stringify(s)).not.toContain("Pair Pat");
    const mine = s.myResults[0]!;
    expect(mine).toMatchObject({ prize: 140 + 200, jackpotShare: 140, twoDigitCount: 2 });
    expect(mine.myTickets).toEqual([
      { number: "015", won: false, result: "won_2", digitsMatched: 2 },
      { number: "158", won: true, result: "won", digitsMatched: 3 },
      { number: "159", won: false, result: "won_2", digitsMatched: 2 },
    ]);
    expect((await read(o, b)).myResults[0]).toMatchObject({ prize: 100, jackpotShare: 0 });
    expect((await read(o, c)).myResults[0]).toMatchObject({ prize: 0 });
  });
});
