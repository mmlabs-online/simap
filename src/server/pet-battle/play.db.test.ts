import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { assertTestDb, testPool, waitForLockWait } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import {
  accept,
  addFighter,
  backdateRound,
  balanceOf,
  battleOf,
  battleSettings,
  battleWorld,
  counts,
  disableRoom,
  ledgerOf,
  ledgerSum,
  matchRow,
  move,
  opened,
  openNow,
  playRound,
  running,
  type Fighter,
  type World,
} from "@/test/db/pet-battle";
import { finishMatch, readMatch } from "./store";
import { giveUpMatch } from "./play";
import { readMyBattle, readOwnMatch, readRoomBattle } from "./read";
import { settleBattlesDue } from "./settle";

// SIM-264: GAM-10 rounds, results and payout; GAM-12 secrecy.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function match(balance = 100) {
  const w = await battleWorld(pool);
  const a = await addFighter(w, { balance });
  const b = await addFighter(w, { balance });
  const id = await running(a, b);
  return { w, a, b, id };
}

const giveUp = (f: Fighter, id: string) => giveUpMatch(pool, f.w.scope, f.caller, id);
const settle = (w: World) => settleBattlesDue(pool, w.scope);
const sorted = (rows: [string, string, number][]) => rows.map((r) => r.join()).sort();

async function expectLedger(id: string, w: World, rows: [Fighter, string, number][]) {
  expect(sorted(await ledgerOf(w, id))).toEqual(
    sorted(rows.map(([f, source, amount]) => [f.id, source, amount])),
  );
  expect(await ledgerSum(w, id)).toBe(0);
}

/**
 * With the match row held on a connection of its own: true when the call is answered, false as soon as it waits for a
 * lock.
 */
async function answersUnderMatchLock(id: string, call: () => Promise<unknown>) {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  let pending: Promise<unknown> = Promise.resolve();
  try {
    await holder.query("begin");
    await holder.query("select 1 from pet_battles where id = $1 for update", [id]);
    let done = false;
    pending = call().finally(() => (done = true));
    const deadline = Date.now() + 4000;
    while (!done && Date.now() < deadline) {
      if (await waitForLockWait(pool, 25)) return { answered: false };
    }
    return { answered: done, value: done ? await pending : undefined };
  } finally {
    await holder.query("rollback");
    await holder.end();
    await pending;
  }
}

describe("no notification (db)", () => {
  it("a finished match writes no notification", async () => {
    const notifications = async (w: World) =>
      (
        await pool.query("select count(*)::int as n from notifications where org_id = $1", [
          w.orgId,
        ])
      ).rows[0].n;
    const won = await match();
    await playRound(won.a, won.b, won.id, 1, "special", "guard");
    await playRound(won.a, won.b, won.id, 2, "special", "guard");
    await playRound(won.a, won.b, won.id, 3, "special", "guard");
    expect((await matchRow(won.w, won.id)).outcome).toBe("win");
    expect(await notifications(won.w)).toBe(0);

    const drawn = await match();
    for (let round = 1; round <= 10; round++) {
      await playRound(drawn.a, drawn.b, drawn.id, round, "attack", "attack");
    }
    expect((await matchRow(drawn.w, drawn.id)).outcome).toBe("draw");
    expect(await notifications(drawn.w)).toBe(0);
  });
});

