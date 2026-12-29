import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PointsHistoryItem } from "@/lib/points/history";
import type { Card } from "@/lib/xidach/rules";
import { allowedActions } from "@/lib/xidach/rules";
import { listMemberHistory, listOwnHistory } from "@/server/points/history";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { balanceOf, type Fighter, type World } from "@/test/db/pet-battle";
import {
  addPlayer,
  bet,
  cancel,
  deal,
  dealDeck,
  draw,
  lapse,
  opened,
  roundOf,
  stand,
  xidachWorld,
} from "@/test/db/xidach";
import { readMyXidach } from "./read";
import { openRound, placeBet } from "./rounds";
import { saveXidachSettings } from "./settings";
import { shuffledDeck } from "./shuffle";

// SIM-288: what a xì dách row of the cookie history names (GAM-17 *History*, PTS-05), against a real database.

vi.mock("./shuffle", async (original) => {
  const real = await original<typeof import("./shuffle")>();
  return { shuffledDeck: vi.fn(real.shuffledDeck) };
});

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  vi.mocked(shuffledDeck).mockReset();
});

const stack = (deck: Card[]) => vi.mocked(shuffledDeck).mockReturnValue(deck);

/** A banker (200 cookies) and players (100 each) with a bet of 10 each, names set in seat order. */
async function table(names: string[], o: { bank?: number; maxBet?: number } = {}) {
  const w = await xidachWorld(pool);
  const banker = await addPlayer(w, { balance: 200 });
  await rename(banker, "Cái Lan");
  const id = await opened(banker, o);
  const players: Fighter[] = [];
  for (const name of names) {
    const p = await addPlayer(w);
    await rename(p, name);
    roundOf(await bet(p, id, 10));
    players.push(p);
  }
  return { w, banker, players, id };
}

const rename = (f: Fighter, name: string) =>
  pool.query("update members set display_name = $3 where org_id = $1 and id = $2", [
    f.w.orgId,
    f.id,
    name,
  ]);

async function history(w: World, memberId: string, limit = 50): Promise<PointsHistoryItem[]> {
  const r = await listMemberHistory(pool, w.scope, memberId, { limit, before: null });
  if (!r.ok) throw new Error(r.code);
  return r.value.items;
}

async function own(f: Fighter): Promise<PointsHistoryItem[]> {
  const r = await listOwnHistory(pool, f.w.scope, f.sub, "member", { limit: 50, before: null });
  if (!r.ok) throw new Error(r.code);
  return r.value.items;
}

/** The xì dách rows of a member, the same in their own history and in the Admin's: `[source, amount, xidach]`. */
async function rows(f: Fighter) {
  const pick = (items: PointsHistoryItem[]) =>
    items
      .filter((i) => i.source.startsWith("xidach"))
      .map((i) => [i.source, i.amount, i.xidach] as const)
      .sort((a, b) => a[0].localeCompare(b[0]));
  const admin = pick(await history(f.w, f.id));
  expect(pick(await own(f))).toEqual(admin);
  return admin;
}

const as = (role: "banker" | "player", ...others: [string, number | null][]) => ({
  role,
  others: others.map(([displayName, amount]) => ({ displayName, amount })),
});

/** Banker 17; seat 1 wins with 18, seat 2 loses with 16, seat 3 ties with 17, seat 4 wins 2x with xì dách. */
const FOUR: Card[][] = [
  ["KS", "8S"],
  ["QS", "6S"],
  ["KD", "7D"],
  ["AS", "KC"],
];
const BANKER_17: Card[] = ["KH", "7H"];
const NAMES = ["Huệ", "Minh", "Đặng Thị Huệ", "An"];

describe("finished round (db)", () => {
  it("names the banker to a player and every player with the result to the banker", async () => {
    const { banker, players, id } = await table(NAMES);
    stack(dealDeck(FOUR, BANKER_17));
    roundOf(await deal(banker, id));
    for (const p of players) roundOf(await stand(p, id));
    roundOf(await stand(banker, id));

    const results: [string, number][] = [
      ["Huệ", -10],
      ["Minh", 10],
      ["Đặng Thị Huệ", 0],
      ["An", -20],
    ];
    expect(await rows(banker)).toEqual([
      ["xidach_hold", -100, as("banker", ...results)],
      ["xidach_return", 80, as("banker", ...results)],
    ]);
    // A player sees the banker and their own amount only.
    const amounts = [10, -10, 0, 20];
    for (const [i, p] of players.entries()) {
      const mine = await rows(p);
      expect(mine.map(([source, , x]) => [source, x])).toEqual([
        ["xidach_hold", as("player", ["Cái Lan", amounts[i]!])],
        ["xidach_return", as("player", ["Cái Lan", amounts[i]!])],
      ]);
    }
  });
});

