import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { disableRoom, type Fighter, type World } from "@/test/db/pet-battle";
import {
  addPlayer,
  awayFromMonday,
  placeMachine,
  seedPaidWin,
  seedPlay,
  tugSwitch,
  tugWorld,
} from "@/test/db/tug";
import { readMyTug, readRoomTug } from "./read";

// SIM-293: the machines of a room and the own ladder.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  await awayFromMonday(pool);
});
afterAll(async () => {
  await pool.end();
});

const room = async (f: Fighter, available?: boolean) => {
  const r = await readRoomTug(pool, f.w.scope, f.caller, f.w.room, available);
  if (!r.ok) throw new Error(r.code);
  return r.value;
};

/** A play that ended `agoMs` ago. */
async function ended(f: Fighter, status: "won" | "lost", agoMs: number, x = 5) {
  const p = await seedPlay(f, { x, startedAt: new Date(Date.now() - 60_000) });
  await pool.query(
    `update tug_plays set status = $2, ended_at = clock_timestamp() - $3::int * interval '1 millisecond',
       hold = false, input = '{}' where id = $1`,
    [p.id, status, agoMs],
  );
}

async function world(): Promise<{ w: World; f: Fighter }> {
  const w = await tugWorld(pool);
  return { w, f: await addPlayer(w, { balance: 200 }) };
}

describe("room (db)", () => {
  it("several machines, busy and free; no private field", async () => {
    const { w, f } = await world();
    await placeMachine(w, w.room, 9, 5);
    await placeMachine(w, w.room, 13, 5);
    const g = await addPlayer(w);
    await seedPlay(f, { startedAt: new Date() });
    // Past its match time: the machine is free.
    await seedPlay(g, { x: 9 });
    const state = await room(f, true);
    expect(Object.keys(state)).toEqual([
      "serverNow",
      "enabled",
      "pointsOn",
      "eventRunning",
      "machines",
      "wins",
    ]);
    expect(state).toMatchObject({ enabled: true, pointsOn: true, eventRunning: false, wins: [] });
    expect(state.machines).toEqual([
      {
        x: 5,
        y: 5,
        player: {
          memberId: f.id,
          name: "Test Member",
          opponent: "cat",
          until: expect.any(String),
        },
      },
      { x: 9, y: 5, player: null },
      { x: 13, y: 5, player: null },
    ]);
  });

  it("a win shows for 5 s, also unpaid; a loss and an old win do not", async () => {
    const { f } = await world();
    await ended(f, "won", 1000);
    await ended(f, "lost", 1000, 9);
    await ended(f, "won", 6000, 13);
    const { wins } = await room(f, true);
    expect(wins).toEqual([
      {
        x: 5,
        y: 5,
        memberId: f.id,
        name: "Test Member",
        opponent: "cat",
        at: expect.any(String),
      },
    ]);
  });

  it("off by default, and a hidden or unknown room is 404", async () => {
    const { w, f } = await world();
    expect((await room(f, false)).enabled).toBe(false);
    await tugSwitch(w, false);
    expect((await room(f)).enabled).toBe(false);
    const missing = await readRoomTug(pool, w.scope, f.caller, randomUUID(), true);
    expect(missing).toEqual({ ok: false, status: 404, code: "not_found" });
    await disableRoom(w, w.room);
    expect(await readRoomTug(pool, w.scope, f.caller, w.room, true)).toMatchObject({
      status: 404,
    });
  });
});

describe("me (db)", () => {
  it("the ladder of this week, the balance, and busy while a match is on", async () => {
    const { w, f } = await world();
    await seedPaidWin(f);
    await seedPaidWin(f, { opponent: "buffalo", startedAt: new Date(Date.now() - 8 * 86_400_000) });
    const before = await readMyTug(pool, w.scope, f.caller, true);
    expect(before).toMatchObject({
      enabled: true,
      canPlay: true,
      fee: 50,
      busyUntil: null,
      balance: 200 - 100 + 50 + 100,
    });
    expect(before.opponents).toEqual([
      { id: "cat", reward: 50, state: "beaten" },
      { id: "buffalo", reward: 100, state: "open" },
      { id: "monkey", reward: 200, state: "locked" },
      { id: "elephant", reward: 300, state: "locked" },
      { id: "dragon", reward: 500, state: "locked" },
    ]);
    await seedPlay(f, { startedAt: new Date() });
    const busy = await readMyTug(pool, w.scope, f.caller, true);
    expect(busy.busyUntil).toEqual(expect.any(String));
    expect(Object.keys(busy)).toEqual([
      "serverNow",
      "enabled",
      "pointsOn",
      "eventRunning",
      "canPlay",
      "balance",
      "fee",
      "busyUntil",
      "opponents",
    ]);
  });

  it("D86, an inactive member, points off, off by default", async () => {
    const { w, f } = await world();
    expect((await readMyTug(pool, w.scope, f.caller, false)).enabled).toBe(false);
    await tugSwitch(w, false);
    expect((await readMyTug(pool, w.scope, f.caller)).enabled).toBe(false);
    await tugSwitch(w, true);
    const d86 = await readMyTug(pool, w.scope, { ...f.caller, access: "super_admin" }, true);
    expect(d86).toMatchObject({ canPlay: false, balance: null, busyUntil: null });
    await pool.query("update members set removal_requested_at = now() where id = $1", [f.id]);
    expect(await readMyTug(pool, w.scope, f.caller, true)).toMatchObject({ canPlay: false });
    await enablePoints(pool, w.orgId, false);
    expect(await readMyTug(pool, w.scope, f.caller, true)).toMatchObject({
      pointsOn: false,
      balance: null,
    });
  });
});