describe("results (db)", () => {
  it("win: the pot goes to the winner", async () => {
    const { w, a, b, id } = await match();
    await playRound(a, b, id, 1, "special", "guard");
    await playRound(a, b, id, 2, "special", "guard");
    const last = await playRound(a, b, id, 3, "special", "guard");
    expect(battleOf(last)).toMatchObject({
      status: "finished",
      result: { outcome: "win", winner: "challenger" },
      cookies: -10,
      round: null,
    });
    await expectLedger(id, w, [
      [a, "battle_stake", -10],
      [b, "battle_stake", -10],
      [a, "battle_payout", 20],
    ]);
    expect(await matchRow(w, id)).toMatchObject({
      status: "finished",
      outcome: "win",
      winner_id: a.id,
    });
    expect((await matchRow(w, id)).ended_at).not.toBeNull();
    expect([await balanceOf(a), await balanceOf(b)]).toEqual([110, 90]);
    expect((await counts(w)).fighters).toBe(0);
  });

  it("forfeit: two missed rounds in a row", async () => {
    const { w, a, b, id } = await match();
    await playRound(a, b, id, 1, "guard", "guard");
    for (const round of [2, 3]) {
      await openNow(w, id);
      await move(a, id, round, "guard");
      await backdateRound(w, id);
      await settle(w);
    }
    expect(await matchRow(w, id)).toMatchObject({ outcome: "forfeit", winner_id: a.id });
    await expectLedger(id, w, [
      [a, "battle_stake", -10],
      [b, "battle_stake", -10],
      [a, "battle_payout", 20],
    ]);
  });

  it("draw after 10 rounds: one refund each", async () => {
    const { w, a, b, id } = await match();
    for (let round = 1; round <= 10; round++) {
      await playRound(a, b, id, round, "attack", "attack");
    }
    expect(await matchRow(w, id)).toMatchObject({ outcome: "draw", winner_id: null });
    await expectLedger(id, w, [
      [a, "battle_stake", -10],
      [b, "battle_stake", -10],
      [a, "battle_refund", 10],
      [b, "battle_refund", 10],
    ]);
  });

  it("void when nobody chooses: one refund each, ended at the deciding deadline", async () => {
    const { w, a, b, id } = await match();
    await backdateRound(w, id, 3_600_000);
    await settle(w);
    const row = await matchRow(w, id);
    expect(row).toMatchObject({ status: "finished", outcome: "void", winner_id: null });
    expect(Date.now() - row.ended_at.getTime()).toBeGreaterThan(3_500_000);
    await expectLedger(id, w, [
      [a, "battle_stake", -10],
      [b, "battle_stake", -10],
      [a, "battle_refund", 10],
      [b, "battle_refund", 10],
    ]);
    expect([await balanceOf(a), await balanceOf(b)]).toEqual([100, 100]);
  });

  it("give up: the opponent wins at once", async () => {
    const { w, a, b, id } = await match();
    expect(battleOf(await giveUp(a, id))).toMatchObject({
      status: "finished",
      result: { outcome: "forfeit", winner: "opponent" },
      cookies: -10,
      round: null,
    });
    await expectLedger(id, w, [
      [a, "battle_stake", -10],
      [b, "battle_stake", -10],
      [b, "battle_payout", 20],
    ]);
  });

  it("give up after overdue rounds decided the match returns that result", async () => {
    const { w, a, id } = await match();
    await backdateRound(w, id, 3_600_000);
    expect(battleOf(await giveUp(a, id))).toMatchObject({ result: { outcome: "void" } });
    expect(await ledgerSum(w, id)).toBe(0);
    expect(await ledgerOf(w, id)).toHaveLength(4);
  });

  it("a finished match cannot pay again, even from a stale running row", async () => {
    const { w, a, id } = await match();
    const stale = (await readMatch(pool, w.scope, id))!;
    await giveUp(a, id);
    const before = await ledgerOf(w, id);
    const client = await pool.connect();
    try {
      await client.query("begin");
      // A draw would add two refunds under other ledger keys, so only the status guard refuses it.
      await expect(
        finishMatch(client, w.scope, stale, { outcome: "draw", winner: null, endedAt: Date.now() }),
      ).rejects.toThrow("not running");
    } finally {
      await client.query("rollback");
      client.release();
    }
    expect(await ledgerOf(w, id)).toEqual(before);
  });

  it("only the two fighters can move or give up", async () => {
    const { w, id } = await match();
    const c = await addFighter(w);
    await openNow(w, id);
    for (const r of [
      await move(c, id, 1, "guard"),
      await giveUp(c, id),
      await move(c, randomUUID(), 1, "guard"),
    ]) {
      expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    }
    expect((await matchRow(w, id)).status).toBe("running");
  });

  it("a match that never started: round_closed and challenge_gone for the challenger", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const id = await opened(a);
    expect(await move(a, id, 1, "guard")).toMatchObject({ status: 409, code: "round_closed" });
    expect(await giveUp(a, id)).toMatchObject({ status: 409, code: "challenge_gone" });
  });
});