describe("nothing left (db)", () => {
  it("a player who lost 2 x the bet has only the hold row, with the amounts", async () => {
    const { banker, players, id } = await table(["Huệ"]);
    stack(dealDeck([["KS", "8S"]], ["AH", "KH"]));
    roundOf(await deal(banker, id));
    expect(await rows(players[0]!)).toEqual([["xidach_hold", -20, as("player", ["Cái Lan", -20])]]);
  });

  it("a banker who lost the whole bank has only the hold row, with the amounts", async () => {
    const { banker, players, id } = await table(["Huệ"], { bank: 20, maxBet: 10 });
    stack(dealDeck([["AS", "KS"]], BANKER_17));
    roundOf(await deal(banker, id));
    roundOf(await stand(players[0]!, id));
    roundOf(await stand(banker, id));
    expect(await rows(banker)).toEqual([["xidach_hold", -20, as("banker", ["Huệ", -20])]]);
  });
});

describe("running round (db)", () => {
  const KEYS = ["others", "role"];

  async function hidden(banker: Fighter, players: Fighter[]) {
    const [hold, ...rest] = await rows(banker);
    expect(rest).toEqual([]);
    expect(hold![2]).toEqual(
      as("banker", ...NAMES.slice(0, players.length).map((n): [string, null] => [n, null])),
    );
    expect(Object.keys(hold![2]!).sort()).toEqual(KEYS);
    for (const o of hold![2]!.others)
      expect(Object.keys(o).sort()).toEqual(["amount", "displayName"]);
    for (const p of players) {
      expect(await rows(p)).toEqual([["xidach_hold", -20, as("player", ["Cái Lan", null])]]);
    }
  }

  it("betting, players, banker and overdue but unresolved: names, no amount", async () => {
    const { w, banker, players, id } = await table(NAMES);
    await hidden(banker, players);
    stack(dealDeck(FOUR, BANKER_17));
    roundOf(await deal(banker, id));
    await hidden(banker, players);
    for (const p of players) roundOf(await stand(p, id));
    await hidden(banker, players);
    await lapse(w, id);
    await hidden(banker, players);
    roundOf(await stand(banker, id));
    expect((await rows(banker))[0]![2]!.others.map((o) => o.amount)).toEqual([-10, 10, 0, -20]);
  });
});

describe("cancelled round (db)", () => {
  it("hold and return name nobody", async () => {
    const { banker, id } = await table([]);
    roundOf(await cancel(banker, id));
    expect(await rows(banker)).toEqual([
      ["xidach_hold", -100, as("banker")],
      ["xidach_return", 100, as("banker")],
    ]);
  });
});

async function finished(names = ["Huệ"]) {
  const t = await table(names);
  stack(dealDeck(FOUR.slice(0, names.length), BANKER_17));
  roundOf(await deal(t.banker, t.id));
  for (const p of t.players) roundOf(await stand(p, t.id));
  roundOf(await stand(t.banker, t.id));
  return t;
}

describe("left members (db)", () => {
  it("are still named, and an Admin still reads their history", async () => {
    const { banker, players } = await finished(["Huệ", "Minh"]);
    await pool.query("update members set status = 'deactivated' where id = $1", [players[0]!.id]);
    await pool.query("update members set left_org_at = now() where id = $1", [players[1]!.id]);
    expect((await rows(banker))[0]![2]!.others.map((o) => o.displayName)).toEqual(["Huệ", "Minh"]);
    for (const p of players) {
      const named = (await history(p.w, p.id)).flatMap((i) => i.xidach?.others ?? []);
      expect(named.map((o) => o.displayName)).toEqual(["Cái Lan", "Cái Lan"]);
    }
  });
});

