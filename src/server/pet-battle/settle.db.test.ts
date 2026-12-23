import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readOwnBalance } from "@/server/points/history";
import { assertTestDb, testPool, waitForLockWait } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import {
  addArena,
  addFighter,
  backdateOpen,
  backdateRound,
  balanceOf,
  battleOf,
  battleWorld,
  ledgerOf,
  ledgerSum,
  matchRow,
  move,
  moveTo,
  opened,
  openNow,
  running,
  type Fighter,
  type World,
} from "@/test/db/pet-battle";
import { giveUpMatch } from "./play";
import { readRoomBattle } from "./read";
import { settleBattlesDue, settleBattlesQuietly, settleOwnBattleQuietly } from "./settle";

// SIM-264: GAM-10 *No scheduler*.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function match(w?: World) {
  const world = w ?? (await battleWorld(pool));
  const a = await addFighter(world);
  const b = await addFighter(world);
  const id = await running(a, b);
  return { w: world, a, b, id };
}

/** A second match of the same org, in its own room. */
async function matchElsewhere(w: World) {
  const room = await addArena(w, `E${++w.seq}`);
  const a = await addFighter(w);
  const b = await addFighter(w);
  await moveTo(a, room);
  await moveTo(b, room);
  const id = await running(a, b, { room });
  return { a, b, id, room };
}

/** A fresh arena with these members standing at it. */
async function useRoom(w: World, ...fs: Fighter[]): Promise<string> {
  const room = await addArena(w, `U${++w.seq}`);
  for (const f of fs) await moveTo(f, room);
  return room;
}

const rounds = async (id: string) =>
  (
    await pool.query(
      `select round_no, deadline_at, resolved_at from pet_battle_rounds where match_id = $1 order by round_no`,
      [id],
    )
  ).rows;

describe("overdue (db)", () => {
  it("two closed tabs: a third member's room read voids the match and refunds both", async () => {
    const { w, a, b, id } = await match();
    await backdateRound(w, id, 3_600_000);
    const third = await addFighter(w);
    await settleBattlesDue(pool, w.scope);
    const room = await readRoomBattle(pool, w.scope, third.caller, w.room);
    // Settled an hour late: the result is past its 10 s on the map.
    expect(room).toMatchObject({ value: { battle: null } });
    expect((await matchRow(w, id)).outcome).toBe("void");
    expect([await balanceOf(a), await balanceOf(b)]).toEqual([100, 100]);
  });

  it("several rounds resolve in order from their deadlines, whatever the read time", async () => {
    const { w, id, a } = await match();
    await openNow(w, id);
    await move(a, id, 1, "attack");
    await backdateRound(w, id, 60_000);
    const [first] = await rounds(id);
    await settleBattlesDue(pool, w.scope);
    const all = await rounds(id);
    expect(all.map((r) => r.round_no)).toEqual([1, 2]);
    for (const r of all) expect(r.resolved_at).toEqual(r.deadline_at);
    expect(all[1].deadline_at.getTime() - first.deadline_at.getTime()).toBe(10_000);
    expect((await matchRow(w, id)).ended_at).toEqual(all[1].deadline_at);
  });

  it("an expired challenge ends 2 minutes after it was opened", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const id = await opened(a);
    await backdateOpen(w, id);
    await settleBattlesDue(pool, w.scope);
    const { rows } = await pool.query(
      "select status, ended_at - opened_at = interval '2 minutes' as exact from pet_battles where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "expired", exact: true });
  });
});

describe("own balance read (db)", () => {
  const balance = async (w: World, sub: string) => readOwnBalance(pool, w.scope, sub, "member");

  it("pays the own match first, leaving other members' matches alone", async () => {
    const { w, a, id } = await match();
    const other = await matchElsewhere(w);
    await openNow(w, id);
    await move(a, id, 1, "guard");
    await openNow(w, other.id);
    for (const m of [id, other.id]) await backdateRound(w, m, 60_000);
    // a chose once and b never did: void.
    await settleOwnBattleQuietly(pool, w.scope, a.sub);
    expect(await balance(w, a.sub)).toMatchObject({ ok: true, value: { spend: 100 } });
    expect((await matchRow(w, id)).status).toBe("finished");
    expect((await matchRow(w, other.id)).status).toBe("running");
  });

  it("settles while points are off", async () => {
    const { w, a, id } = await match();
    await enablePoints(pool, w.orgId, false);
    await backdateRound(w, id, 60_000);
    await settleOwnBattleQuietly(pool, w.scope, a.sub);
    expect((await matchRow(w, id)).status).toBe("finished");
    expect(await ledgerSum(w, id)).toBe(0);
  });

  it("does not queue behind a locked match", async () => {
    const { w, a, id } = await match();
    await backdateRound(w, id, 60_000);
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query("select 1 from pet_battles where id = $1 for update", [id]);
      const started = Date.now();
      await settleOwnBattleQuietly(pool, w.scope, a.sub);
      await settleBattlesDue(pool, w.scope);
      expect(Date.now() - started).toBeLessThan(800);
    } finally {
      await holder.query("rollback");
      holder.release();
    }
    expect((await matchRow(w, id)).status).toBe("running");
  });
});