describe("refusal and overdue rounds (db)", () => {
  it("a refused move still commits the overdue rounds and the payout", async () => {
    const { w, a, id } = await match();
    await backdateRound(w, id, 3_600_000);
    expect(await move(a, id, 1, "guard")).toEqual({
      ok: false,
      status: 409,
      code: "round_closed",
    });
    expect((await matchRow(w, id)).status).toBe("finished");
    expect(await ledgerOf(w, id)).toHaveLength(4);
    expect(await ledgerSum(w, id)).toBe(0);
  });
});

describe("parallel (db)", () => {
  it("both final moves at once pay once", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, a, b, id } = await match();
      await playRound(a, b, id, 1, "special", "guard");
      await playRound(a, b, id, 2, "special", "guard");
      await openNow(w, id);
      const out = await Promise.all([move(a, id, 3, "special"), move(b, id, 3, "guard")]);
      expect(out.every((r) => r.ok)).toBe(true);
      expect((await matchRow(w, id)).outcome).toBe("win");
      expect(await ledgerOf(w, id)).toHaveLength(3);
      expect(await ledgerSum(w, id)).toBe(0);
    }
  });

  it("a last move against a give-up pays once", async () => {
    for (let i = 0; i < 10; i++) {
      const { w, a, b, id } = await match();
      await playRound(a, b, id, 1, "special", "guard");
      await playRound(a, b, id, 2, "special", "guard");
      await openNow(w, id);
      await move(a, id, 3, "special");
      const [m, g] = await Promise.all([move(b, id, 3, "guard"), giveUp(a, id)]);
      expect(g.ok).toBe(true);
      expect(m.ok || m.code === "round_closed").toBe(true);
      expect(await ledgerOf(w, id)).toHaveLength(3);
      expect(await ledgerSum(w, id)).toBe(0);
    }
  });
});

describe("replay (db)", () => {
  it("the same move twice writes nothing; another one is already_picked", async () => {
    const { w, a, id } = await match();
    await openNow(w, id);
    await move(a, id, 1, "guard");
    const rows = () =>
      pool
        .query("select * from pet_battle_rounds where org_id = $1", [w.orgId])
        .then((r) => r.rows);
    const before = await rows();
    expect(battleOf(await move(a, id, 1, "guard")).yourMove).toBe("guard");
    expect(await move(a, id, 1, "attack")).toMatchObject({ status: 409, code: "already_picked" });
    expect(await move(a, id, 2, "attack")).toMatchObject({ status: 409, code: "round_closed" });
    expect(await rows()).toEqual(before);
  });

  it("moves and give-up on a finished match write nothing", async () => {
    const { w, a, b, id } = await match();
    await openNow(w, id);
    await move(a, id, 1, "guard");
    await giveUp(b, id);
    const snapshot = async () => [
      await counts(w),
      await matchRow(w, id),
      (await pool.query("select * from pet_battle_rounds where org_id = $1", [w.orgId])).rows,
    ];
    const before = await snapshot();
    // The round left open by the give-up is past its deadline now; it must stay open.
    await backdateRound(w, id);
    before[2] = (
      await pool.query("select * from pet_battle_rounds where org_id = $1", [w.orgId])
    ).rows;
    expect((await move(a, id, 1, "guard")).ok).toBe(true);
    expect(await move(a, id, 1, "attack")).toMatchObject({ code: "already_picked" });
    expect(await move(b, id, 1, "attack")).toMatchObject({ code: "round_closed" });
    expect((await giveUp(a, id)).ok).toBe(true);
    expect((await giveUp(b, id)).ok).toBe(true);
    await settle(w);
    expect(await snapshot()).toEqual(before);
  });
});

