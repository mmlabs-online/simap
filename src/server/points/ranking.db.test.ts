import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AnyRankingBoard } from "@/lib/points/ranking";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { readMemberBalance } from "./balance";
import { setEarnersHidden } from "./earners-hidden";
import { readMemberPoints } from "./history";
import { EARNERS_SQL, EVENT_EARNERS_SQL, readRanking, RICHEST_SQL, SPENDERS_SQL } from "./ranking";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

// Thursday; the week is Mon 2026-12-14 00:00 UTC+7 (2026-12-13T17:00Z) to Mon 2026-12-21 00:00 UTC+7.
const NOW = new Date("2026-12-17T05:00:00Z");
const IN_WEEK = "2026-12-16T03:00:00Z";
const WEEK_START_Z = "2026-12-13T17:00:00Z";
const WEEK_END_Z = "2026-12-20T17:00:00Z";

// After the event start (2026-12-24 00:00 UTC+7).
const IN_EVENT = "2026-12-25T03:00:00Z";
const isEvent = (board: AnyRankingBoard) => board === "eventRichest" || board === "eventEarners";

const setup = async (enabled = true, event = false) => {
  const { orgId, scope } = newOrg();
  await pool.query(
    "insert into points_settings (org_id, enabled, event_ranking_on) values ($1, $2, $3)",
    [orgId, enabled, event],
  );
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
      o.at ?? IN_WEEK,
    ],
  );
  return r.rows[0].id;
}

const kudos = (orgId: string, memberId: string, n: number, o: Parameters<typeof earn>[3] = {}) =>
  earn(orgId, memberId, n, { ...o, source: "kudos" });

/** Gives `n` points on a board: a balance grant, an earned grant this week, a spend this week, or an event row. */
const give = (board: AnyRankingBoard, orgId: string, memberId: string, n: number) =>
  board === "spenders"
    ? earn(orgId, memberId, -n, { source: "purchase" })
    : board === "earners"
      ? kudos(orgId, memberId, n)
      : board === "eventEarners"
        ? kudos(orgId, memberId, n, { at: IN_EVENT })
        : earn(orgId, memberId, n, board === "eventRichest" ? { at: IN_EVENT } : {});

const names = (v: { items: { displayName: string }[] }) => v.items.map((i) => i.displayName);

const read = async (
  s: { scope: Parameters<typeof readRanking>[1] },
  m: { sub: string },
  board: AnyRankingBoard,
  access: "member" | "super_admin" = "member",
) => {
  const r = await readRanking(pool, s.scope, m.sub, access, board, NOW);
  if (!r.ok) throw new Error("points off");
  return r.value;
};

