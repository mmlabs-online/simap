import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PointsHistoryItem } from "@/lib/points/history";
import { listMemberHistory, listOwnHistory } from "@/server/points/history";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import type { Fighter, World } from "@/test/db/pet-battle";
import {
  addPlayer,
  awayFromMonday,
  code,
  seedPaidWin,
  seedPlay,
  send,
  start,
  tugWorld,
  winning,
} from "@/test/db/tug";

// SIM-296: GAM-22 *History* against a real database.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  await awayFromMonday(pool);
});
afterAll(async () => {
  await pool.end();
});

async function world(): Promise<{ w: World; f: Fighter }> {
  const w = await tugWorld(pool);
  return { w, f: await addPlayer(w, { balance: 200 }) };
}

const ledger = (f: Fighter, source: string, amount: number, ref: string) =>
  pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
     values ($1, $2, $3, $4, $5, 'system')`,
    [f.w.orgId, f.id, amount, source, ref],
  );

async function history(f: Fighter, limit = 50, before: string | null = null) {
  const r = await listMemberHistory(pool, f.w.scope, f.id, { limit, before });
  if (!r.ok) throw new Error(r.code);
  return r.value;
}

async function own(f: Fighter): Promise<PointsHistoryItem[]> {
  const r = await listOwnHistory(pool, f.w.scope, f.sub, "member", { limit: 50, before: null });
  if (!r.ok) throw new Error(r.code);
  return r.value.items;
}

/** The tug-of-war rows, the same in their own history and in the Admin's. */
async function tugRows(f: Fighter): Promise<PointsHistoryItem[]> {
  const pick = (items: PointsHistoryItem[]) => items.filter((i) => i.source.startsWith("tug"));
  const admin = pick((await history(f)).items);
  expect(pick(await own(f))).toEqual(admin);
  return admin;
}

const short = (items: PointsHistoryItem[]) =>
  items.map((i) => [i.source, i.amount, i.tug?.opponent]);

describe("own and Admin view (db)", () => {
  it("play and reward rows name the opponent; no play id or ref leaves", async () => {
    const { f } = await world();
    await seedPaidWin(f);
    await seedPlay(f, { opponent: "buffalo", startedAt: new Date(Date.now() - 60_000) });
    await pool.query(
      `update tug_plays set status = 'lost', ended_at = clock_timestamp(), hold = false, input = '{}'
       where org_id = $1 and member_id = $2 and status = 'running'`,
      [f.w.orgId, f.id],
    );
    await seedPaidWin(f, { opponent: "buffalo" });
    const rows = await tugRows(f);
    expect(short(rows)).toEqual([
      ["tug_reward", 100, "buffalo"],
      ["tug_play", -50, "buffalo"],
      ["tug_play", -50, "buffalo"],
      ["tug_reward", 50, "cat"],
      ["tug_play", -50, "cat"],
    ]);
    for (const item of rows) {
      expect(Object.keys(item).sort()).toEqual(
        [
          "actor",
          "amount",
          "createdAt",
          "date",
          "earnMonth",
          "id",
          "lottery",
          "reason",
          "reversed",
          "reverses",
          "source",
          "tug",
        ].sort(),
      );
      expect(Object.keys(item.tug!)).toEqual(["opponent"]);
    }
  });
});

describe("unpaid second win (db)", () => {
  it("has a play row and no reward row", async () => {
    const { f } = await world();
    await seedPaidWin(f);
    const second = await seedPlay(f);
    expect(code(await send(f, second.id, winning(second)))).toBe(200);
    expect(short(await tugRows(f))).toEqual([
      ["tug_play", -50, "cat"],
      ["tug_reward", 50, "cat"],
      ["tug_play", -50, "cat"],
    ]);
  });
});

describe("org and member scope (db)", () => {
  it("a ref to another org's play or another member's play names nobody", async () => {
    const other = await world();
    const theirs = await seedPlay(other.f, { opponent: "dragon" });
    const { w, f } = await world();
    const colleague = await addPlayer(w, { balance: 200 });
    const colleagues = await seedPlay(colleague, { opponent: "monkey" });
    await ledger(f, "tug_play", -50, theirs.id);
    await ledger(f, "tug_reward", 200, colleagues.id);
    const rows = await tugRows(f);
    expect(rows).toHaveLength(2);
    for (const item of rows) expect("tug" in item).toBe(false);
  });
});

describe("paging (db)", () => {
  it("one row a page returns every row once, with a check-in row between", async () => {
    const { f } = await world();
    await seedPaidWin(f);
    await ledger(f, "checkin", 2, "2026-12-29");
    await seedPlay(f, { opponent: "buffalo" });
    const all = (await history(f)).items;
    const paged: PointsHistoryItem[] = [];
    let before: string | null = null;
    do {
      const page: { items: PointsHistoryItem[]; nextCursor: string | null } = await history(
        f,
        1,
        before,
      );
      paged.push(...page.items);
      before = page.nextCursor;
    } while (before !== null);
    expect(paged).toEqual(all);
    expect(all.map((i) => i.source)).toEqual([
      "tug_play",
      "checkin",
      "tug_reward",
      "tug_play",
      "grant",
    ]);
  });
});

describe("no notification (db)", () => {
  it("a start and a paid win write none", async () => {
    const { w, f } = await world();
    expect(code(await start(f))).toBe(201);
    const winner = await addPlayer(w, { balance: 200 });
    const play = await seedPlay(winner, { y: 9 });
    const result = await send(winner, play.id, winning(play));
    expect(result).toMatchObject({ ok: true, value: { play: { rewardPaid: true } } });
    const { rows } = await pool.query(
      "select count(*)::int as n from notifications where org_id = $1",
      [w.orgId],
    );
    expect(rows[0].n).toBe(0);
  });
});