describe("secrecy (db)", () => {
  it("a pending move reaches only its owner: answers, signal, log and audit", async () => {
    const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await listener.connect();
    const signals: string[] = [];
    listener.on("notification", (n) => signals.push(n.payload!));
    await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => {
      logged.push(a.join(" "));
    });
    try {
      const { w, a, b, id } = await match();
      const spectator = await addFighter(w);
      await openNow(w, id);
      const audit = async () =>
        (await pool.query("select count(*)::int as n from audit_log where org_id = $1", [w.orgId]))
          .rows[0].n;
      const auditBefore = await audit();
      const own = battleOf(await move(a, id, 1, "special"));
      expect(own).toMatchObject({ yourMove: "special", opponentReady: false });

      const mine = await readMyBattle(pool, w.scope, b.caller);
      const one = await readOwnMatch(pool, w.scope, b.caller, id);
      const room = await readRoomBattle(pool, w.scope, b.caller, w.room);
      const watching = await readRoomBattle(pool, w.scope, spectator.caller, w.room);
      expect(mine.battle).toMatchObject({ yourMove: null, opponentReady: true });
      expect(watching).toMatchObject({ value: { battle: { you: "spectator", stake: null } } });
      for (const answer of [mine, one, room, watching]) {
        expect(JSON.stringify(answer)).not.toContain("special");
      }
      expect(await readOwnMatch(pool, w.scope, spectator.caller, id)).toMatchObject({
        status: 404,
      });
      // A re-sent move of the opponent answers its own choice only.
      await move(b, id, 1, "guard").then((r) => expect(r.ok).toBe(true));
      await openNow(w, id);
      await move(a, id, 2, "special");
      await move(b, id, 2, "attack").then((r) => expect(r.ok).toBe(true));
      await openNow(w, id);
      await move(a, id, 3, "special");
      for (const answer of [
        await move(b, id, 2, "attack"),
        await readMyBattle(pool, w.scope, b.caller),
        await readRoomBattle(pool, w.scope, spectator.caller, w.room),
      ]) {
        expect(JSON.stringify(answer)).not.toContain('"yourMove":"special"');
      }
      await vi.waitFor(() => expect(signals.length).toBeGreaterThanOrEqual(4));
      for (const s of signals.map((x) => JSON.parse(x)).filter((x) => x.org === w.orgId)) {
        expect(s).toEqual({ org: w.orgId, room: w.room, kind: "battle" });
      }
      expect(await audit()).toBe(auditBefore);
      expect(logged.join("\n")).not.toMatch(/special|guard|attack/);
    } finally {
      spy.mockRestore();
      await listener.end();
    }
  });

  it("a failed settlement logs the event and SQLSTATE only", async () => {
    const { w, b, id } = await match();
    await backdateRound(w, id, 3_600_000);
    // Break the payout: a refund row is already there, so settlement fails and rolls back.
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
       values ($1, $2, 1, 'battle_refund', $3, 'system')`,
      [w.orgId, b.id, id],
    );
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...x) => {
      logged.push(x.join(" "));
    });
    try {
      await settle(w);
    } finally {
      spy.mockRestore();
    }
    expect(logged).toEqual([
      JSON.stringify({ event: "pet_battle_settle_failed", code: "error", matchId: id }),
    ]);
    expect((await matchRow(w, id)).status).toBe("running");
  });
});

describe("switched off during a match (db)", () => {
  const cases: [string, (w: World) => Promise<unknown>][] = [
    ["battles off", (w) => battleSettings(w, { enabled: false })],
    ["points off", (w) => enablePoints(pool, w.orgId, false)],
    [
      "arena removed",
      (w) => pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]),
    ],
    ["room disabled", (w) => disableRoom(w, w.room)],
    ["max stake lowered", (w) => battleSettings(w, { maxStake: 1 })],
  ];

  it.each(cases)("%s: the match finishes and pays", async (_, off) => {
    const { w, a, b, id } = await match();
    await playRound(a, b, id, 1, "special", "guard");
    await off(w);
    await playRound(a, b, id, 2, "special", "guard");
    const last = await playRound(a, b, id, 3, "special", "guard");
    expect(battleOf(last).result).toMatchObject({ outcome: "win", winner: "challenger" });
    expect([await balanceOf(a), await balanceOf(b)]).toEqual([110, 90]);
  });

  it("a deactivated winner is paid", async () => {
    const { w, a, b, id } = await match();
    await pool.query("update members set status = 'deactivated' where id = $1", [a.id]);
    await giveUp(b, id);
    expect(await balanceOf(a)).toBe(110);
    expect((await matchRow(w, id)).status).toBe("finished");
    await expect(accept(b, id)).resolves.toMatchObject({ code: "challenge_gone" });
  });
});

describe("outsiders (db)", () => {
  it("a spectator's move and give up do not wait for the match lock", async () => {
    const { w, id } = await match();
    const spectator = await addFighter(w);
    const notFound = { ok: false, status: 404, code: "not_found" };
    for (const call of [() => move(spectator, id, 1, "guard"), () => giveUp(spectator, id)]) {
      expect(await answersUnderMatchLock(id, call)).toEqual({ answered: true, value: notFound });
    }
  });
});