describe.each(["richest", "earners", "spenders", "eventRichest", "eventEarners"] as const)(
  "%s board (db)",
  (board) => {
    const on = () => setup(true, isEvent(board));

    it("points off: 409 points_off before any read", async () => {
      const s = await setup(false, isEvent(board));
      const m = await member(s.orgId, "A");
      await give(board, s.orgId, m.id, 5);
      const r = await readRanking(pool, s.scope, m.sub, "member", board, NOW);
      expect(r).toEqual({ ok: false, status: 409, code: "points_off" });
    });

    it("Admins are not listed; an Admin viewer gets no own row (D187)", async () => {
      const s = await on();
      const boss = await member(s.orgId, "Boss");
      const mgr = await member(s.orgId, "Mgr");
      const usr = await member(s.orgId, "Usr");
      await give(board, s.orgId, boss.id, 90);
      await give(board, s.orgId, mgr.id, 20);
      await give(board, s.orgId, usr.id, 10);
      await pool.query("update members set tier = 'admin' where id = $1", [boss.id]);
      await pool.query("update members set tier = 'manager' where id = $1", [mgr.id]);
      const v = await read(s, usr, board);
      expect(names(v)).toEqual(["Mgr", "Usr"]);
      expect(v.own).toEqual({ rank: 2, points: 10 });
      const asAdmin = await read(s, boss, board);
      expect(names(asAdmin)).toEqual(["Mgr", "Usr"]);
      expect(asAdmin.own).toBeNull();
    });

    it("super-admin viewer: list returned, own null", async () => {
      const s = await on();
      const a = await member(s.orgId, "A");
      await give(board, s.orgId, a.id, 5);
      const v = await read(s, { sub: randomUUID() }, board, "super_admin");
      expect(names(v)).toEqual(["A"]);
      expect(v.own).toBeNull();
    });

    it("deactivated, left and removal-pending members are excluded and do not shift ranks", async () => {
      const s = await on();
      const dead = await member(s.orgId, "Dead");
      const left = await member(s.orgId, "Left");
      const pend = await member(s.orgId, "Pending");
      const ok = await member(s.orgId, "Ok");
      for (const m of [dead, left, pend]) await give(board, s.orgId, m.id, 500);
      await give(board, s.orgId, ok.id, 5);
      await pool.query("update members set status = 'deactivated' where id = $1", [dead.id]);
      await pool.query("update members set left_org_at = now() where id = $1", [left.id]);
      await pool.query("update members set removal_requested_at = now() where id = $1", [pend.id]);
      const v = await read(s, ok, board);
      expect(names(v)).toEqual(["Ok"]);
      expect(v.own).toEqual({ rank: 1, points: 5 });
    });

    it("own rank outside the top 10 (12 members)", async () => {
      const s = await on();
      let me: { id: string; sub: string } | null = null;
      for (let i = 0; i < 12; i++) {
        const m = await member(s.orgId, `M${String(i).padStart(2, "0")}`);
        await give(board, s.orgId, m.id, 100 - i);
        if (i === 11) me = m;
      }
      const v = await read(s, me!, board);
      expect(v.items).toHaveLength(10);
      expect(v.items.some((i) => i.isMe)).toBe(false);
      expect(v.own).toEqual({ rank: 12, points: 89 });
    });

    it("ties share a rank ordered by folded display name (Ánh before Hà)", async () => {
      const s = await on();
      const hs = await member(s.orgId, "Hà");
      const an = await member(s.orgId, "Ánh");
      const top = await member(s.orgId, "Zed");
      const low = await member(s.orgId, "Low");
      await give(board, s.orgId, top.id, 20);
      await give(board, s.orgId, hs.id, 10);
      await give(board, s.orgId, an.id, 10);
      await give(board, s.orgId, low.id, 4);
      const v = await read(s, low, board);
      expect(names(v)).toEqual(["Zed", "Ánh", "Hà", "Low"]);
      expect(v.items.map((i) => i.rank)).toEqual([1, 2, 2, 4]);
    });

    it("an item carries the member's photo state (D227)", async () => {
      const s = await on();
      const a = await member(s.orgId, "A");
      await pool.query(
        "update members set photo_drive_file_id = 'abcdefghij12', photo_version = 3 where id = $1",
        [a.id],
      );
      await give(board, s.orgId, a.id, 5);
      const v = await read(s, a, board);
      expect(v.items[0]).toMatchObject({ memberId: a.id, hasPhoto: true, photoVersion: 3 });
    });

    it("another org's rows never appear", async () => {
      const a = await on();
      const b = await on();
      const ma = await member(a.orgId, "Alpha");
      const mb = await member(b.orgId, "Bravo");
      await give(board, a.orgId, ma.id, 5);
      await give(board, b.orgId, mb.id, 500);
      const v = await read(a, ma, board);
      expect(names(v)).toEqual(["Alpha"]);
      expect(v.items[0].rank).toBe(1);
    });

    it("an item carries only the DTO keys", async () => {
      const s = await on();
      const a = await member(s.orgId, "A");
      await give(board, s.orgId, a.id, 5);
      const v = await read(s, a, board);
      expect(Object.keys(v.items[0]).sort()).toEqual([
        "character",
        "displayName",
        "hasPhoto",
        "isMe",
        "memberId",
        "photoVersion",
        "points",
        "rank",
      ]);
      // D227: the member id and photo state are for the photo fetch; no email, sub or timestamp.
      expect(v.items[0]).toMatchObject({ memberId: a.id, hasPhoto: false, photoVersion: 0 });
      expect(v.board).toBe(board);
    });
  },
);

