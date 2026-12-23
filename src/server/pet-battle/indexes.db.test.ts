import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OPEN_LIMIT } from "@/lib/pet-battle/gates";
import { RESULT_LINGER_MS } from "@/lib/pet-battle/view";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { addFighter, battleWorld, type Fighter } from "@/test/db/pet-battle";
import { RECENT_OPENS_SQL } from "./challenge";
import { ROOM_RECENT_SQL } from "./read";

// SIM-270: with a long match history the opening limit and the room's latest result read their own index.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type PlanNode = { "Node Type": string; "Index Name"?: string; Plans?: PlanNode[] };

const nodes = (n: PlanNode): PlanNode[] => [n, ...(n.Plans ?? []).flatMap(nodes)];

const ROOM_IDX = "pet_battles_org_room_finished_idx";
const OPENS_IDX = "pet_battles_org_challenger_opened_idx";

/**
 * Plans `sql` over 5,000 finished matches of one room and one challenger, inserted and analyzed in a transaction that is
 * always rolled back. The other indexes stay: the target has to win, not just be usable.
 */
async function explain(
  a: Fighter,
  b: Fighter,
  room: string,
  sql: string,
  params: unknown[],
  drop?: string,
): Promise<{ indexes: string[]; sorted: boolean }> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query("begin");
    await c.query("set local lock_timeout = '5s'");
    await c.query(
      `insert into pet_battles (org_id, room_id, challenger_id, challenger_pet_id, stake, open_request_id, opponent_id,
         opponent_pet_id, accept_request_id, status, outcome, opened_at, started_at, ended_at)
       select $1, $2, $3, $4, 1, gen_random_uuid(), $5, $6, gen_random_uuid(), 'finished', 'draw', t.at, t.at, t.at
       from (select now() - interval '20 minutes' - n * interval '1 minute' as at
             from generate_series(0, 4999) as n) t`,
      [a.w.orgId, room, a.id, a.petId, b.id, b.petId],
    );
    await c.query("analyze pet_battles");
    // A bitmap scan would hide whether the index also gives the order.
    await c.query("set local enable_bitmapscan = off");
    if (drop) await c.query(`drop index ${drop}`);
    const plan = await c.query(`explain (format json) ${sql}`, [a.w.orgId, ...params]);
    const all = nodes(plan.rows[0]["QUERY PLAN"][0].Plan);
    return {
      indexes: all.flatMap((n) => n["Index Name"] ?? []),
      sorted: all.some((n) => n["Node Type"].includes("Sort")),
    };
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

describe("EXPLAIN (db)", () => {
  it("the room's latest result and the opening limit use their indexes, without a sort", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const b = await addFighter(w);
    const room = randomUUID();
    const since = (ms: number) => new Date(Date.now() - ms);
    for (const [sql, params, index] of [
      [ROOM_RECENT_SQL, [room, since(RESULT_LINGER_MS)], ROOM_IDX],
      [RECENT_OPENS_SQL, [a.id, since(OPEN_LIMIT.windowMs)], OPENS_IDX],
    ] as const) {
      expect(await explain(a, b, room, sql, [...params])).toEqual({
        indexes: [index],
        sorted: false,
      });
      // Control: without the index the plan cannot name it, so the check above can fail.
      expect((await explain(a, b, room, sql, [...params], index)).indexes).not.toContain(index);
    }
  });
});