describe("org scope (db)", () => {
  it("a ref to another org's round or hand, or to a round without the member, names nobody", async () => {
    const other = await finished(["Người Ngoài"]);
    const { w, banker, players, id } = await finished(["Huệ"]);
    const outsider = await addPlayer(w);
    const hand = async (round: string) =>
      (await pool.query("select id from xidach_hands where round_id = $1", [round])).rows[0].id;
    const refs = [other.id, await hand(other.id), id, await hand(id)];
    for (const ref of refs) {
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, -1, 'xidach_hold', $3, 'system')`,
        [w.orgId, outsider.id, ref],
      );
    }
    const items = (await history(w, outsider.id)).filter((i) => i.source === "xidach_hold");
    expect(items).toHaveLength(refs.length);
    for (const i of items) expect(i).not.toHaveProperty("xidach");
    for (const f of [banker, players[0]!, outsider]) {
      expect(JSON.stringify(await history(w, f.id))).not.toContain("Người Ngoài");
    }
  });
});

describe("paging (db)", () => {
  it("one row a page returns every row once, between rows with other refs", async () => {
    const { w, banker } = await finished(["Huệ"]);
    for (const [source, ref, amount] of [
      ["checkin", "2026-12-29", 2],
      ["gift_sent", randomUUID(), -1],
      ["battle_stake", randomUUID(), -1],
    ] as const) {
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, $3, $4, $5, 'system')`,
        [w.orgId, banker.id, amount, source, ref],
      );
    }
    const all = await history(w, banker.id);
    const paged: string[] = [];
    let before: string | null = null;
    do {
      const r = await listMemberHistory(pool, w.scope, banker.id, { limit: 1, before });
      if (!r.ok) throw new Error(r.code);
      paged.push(...r.value.items.map((i) => i.id));
      before = r.value.nextCursor;
    } while (before !== null);
    expect(paged).toEqual(all.map((i) => i.id));
    expect(all.filter((i) => i.xidach)).toHaveLength(2);
    expect(all.length).toBeGreaterThanOrEqual(5);
  });
});

describe("no notification (db)", () => {
  it("after a finished and a cancelled round the org has none", async () => {
    const { w, banker, id } = await table([]);
    roundOf(await cancel(banker, id));
    const next = await opened(banker);
    const player = await addPlayer(w);
    roundOf(await bet(player, next, 10));
    stack(dealDeck([FOUR[0]!], BANKER_17));
    roundOf(await deal(banker, next));
    roundOf(await stand(player, next));
    roundOf(await stand(banker, next));
    const { rows: n } = await pool.query(
      "select count(*)::int as n from notifications where org_id = $1",
      [w.orgId],
    );
    expect(n[0].n).toBe(0);
  });
});

describe("the whole path on the real services (db)", () => {
  it("switch on, open, two bets, deal, draw, stand, reveal, every history, sums 0, switch off", async () => {
    const w = await xidachWorld(pool);
    await pool.query("delete from xidach_settings where org_id = $1", [w.orgId]);
    const actor = randomUUID();
    expect(await saveXidachSettings(pool, w.scope, actor, true)).toEqual({ ok: true });
    const banker = await addPlayer(w, { balance: 200 });
    const players = [await addPlayer(w), await addPlayer(w)];
    const all = [banker, ...players];
    // Real shuffle; the services are called as the routes call them, with the default flag.
    const input = { requestId: randomUUID(), roomId: w.room, minBet: 1, maxBet: 10, bank: 60 };
    const id = roundOf(await openRound(pool, w.scope, banker.caller, input, w.deps)).id;
    for (const [i, p] of players.entries()) {
      const stake = { requestId: randomUUID(), bet: (i + 1) * 5 };
      roundOf(await placeBet(pool, w.scope, p.caller, id, stake, w.deps));
    }
    let round = roundOf(await deal(banker, id));
    for (const f of [...players, banker]) {
      if (round.status === "finished") break;
      const seen = async () => (await readMyXidach(pool, w.scope, f.caller)).round!;
      for (let mine = await seen(); mine.status !== "finished"; mine = await seen()) {
        const cards = f === banker ? mine.banker.cards! : mine.players.find((h) => h.cards)!.cards!;
        const may = allowedActions(cards);
        round = roundOf(may.stand ? await stand(f, id) : await draw(f, id, cards.length));
        if (may.stand) break;
      }
    }
    expect((await readMyXidach(pool, w.scope, banker.caller)).round!.status).toBe("finished");

    const nets = [];
    for (const f of all) {
      const mine = (await own(f)).filter((i) => i.source.startsWith("xidach"));
      const admin = (await history(w, f.id)).filter((i) => i.source.startsWith("xidach"));
      expect(mine.map((i) => i.xidach)).toEqual(admin.map((i) => i.xidach));
      expect(mine.every((i) => i.xidach!.others.every((o) => o.amount !== null))).toBe(true);
      nets.push(mine.reduce((sum, i) => sum + i.amount, 0));
    }
    expect(nets.reduce((a, b) => a + b, 0)).toBe(0);
    expect(await balanceOf(banker)).toBe(200 + nets[0]!);

    expect(await saveXidachSettings(pool, w.scope, actor, false)).toEqual({ ok: true });
    const again = { ...input, requestId: randomUUID() };
    expect(await openRound(pool, w.scope, banker.caller, again, w.deps)).toMatchObject({
      ok: false,
      code: "xidach_off",
    });
  });
});