describe("earners board (db)", () => {
  it("weekStart is 2026-12-14", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    expect((await read(s, a, "earners")).weekStart).toBe("2026-12-14");
  });

  it("week edges: Sunday 23:59 UTC+7 before the week excluded; Monday 00:00 included; next Monday 00:00 excluded", async () => {
    const s = await setup();
    const before = await member(s.orgId, "Before");
    const start = await member(s.orgId, "Start");
    const next = await member(s.orgId, "Next");
    await kudos(s.orgId, before.id, 5, { at: "2026-12-13T16:59:00Z" });
    await kudos(s.orgId, start.id, 6, { at: WEEK_START_Z });
    await kudos(s.orgId, next.id, 7, { at: WEEK_END_Z });
    expect(names(await read(s, start, "earners"))).toEqual(["Start"]);
  });

  it("a reversal made this week of a last-week row does not lower this week; a later reversal of this week's row nets into this week; net 0 is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    const lastWeek = await kudos(s.orgId, a.id, 20, { at: "2026-12-10T03:00:00Z" });
    await earn(s.orgId, a.id, -20, { source: "reversal", reverses: lastWeek });
    await kudos(s.orgId, a.id, 7);
    const thisWeek = await kudos(s.orgId, b.id, 20);
    await earn(s.orgId, b.id, -20, {
      source: "reversal",
      reverses: thisWeek,
      at: "2026-12-22T03:00:00Z",
    });
    const v = await read(s, a, "earners");
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({ displayName: "A", points: 7 });
    expect(v.own).toEqual({ rank: 1, points: 7 });
    expect((await read(s, b, "earners")).own).toEqual({ rank: null, points: 0 });
  });

  it("only kudos and gift_received rows count: checkin, mission, grant, profile, device, spends, refunds and lottery rows do not", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const noise = await member(s.orgId, "Noise");
    for (const source of [
      "checkin_early",
      "device_return_on_time",
      "profile_complete",
      "mission",
      "grant",
    ]) {
      await earn(s.orgId, noise.id, 50, { source });
    }
    await earn(s.orgId, noise.id, -40, { source: "purchase" });
    await earn(s.orgId, noise.id, 3, { source: "music_refund" });
    await earn(s.orgId, noise.id, 25, { source: "lottery_prize" });
    await earn(s.orgId, noise.id, -9, { source: "gift_sent" });
    await kudos(s.orgId, a.id, 5);
    await kudos(s.orgId, a.id, 2);
    const v = await read(s, noise, "earners");
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({ displayName: "A", points: 7 });
    expect(v.own).toEqual({ rank: null, points: 0 });
  });

  it("a reversal of a kudos row subtracts; a reversal of a non-kudos row does not count", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    const k = await kudos(s.orgId, a.id, 10);
    await kudos(s.orgId, a.id, 6);
    await earn(s.orgId, a.id, -10, { source: "reversal", reverses: k });
    const g = await earn(s.orgId, b.id, 10);
    await kudos(s.orgId, b.id, 3);
    await earn(s.orgId, b.id, -10, { source: "reversal", reverses: g });
    const v = await read(s, a, "earners");
    expect(v.items.map((i) => [i.displayName, i.points])).toEqual(
      [
        ["B", 3],
        ["A", 6],
      ].sort((x, y) => (y[1] as number) - (x[1] as number)),
    );
  });

  it("week spanning two months (NOW 2026-12-01): a row on 2026-11-30 UTC+7 counts with December rows", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    // Tue 2026-12-01 05:00Z; the week is Mon 2026-11-30 .. Sun 2026-12-06.
    const now = new Date("2026-12-01T05:00:00Z");
    await kudos(s.orgId, a.id, 4, { at: "2026-11-30T02:00:00Z" });
    await kudos(s.orgId, a.id, 6, { at: "2026-12-01T02:00:00Z" });
    await kudos(s.orgId, a.id, 50, { at: "2026-11-29T16:00:00Z" });
    const r = await readRanking(pool, s.scope, a.sub, "member", "earners", now);
    expect(r.ok && r.value.items[0].points).toBe(10);
    expect(r.ok && r.value.weekStart).toBe("2026-11-30");
  });

  it("a 2147483647 grant plus another earned row is clamped and the read succeeds", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await kudos(s.orgId, a.id, 2147483647);
    await kudos(s.orgId, a.id, 5);
    expect((await read(s, a, "earners")).items[0].points).toBe(2147483647);
  });
});

describe("cookie gifts on the boards (db, PTS-16)", () => {
  it("earners: gift_received rows count with kudos; gift_sent does not; a reversal of a gift_received subtracts", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 10, { source: "gift_received" });
    await kudos(s.orgId, a.id, 5);
    await earn(s.orgId, a.id, -50, { source: "gift_sent" });
    const g = await earn(s.orgId, b.id, 8, { source: "gift_received" });
    await earn(s.orgId, b.id, -8, { source: "reversal", reverses: g });
    const v = await read(s, a, "earners");
    expect(v.items.map((i) => [i.displayName, i.points])).toEqual([["A", 15]]);
  });

  it("spenders: gift_sent counts as a spend", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, -12, { source: "gift_sent" });
    const v = await read(s, a, "spenders");
    expect(v.items.map((i) => [i.displayName, i.points])).toEqual([["A", 12]]);
  });

  it("richest: both balances change", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 30);
    await earn(s.orgId, a.id, -10, { source: "gift_sent" });
    await earn(s.orgId, b.id, 10, { source: "gift_received" });
    const v = await read(s, a, "richest");
    expect(v.items.map((i) => [i.displayName, i.points])).toEqual([
      ["A", 20],
      ["B", 10],
    ]);
  });
});