describe("locked matches (db)", () => {
  /** Holds the match row on another connection while `fn` runs. */
  async function holding(id: string, fn: () => Promise<void>): Promise<void> {
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query("select 1 from pet_battles where id = $1 for update", [id]);
      await fn();
    } finally {
      await holder.query("rollback");
      holder.release();
    }
  }

  it("with match A locked, a move in match B answers without waiting", async () => {
    const { w, id } = await match();
    const other = await matchElsewhere(w);
    await backdateRound(w, id, 60_000);
    await openNow(w, other.id);
    await holding(id, async () => {
      const started = Date.now();
      // As the moves route does: the sweep, then the move.
      await settleBattlesQuietly(pool, w.scope);
      expect(await move(other.a, other.id, 1, "guard")).toMatchObject({ ok: true });
      expect(Date.now() - started).toBeLessThan(800);
    });
    expect((await matchRow(w, id)).status).toBe("running");
  });

  it("an action settles its own overdue match when the sweep skipped it", async () => {
    const { w, a, id } = await match();
    await backdateRound(w, id, 60_000);
    let pending: ReturnType<typeof move>;
    await holding(id, async () => {
      await settleBattlesQuietly(pool, w.scope);
      pending = move(a, id, 1, "guard");
      expect(await waitForLockWait(pool, 3000)).toBe(true);
    });
    expect(await pending!).toMatchObject({ code: "round_closed" });
    expect((await matchRow(w, id)).status).toBe("finished");
    expect(await ledgerSum(w, id)).toBe(0);
  });

  it("open and accept queue on the matches that can block them, and only those", async () => {
    const { w, a, b, id } = await match();
    const other = await matchElsewhere(w);
    const c = await addFighter(w);
    const offer = await opened(c, { room: await useRoom(w, c) });
    await backdateRound(w, id, 60_000);
    /** The sweep waits for the held match, then gives up after its lock timeout and logs the match id. */
    const queuesOn = (target: string, wait: { sub: string; roomId?: string; matchId?: string }) =>
      holding(target, async () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        const pending = settleBattlesQuietly(pool, w.scope, wait);
        expect(await waitForLockWait(pool, 800), JSON.stringify(wait)).toBe(true);
        const started = Date.now();
        await pending;
        expect(Date.now() - started).toBeLessThan(3000);
        expect(spy.mock.calls).toContainEqual([
          JSON.stringify({ event: "pet_battle_settle_failed", code: "55P03", matchId: target }),
        ]);
        spy.mockRestore();
      });
    await queuesOn(id, { sub: a.sub });
    await queuesOn(id, { sub: b.sub });
    await queuesOn(id, { sub: c.sub, roomId: w.room });
    await holding(id, async () => {
      const started = Date.now();
      await settleBattlesQuietly(pool, w.scope, { sub: c.sub, roomId: other.room });
      expect(Date.now() - started).toBeLessThan(800);
    });
    // An accept waits for the challenge it names.
    await backdateOpen(w, offer);
    await queuesOn(offer, { sub: a.sub, matchId: offer });
  });
});

describe("single payout (db)", () => {
  it("5 parallel settles pay once", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, a, id } = await match();
      await backdateRound(w, id, 60_000);
      const spy = vi.spyOn(console, "error");
      await Promise.all(
        Array.from({ length: 5 }, () => settleBattlesDue(pool, w.scope, { sub: a.sub })),
      );
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
      expect(await ledgerOf(w, id)).toHaveLength(4);
      expect(await ledgerSum(w, id)).toBe(0);
    }
  });

  it("settle against give-up: one payout or two refunds", async () => {
    for (let i = 0; i < 10; i++) {
      const { w, a, id } = await match();
      await backdateRound(w, id, 60_000);
      const spy = vi.spyOn(console, "error");
      const [, g] = await Promise.all([
        settleBattlesDue(pool, w.scope, { sub: a.sub }),
        giveUpMatch(pool, w.scope, a.caller, id),
      ]);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
      expect(battleOf(g).status).toBe("finished");
      expect([3, 4]).toContain((await ledgerOf(w, id)).length);
      expect(await ledgerSum(w, id)).toBe(0);
    }
  });
});

describe("failures (db)", () => {
  it("one failing match does not block the others, and nothing throws", async () => {
    const first = await match();
    const { w } = first;
    const second = await matchElsewhere(w);
    for (const m of [first.id, second.id]) await backdateRound(w, m, 60_000);
    // The sweep takes matches in id order: break the payout of the one it meets first, with a stored refund row.
    const [bad, good] = [first, second].sort((x, y) => (x.id < y.id ? -1 : 1));
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
       values ($1, $2, 1, 'battle_refund', $3, 'system')`,
      [w.orgId, bad!.b.id, bad!.id],
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await settleBattlesQuietly(pool, w.scope);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect((await matchRow(w, bad!.id)).status).toBe("running");
    expect((await matchRow(w, good!.id)).status).toBe("finished");
  });
});
