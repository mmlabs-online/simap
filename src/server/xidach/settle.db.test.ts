import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { balanceOf, disableRoom, type Fighter, type World } from "@/test/db/pet-battle";
import {
  addPlayer,
  addTable,
  bet,
  lapse,
  opened,
  roundOf,
  roundRow,
  xidachLedger,
  xidachSwitch,
  xidachWorld,
} from "@/test/db/xidach";
import { settleOwnXidachQuietly, settleXidachDue, settleXidachQuietly } from "./settle";

// SIM-283: GAM-15 *No scheduler*, GAM-13 *Stopping*.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function round(w?: World) {
  const world = w ?? (await xidachWorld(pool));
  const banker = await addPlayer(world, { balance: 200 });
  return { w: world, banker, id: await opened(banker) };
}

/** The bank is back once and the rows of the round sum to 0. */
async function returned(w: World, id: string, banker: Fighter) {
  expect((await roundRow(w, id)).status).toBe("cancelled");
  const rows = (await xidachLedger(w)).filter((r) => r[3] === id);
  expect(rows.map((r) => [r[1], r[2]])).toEqual([
    ["xidach_hold", -100],
    ["xidach_return", 100],
  ]);
  expect(await balanceOf(banker)).toBe(200);
}

const STOPS: [string, (w: World) => Promise<unknown>][] = [
  ["cookies off", (w) => enablePoints(pool, w.orgId, false)],
  ["game off", (w) => xidachSwitch(w, false)],
  [
    "event ranking",
    (w) =>
      pool.query("update points_settings set event_ranking_on = true where org_id = $1", [w.orgId]),
  ],
  [
    "table removed",
    (w) =>
      pool.query("delete from layout_fixtures where org_id = $1 and room_id = $2", [
        w.orgId,
        w.room,
      ]),
  ],
  ["room disabled", (w) => disableRoom(w, w.room)],
  [
    "room deleted",
    async (w) => {
      for (const table of ["presence", "seats", "layout_fixtures"]) {
        await pool.query(`delete from ${table} where org_id = $1 and room_id = $2`, [
          w.orgId,
          w.room,
        ]);
      }
      await pool.query("delete from rooms where org_id = $1 and id = $2", [w.orgId, w.room]);
    },
  ],
];

describe("lapse (db)", () => {
  it("nothing due: nothing changes", async () => {
    const { w, id } = await round();
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("betting");
  });

  it("an overdue round without a bet ends at its deadline and returns the bank", async () => {
    const { w, id, banker } = await round();
    await lapse(w, id);
    const deadline = (await roundRow(w, id)).deadline_at;
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
    expect((await roundRow(w, id)).ended_at).toEqual(deadline);
    const actors = await pool.query(
      "select actor from points_ledger where org_id = $1 and source = 'xidach_return'",
      [w.orgId],
    );
    expect(actors.rows).toEqual([{ actor: "system" }]);
  });

  it.each(STOPS)("%s cancels at once, ended now", async (_name, stop) => {
    const { w, id, banker } = await round();
    await stop(w);
    const before = Date.now();
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
    const row = await roundRow(w, id);
    expect(Math.abs(row.ended_at.getTime() - before)).toBeLessThan(5000);
    expect(row.ended_at.getTime()).toBeLessThan(row.opened_at.getTime() + 60_000);
  });

  it("two resolvers in parallel pay once", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, id, banker } = await round();
      await lapse(w, id);
      const wait = { sub: banker.sub };
      await Promise.all([
        settleXidachDue(pool, w.scope, wait),
        settleXidachDue(pool, w.scope, wait),
        settleOwnXidachQuietly(pool, w.scope, banker.sub),
      ]);
      await returned(w, id, banker);
    }
  });

  it("a deactivated banker is paid", async () => {
    const { w, id, banker } = await round();
    await pool.query("update members set left_org_at = now() where id = $1", [banker.id]);
    await lapse(w, id);
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
  });

  it("a round with a bet is left alone, overdue and stopped", async () => {
    const { w, id } = await round();
    roundOf(await bet(await addPlayer(w), id));
    await lapse(w, id);
    await settleXidachDue(pool, w.scope);
    await xidachSwitch(w, false);
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("betting");
    expect((await xidachLedger(w)).map((r) => r[1])).toEqual(["xidach_hold", "xidach_hold"]);
  });

  it("another org is untouched", async () => {
    const mine = await round();
    const theirs = await round();
    await lapse(mine.w, mine.id);
    await lapse(theirs.w, theirs.id);
    await settleXidachDue(pool, mine.w.scope);
    await returned(mine.w, mine.id, mine.banker);
    expect((await roundRow(theirs.w, theirs.id)).status).toBe("betting");
  });

  it("the balance read settles the own round only", async () => {
    const own = await round();
    const room = await addTable(own.w, "X02");
    const banker = await addPlayer(own.w, { balance: 200, room });
    const other = await opened(banker, { roomId: room });
    await lapse(own.w, own.id);
    await lapse(own.w, other);
    await settleOwnXidachQuietly(pool, own.w.scope, own.banker.sub);
    await returned(own.w, own.id, own.banker);
    expect((await roundRow(own.w, other)).status).toBe("betting");
  });

  it("a locked round is skipped, or given up after 1 s when it blocks the caller", async () => {
    const { w, id, banker } = await round();
    await lapse(w, id);
    const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await holder.connect();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await holder.query("begin");
      await holder.query("select 1 from xidach_rounds where id = $1 for update", [id]);
      let started = Date.now();
      await settleXidachQuietly(pool, w.scope);
      await settleOwnXidachQuietly(pool, w.scope, banker.sub);
      expect(Date.now() - started).toBeLessThan(900);
      expect(log).not.toHaveBeenCalled();
      started = Date.now();
      await settleXidachQuietly(pool, w.scope, { sub: banker.sub });
      expect(Date.now() - started).toBeGreaterThanOrEqual(900);
      expect(log.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
        { event: "xidach_settle_failed", code: "55P03", roundId: id },
      ]);
      expect((await roundRow(w, id)).status).toBe("betting");
    } finally {
      log.mockRestore();
      await holder.query("rollback");
      await holder.end();
    }
  });
});