describe("pet battle rows on the boards (db, GAM-12)", () => {
  it("richest includes them; earners and spenders do not count them", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, -10, { source: "battle_stake" });
    await earn(s.orgId, a.id, 20, { source: "battle_payout" });
    await earn(s.orgId, b.id, 5, { source: "battle_refund" });
    await earn(s.orgId, b.id, -3, { source: "battle_stake" });
    await earn(s.orgId, b.id, -4, { source: "purchase" });
    await earn(s.orgId, b.id, 30);
    const richest = await read(s, a, "richest");
    expect(richest.items.map((i) => [i.displayName, i.points])).toEqual([
      ["B", 28],
      ["A", 10],
    ]);
    expect((await read(s, a, "earners")).items).toEqual([]);
    const spenders = await read(s, a, "spenders");
    expect(spenders.items.map((i) => [i.displayName, i.points])).toEqual([["B", 4]]);
  });
});

describe("xì dách rows on the boards (db, GAM-17)", () => {
  it("richest includes them; earners, event earners and spenders do not count them", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, -10, { source: "xidach_hold" });
    await earn(s.orgId, a.id, 25, { source: "xidach_return" });
    await earn(s.orgId, b.id, -3, { source: "xidach_hold" });
    await earn(s.orgId, b.id, -4, { source: "purchase" });
    await earn(s.orgId, b.id, 30);
    const richest = await read(s, a, "richest");
    expect(richest.items.map((i) => [i.displayName, i.points])).toEqual([
      ["B", 23],
      ["A", 15],
    ]);
    expect((await read(s, a, "earners")).items).toEqual([]);
    const spenders = await read(s, a, "spenders");
    expect(spenders.items.map((i) => [i.displayName, i.points])).toEqual([["B", 4]]);

    const e = await setup(true, true);
    const c = await member(e.orgId, "C");
    await earn(e.orgId, c.id, 100, { at: IN_EVENT });
    await earn(e.orgId, c.id, -10, { source: "xidach_hold", at: IN_EVENT });
    await earn(e.orgId, c.id, 25, { source: "xidach_return", at: IN_EVENT });
    expect((await read(e, c, "eventRichest")).items.map((i) => [i.displayName, i.points])).toEqual([
      ["C", 115],
    ]);
    expect((await read(e, c, "eventEarners")).items).toEqual([]);
  });
});

describe("tug-of-war rows on the boards (db, GAM-22)", () => {
  it("richest includes both; spenders counts the fee without the reward; earners do not count them", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 60);
    await earn(s.orgId, a.id, -50, { source: "tug_play" });
    await earn(s.orgId, a.id, 100, { source: "tug_reward" });
    const points = async (v: typeof s, board: Parameters<typeof read>[2], me = a) =>
      (await read(v, me, board)).items.map((i) => [i.displayName, i.points]);
    expect(await points(s, "richest")).toEqual([["A", 110]]);
    expect(await points(s, "spenders")).toEqual([["A", 50]]);
    expect(await points(s, "earners")).toEqual([]);

    const e = await setup(true, true);
    const c = await member(e.orgId, "C");
    await earn(e.orgId, c.id, -50, { source: "tug_play", at: IN_EVENT });
    await earn(e.orgId, c.id, 100, { source: "tug_reward", at: IN_EVENT });
    expect(await points(e, "eventRichest", c)).toEqual([["C", 50]]);
    expect(await points(e, "eventEarners", c)).toEqual([]);
  });
});

describe("spenders board (db)", () => {
  it("purchase and music/lottery spends are summed as positive; music_refund this week is subtracted; lottery_prize and grants are ignored", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, -10, { source: "purchase" });
    await earn(s.orgId, a.id, -2, { source: "music_upload" });
    await earn(s.orgId, a.id, -1, { source: "music_queue" });
    await earn(s.orgId, a.id, -1, { source: "music_skip" });
    await earn(s.orgId, a.id, -3, { source: "lottery_ticket" });
    await earn(s.orgId, a.id, 4, { source: "music_refund" });
    await earn(s.orgId, a.id, 50, { source: "lottery_prize" });
    await earn(s.orgId, a.id, 99);
    const v = await read(s, a, "spenders");
    expect(v.items[0]).toMatchObject({ points: 13, rank: 1, isMe: true });
    expect(v.weekStart).toBe("2026-12-14");
  });

  it("spend plus an equal refund (net 0) is not listed; a refund of a last-week spend (net < 0) is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, -5, { source: "music_queue" });
    await earn(s.orgId, a.id, 5, { source: "music_refund" });
    await earn(s.orgId, b.id, -5, { source: "music_queue", at: "2026-12-10T03:00:00Z" });
    await earn(s.orgId, b.id, 5, { source: "music_refund" });
    const v = await read(s, b, "spenders");
    expect(v.items).toEqual([]);
    expect(v.own).toEqual({ rank: null, points: 0 });
    expect((await read(s, a, "spenders")).own).toEqual({ rank: null, points: 0 });
  });

  it("week edges for a spend: Sunday 23:59 before excluded, Monday 00:00 included, next Monday 00:00 excluded", async () => {
    const s = await setup();
    const before = await member(s.orgId, "Before");
    const start = await member(s.orgId, "Start");
    const next = await member(s.orgId, "Next");
    await earn(s.orgId, before.id, -5, { source: "purchase", at: "2026-12-13T16:59:00Z" });
    await earn(s.orgId, start.id, -6, { source: "purchase", at: WEEK_START_Z });
    await earn(s.orgId, next.id, -7, { source: "purchase", at: WEEK_END_Z });
    expect(names(await read(s, start, "spenders"))).toEqual(["Start"]);
  });
});

describe("richest board (db)", () => {
  it("points equal readMemberBalance().spend for every listed member; weekStart is null", async () => {
    const s = await setup();
    const ms = [await member(s.orgId, "A"), await member(s.orgId, "B"), await member(s.orgId, "C")];
    for (const [i, m] of ms.entries()) {
      const g = await earn(s.orgId, m.id, 100 + i);
      await earn(s.orgId, m.id, -(10 + i), { source: "purchase" });
      await earn(s.orgId, m.id, 5, { source: "lottery_prize" });
      await earn(s.orgId, m.id, 2, { source: "music_refund" });
      if (i === 0) {
        await earn(s.orgId, m.id, -100, { source: "reversal", reverses: g });
        await earn(s.orgId, m.id, 50);
      }
    }
    const v = await read(s, ms[1], "richest");
    expect(v.weekStart).toBeNull();
    expect(v.items).toHaveLength(3);
    for (const m of ms) {
      const bal = await readMemberBalance(pool, s.scope, m.id, NOW);
      const name = (await pool.query("select display_name from members where id = $1", [m.id]))
        .rows[0].display_name;
      expect(v.items.find((i) => i.displayName === name)?.points).toBe(bal.spend);
    }
  });

  it("a 2147483647 grant plus another row is clamped and the read succeeds", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 2147483647);
    await earn(s.orgId, a.id, 5);
    await earn(s.orgId, b.id, 7);
    const v = await read(s, b, "richest");
    expect(names(v)).toEqual(["A", "B"]);
    expect(v.items[0].points).toBe(2147483647);
  });

  it("balance 0 or less is not listed", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 10);
    await earn(s.orgId, a.id, -10, { source: "purchase" });
    await earn(s.orgId, b.id, 1);
    const v = await read(s, a, "richest");
    expect(names(v)).toEqual(["B"]);
    expect(v.own).toEqual({ rank: null, points: 0 });
  });

  it("rows older than the week still count (balance is all time)", async () => {
    const s = await setup();
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 9, { at: "2026-01-05T03:00:00Z" });
    expect((await read(s, a, "richest")).items[0].points).toBe(9);
  });
});

describe("event boards (db, D241, D252)", () => {
  const BOARDS = ["eventRichest", "eventEarners"] as const;
  const points = async (
    s: Parameters<typeof read>[0],
    m: { sub: string },
    board: AnyRankingBoard,
  ) => (await read(s, m, board)).items.map((i) => [i.displayName, i.points]);

  it("switch off: 409 not_allowed; points off gives points_off even with the switch on", async () => {
    const off = await setup();
    const pointsOff = await setup(false, true);
    for (const board of BOARDS) {
      expect(await readRanking(pool, off.scope, randomUUID(), "member", board, NOW)).toEqual({
        ok: false,
        status: 409,
        code: "not_allowed",
      });
      expect(await readRanking(pool, pointsOff.scope, randomUUID(), "member", board, NOW)).toEqual({
        ok: false,
        status: 409,
        code: "points_off",
      });
    }
  });

  it("switch on: the three normal boards still return their usual rows", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 9);
    await kudos(s.orgId, a.id, 5);
    await earn(s.orgId, a.id, -2, { source: "purchase" });
    expect(await points(s, a, "richest")).toEqual([["A", 12]]);
    expect(await points(s, a, "earners")).toEqual([["A", 5]]);
    expect(await points(s, a, "spenders")).toEqual([["A", 2]]);
  });

  it("eventEarners starts at 2026-12-24 00:00 UTC+7; eventRichest has no start", async () => {
    const s = await setup(true, true);
    const before = await member(s.orgId, "Before");
    const start = await member(s.orgId, "Start");
    await kudos(s.orgId, before.id, 5, { at: "2026-12-23T16:59:59.999Z" });
    await kudos(s.orgId, start.id, 6, { at: "2026-12-23T17:00:00Z" });
    expect(await points(s, start, "eventEarners")).toEqual([["Start", 6]]);
    // Top đại gia is the balance (D252): cookies from before the start count.
    expect(await points(s, start, "eventRichest")).toEqual([
      ["Start", 6],
      ["Before", 5],
    ]);
  });

  it("no weekly reset and no end: later rows add up; weekStart is null", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    await kudos(s.orgId, a.id, 4, { at: IN_EVENT });
    await kudos(s.orgId, a.id, 6, { at: "2027-02-10T03:00:00Z" });
    for (const board of BOARDS) {
      expect(await points(s, a, board)).toEqual([["A", 10]]);
      expect((await read(s, a, board)).weekStart).toBeNull();
    }
  });

  it("a reversal counts at the time of the row it reverses; net 0 is not listed", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    const old = await kudos(s.orgId, a.id, 20, { at: "2026-12-20T03:00:00Z" });
    await kudos(s.orgId, a.id, 7, { at: IN_EVENT });
    await earn(s.orgId, a.id, -20, { source: "reversal", reverses: old, at: IN_EVENT });
    const mine = await kudos(s.orgId, b.id, 20, { at: IN_EVENT });
    await earn(s.orgId, b.id, -20, { source: "reversal", reverses: mine, at: IN_EVENT });
    for (const board of BOARDS) {
      expect(await points(s, a, board)).toEqual([["A", 7]]);
      expect((await read(s, b, board)).own).toEqual({ rank: null, points: 0 });
    }
  });

  it("eventRichest is the member's own balance and equals the normal richest board, with or without spends", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    const old = await member(s.orgId, "Old");
    const broke = await member(s.orgId, "Broke");
    await earn(s.orgId, old.id, 500);
    await earn(s.orgId, a.id, 300, { at: IN_EVENT });
    await earn(s.orgId, a.id, -200, { source: "purchase", at: IN_EVENT });
    await earn(s.orgId, broke.id, 5, { at: IN_EVENT });
    await earn(s.orgId, broke.id, -5, { source: "purchase", at: IN_EVENT });
    const got = await points(s, a, "eventRichest");
    expect(got).toEqual([
      ["Old", 500],
      ["A", 100],
    ]);
    expect(got).toEqual(await points(s, a, "richest"));
    expect((await readMemberBalance(pool, s.scope, a.id, NOW)).spend).toBe(100);
    expect((await read(s, broke, "eventRichest")).own).toEqual({ rank: null, points: 0 });
  });

  it("every earning source is in the balance; eventEarners counts only kudos and gift_received", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    for (const source of [
      "checkin",
      "checkin_early",
      "device_return_on_time",
      "profile_complete",
      "mission",
      "kudos",
      "grant",
      "gift_received",
    ]) {
      await earn(s.orgId, a.id, 1, { source, at: IN_EVENT });
    }
    expect(await points(s, a, "eventRichest")).toEqual([["A", 8]]);
    expect(await points(s, a, "eventEarners")).toEqual([["A", 2]]);
  });

  it("eventRichest: spends, refunds, SiLoteri and pet battle rows change the balance; eventEarners counts none", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    const b = await member(s.orgId, "B");
    await earn(s.orgId, a.id, 100, { at: IN_EVENT });
    for (const [source, amount] of [
      ["purchase", -10],
      ["music_upload", -2],
      ["music_queue", -1],
      ["music_skip", -1],
      ["music_refund", 1],
      ["lottery_ticket", -3],
      ["lottery_prize", 25],
      ["gift_sent", -9],
      ["battle_stake", -5],
      ["battle_payout", 10],
      ["battle_refund", 5],
    ] as const) {
      await earn(s.orgId, a.id, amount, { source, at: IN_EVENT });
    }
    await earn(s.orgId, b.id, 25, { source: "lottery_prize", at: IN_EVENT });
    await earn(s.orgId, b.id, 10, { source: "battle_payout", at: IN_EVENT });
    expect(await points(s, a, "eventRichest")).toEqual([
      ["A", 110],
      ["B", 35],
    ]);
    expect(await points(s, a, "eventEarners")).toEqual([]);
  });

  it("a 2147483647 grant plus another row is clamped", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    await earn(s.orgId, a.id, 2147483647, { at: IN_EVENT });
    await earn(s.orgId, a.id, 5, { at: IN_EVENT });
    expect(await points(s, a, "eventRichest")).toEqual([["A", 2147483647]]);
  });
});

describe("a member left out of Top Hoa Hậu (db, D253)", () => {
  const ADMIN = randomUUID();
  const audits = async (orgId: string) =>
    (
      await pool.query(
        "select actor_sub, entity, entity_id, meta from audit_log where org_id = $1 and action = 'points.earners_hidden' order by created_at",
        [orgId],
      )
    ).rows;
  const three = async () => {
    const s = await setup(true, true);
    const top = await member(s.orgId, "Top");
    const mid = await member(s.orgId, "Mid");
    const low = await member(s.orgId, "Low");
    for (const [m, n] of [
      [top, 30],
      [mid, 20],
      [low, 10],
    ] as const) {
      await kudos(s.orgId, m.id, n);
      await kudos(s.orgId, m.id, n, { at: IN_EVENT });
      await earn(s.orgId, m.id, -1, { source: "purchase" });
    }
    return { s, top, mid, low };
  };

  it("is on neither board, ranks close up, the own row is not ranked; clearing lists them again; other boards and the balance do not change", async () => {
    const { s, top, mid } = await three();
    const others = ["richest", "spenders", "eventRichest"] as const;
    const snapshot = () => Promise.all(others.map((b) => read(s, top, b)));
    const before = await snapshot();
    const balance = await readMemberBalance(pool, s.scope, top.id, NOW);
    expect(await setEarnersHidden(pool, s.scope, ADMIN, top.id, true)).toEqual({
      ok: true,
      earnersHidden: true,
    });
    for (const b of ["earners", "eventEarners"] as const) {
      const v = await read(s, top, b);
      expect(v.items.map((i) => [i.rank, i.displayName])).toEqual([
        [1, "Mid"],
        [2, "Low"],
      ]);
      expect(v.own).toEqual({ rank: null, points: 0 });
      expect((await read(s, mid, b)).own?.rank).toBe(1);
    }
    expect(await snapshot()).toEqual(before);
    expect(await readMemberBalance(pool, s.scope, top.id, NOW)).toEqual(balance);
    await setEarnersHidden(pool, s.scope, ADMIN, top.id, false);
    for (const b of ["earners", "eventEarners"] as const) {
      expect(names(await read(s, top, b))).toEqual(["Top", "Mid", "Low"]);
    }
  });

  it("one audit row per change, none for the same value; the Admin read returns the mark", async () => {
    const { s, top } = await three();
    await setEarnersHidden(pool, s.scope, ADMIN, top.id, false);
    expect(await audits(s.orgId)).toEqual([]);
    await setEarnersHidden(pool, s.scope, ADMIN, top.id, true);
    await setEarnersHidden(pool, s.scope, ADMIN, top.id, true);
    expect(await audits(s.orgId)).toEqual([
      { actor_sub: ADMIN, entity: "member", entity_id: top.id, meta: { from: false, to: true } },
    ]);
    expect(await readMemberPoints(pool, s.scope, top.id)).toMatchObject({
      ok: true,
      value: { earnersHidden: true },
    });
  });

  it("R6: another org's Admin gets 404 and changes nothing; points off gives 409", async () => {
    const { s, top } = await three();
    const other = await setup();
    expect(await setEarnersHidden(pool, other.scope, ADMIN, top.id, true)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(names(await read(s, top, "earners"))).toContain("Top");
    expect(await audits(other.orgId)).toEqual([]);
    const off = await setup(false);
    const m = await member(off.orgId, "Off");
    expect(await setEarnersHidden(pool, off.scope, ADMIN, m.id, true)).toEqual({
      ok: false,
      status: 409,
      code: "points_off",
    });
  });
});

describe("event hold rows on the boards (db, D242)", () => {
  it("a hold and a return change no board that counts received or spent cookies; both richest boards drop the member and list them again", async () => {
    const s = await setup(true, true);
    const a = await member(s.orgId, "A");
    await kudos(s.orgId, a.id, 9);
    await kudos(s.orgId, a.id, 4, { at: IN_EVENT });
    await earn(s.orgId, a.id, -2, { source: "purchase" });
    const boards = ["earners", "spenders", "eventEarners"] as const;
    const snapshot = () => Promise.all(boards.map(async (b) => (await read(s, a, b)).items));
    const before = await snapshot();
    const richest = (await read(s, a, "richest")).items;
    expect(richest.map((i) => i.points)).toEqual([11]);

    for (const at of [IN_WEEK, IN_EVENT]) {
      await earn(s.orgId, a.id, -11, { source: "event_hold", at });
    }
    // Two holds' worth of rows in both windows; the balance is below zero and no board moves.
    expect(await snapshot()).toEqual(before);
    for (const b of ["richest", "eventRichest"] as const)
      expect((await read(s, a, b)).items).toEqual([]);

    for (const at of [IN_WEEK, IN_EVENT]) {
      await earn(s.orgId, a.id, 11, { source: "event_return", at });
    }
    expect(await snapshot()).toEqual(before);
    for (const b of ["richest", "eventRichest"] as const)
      expect((await read(s, a, b)).items).toEqual(richest);
  });
});

describe("EXPLAIN (db)", () => {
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
    Alias?: string;
    "Index Name"?: string;
    Plans?: PlanNode[];
  };

  // Index names used anywhere under a points_ledger scan of the given alias (bitmap index scans are children of it).
  function ledgerIndexNames(node: PlanNode, alias: string | null, inLedger = false): string[] {
    const here =
      inLedger ||
      (node["Relation Name"] === "points_ledger" && (alias === null || node.Alias === alias));
    const own = here && node["Index Name"] ? [node["Index Name"]] : [];
    return [...own, ...(node.Plans ?? []).flatMap((c) => ledgerIndexNames(c, alias, here))];
  }

  const EARNERS_PARAMS = (orgId: string) => [
    orgId,
    "2026-12-14T00:00:00+07:00",
    "2026-12-21T00:00:00+07:00",
    "2026-12-01",
    "2026-12-01",
  ];

  // Drops the competing indexes and the constraint-backed org_id indexes inside a transaction that
  // is always rolled back, so the target is the only usable access path and the plan does not
  // depend on table statistics (BUG-031). With no drops it only turns seq scans off.
  async function explain(
    sql: string,
    params: unknown[],
    alias: string | null,
    dropIndexes: string[] | null,
  ): Promise<string[]> {
    const c = await pool.connect();
    let broken: Error | undefined;
    try {
      await c.query("begin");
      await c.query("set local lock_timeout = '5s'");
      await c.query("set local enable_seqscan = off");
      if (dropIndexes) {
        for (const name of dropIndexes) await c.query(`drop index ${name}`);
        await c.query(
          `alter table points_ledger drop constraint ${COMPETING_CONSTRAINTS[0]} cascade, drop constraint ${COMPETING_CONSTRAINTS[1]}`,
        );
      }
      const plan = await c.query(`explain (format json) ${sql}`, params);
      return [...new Set(ledgerIndexNames(plan.rows[0]["QUERY PLAN"][0].Plan, alias))].sort();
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

  it("earners: the l ledger scan uses points_ledger_org_month_member_idx", async () => {
    const orgId = await seedLedger();
    expect(await explain(EARNERS_SQL, EARNERS_PARAMS(orgId), "l", COMPETING_IDX)).toEqual([
      TARGET_IDX,
    ]);
  });

  it("earners control: with the month index also dropped, l uses no index", async () => {
    const orgId = await seedLedger();
    // No index path is left, so the planner falls back to a Seq Scan (no index listed).
    expect(
      await explain(EARNERS_SQL, EARNERS_PARAMS(orgId), "l", [...COMPETING_IDX, TARGET_IDX]),
    ).toEqual([]);
  });

  it.each([["eventEarners", EVENT_EARNERS_SQL]])(
    "%s: the l ledger scan uses points_ledger_org_month_member_idx",
    async (_board, sql) => {
      const orgId = await seedLedger();
      const params = [orgId, "2026-12-24T00:00:00+07:00", "2026-12-01"];
      expect(await explain(sql, params, "l", COMPETING_IDX)).toEqual([TARGET_IDX]);
    },
  );

  it("richest and spenders: every points_ledger index used leads with org_id", async () => {
    const orgId = await seedLedger();
    const idx = await pool.query(
      "select indexname from pg_indexes where tablename = 'points_ledger' and indexdef ~ '\\(org_id[,)]'",
    );
    const orgLeading = new Set<string>(idx.rows.map((r) => r.indexname));
    const spend = [orgId, "2026-12-14T00:00:00+07:00", "2026-12-21T00:00:00+07:00"];
    for (const [sql, params] of [
      [RICHEST_SQL, [orgId]],
      [SPENDERS_SQL, spend],
    ] as const) {
      const used = await explain(sql, [...params], null, null);
      expect(used.length).toBeGreaterThan(0);
      for (const name of used) expect(orgLeading.has(name)).toBe(true);
    }
  });
});
