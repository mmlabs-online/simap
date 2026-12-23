import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import {
  accept,
  addFighter,
  backdateRound,
  battleSettings,
  battleWorld,
  counts,
  disableRoom,
  move,
  open,
  opened,
  openNow,
  running,
  type Fighter,
  type World,
} from "@/test/db/pet-battle";
import { cancelChallenge } from "./challenge";
import { giveUpMatch } from "./play";
import { readMyBattle, readOwnMatch, readRoomBattle } from "./read";
import { settleBattlesDue } from "./settle";

// SIM-264: what each viewer may read (GAM-11, GAM-12) and org scope (R6).

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function arena() {
  const w = await battleWorld(pool);
  return { w, a: await addFighter(w), b: await addFighter(w), s: await addFighter(w) };
}

const room = async (w: World, f: Fighter, caller = f.caller) => {
  const r = await readRoomBattle(pool, w.scope, caller, w.room);
  if (!r.ok) throw new Error(r.code);
  return r.value;
};

describe("spectator (db)", () => {
  it("sees the stake while the challenge is open only; a result for 10 s", async () => {
    const { w, a, b, s } = await arena();
    expect(await room(w, s)).toMatchObject({ arena: true, enabled: true, battle: null });
    const id = await opened(a);
    const offered = (await room(w, s)).battle!;
    expect(offered).toMatchObject({ you: "spectator", status: "open", stake: 10, opponent: null });
    expect(offered.challenger).toMatchObject({
      memberId: a.id,
      name: "Test Member",
      pet: { key: expect.stringMatching(/^pet\./), name: expect.any(String) },
      hp: 3,
    });
    expect(offered).not.toHaveProperty("pot");
    expect((await room(w, a)).battle).toMatchObject({ you: "challenger", pot: 20 });
    await accept(b, id);
    expect((await room(w, s)).battle).toMatchObject({ status: "running", stake: null });
    await giveUpMatch(pool, w.scope, a.caller, id);
    const done = (await room(w, s)).battle!;
    expect(done).toMatchObject({ status: "finished", stake: null });
    expect(done).not.toHaveProperty("cookies");
    await endedAgo(w, id, 11);
    expect((await room(w, s)).battle).toBeNull();
    expect((await readMyBattle(pool, w.scope, a.caller)).battle).toBeNull();
    expect(await readOwnMatch(pool, w.scope, a.caller, id)).toMatchObject({ ok: true });
  });

  it("arena removed: null for the room, the match stays in `me`; an open one is hidden when off", async () => {
    const { w, a, b, s } = await arena();
    const id = await running(a, b);
    await pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]);
    expect(await room(w, s)).toMatchObject({ arena: false, enabled: false, battle: null });
    expect((await readMyBattle(pool, w.scope, b.caller)).battle).toMatchObject({ id });

    const other = await arena();
    await opened(other.a);
    await battleSettings(other.w, { enabled: false });
    expect(await room(other.w, other.s)).toMatchObject({
      arena: true,
      enabled: false,
      battle: null,
    });
    expect(await readMyBattle(pool, other.w.scope, other.a.caller)).toMatchObject({
      enabled: false,
      battle: { status: "open" },
    });
  });

  it("disabled room: 404 for a User whatever members.tier says; a Manager sees it; a fighter keeps the match", async () => {
    const { w, a, b, s } = await arena();
    const id = await running(a, b);
    await pool.query("update members set tier = 'admin' where id = $1", [s.id]);
    await disableRoom(w, w.room);
    expect(await readRoomBattle(pool, w.scope, s.caller, w.room)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await room(w, s, { ...s.caller, tier: "manager" })).toMatchObject({
      arena: true,
      enabled: false,
      battle: { id, you: "spectator" },
    });
    expect((await readMyBattle(pool, w.scope, a.caller)).battle).toMatchObject({ id });
    expect(await readOwnMatch(pool, w.scope, a.caller, id)).toMatchObject({ ok: true });
  });

  it("me: stake limits, balance, pet; balance null with points off; D86 gets an empty state", async () => {
    const { w, a, b } = await arena();
    const id = await running(a, b);
    expect(await readMyBattle(pool, w.scope, a.caller)).toMatchObject({
      enabled: true,
      maxStake: 20,
      dailyLeft: 40,
      balance: 90,
      pet: { key: expect.stringMatching(/^pet\./) },
      battle: { id, you: "challenger" },
    });
    await enablePoints(pool, w.orgId, false);
    expect(await readMyBattle(pool, w.scope, a.caller)).toMatchObject({
      enabled: false,
      balance: null,
    });
    expect(await readMyBattle(pool, w.scope, { ...a.caller, access: "super_admin" })).toMatchObject(
      { dailyLeft: 0, balance: null, pet: null, battle: null },
    );
  });
});

async function endedAgo(w: World, id: string, seconds: number) {
  // Ended rows are fixed by the trigger, so it is switched off for this test clock change only.
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("alter table pet_battles disable trigger pet_battles_sync_fighters_trg");
    await c.query(
      `update pet_battles set ended_at = ended_at - $3::int * interval '1 second' where org_id = $1 and id = $2`,
      [w.orgId, id, seconds],
    );
    await c.query("alter table pet_battles enable trigger pet_battles_sync_fighters_trg");
    await c.query("commit");
  } finally {
    c.release();
  }
}

describe("org scope (db)", () => {
  it("another org gets 404 or no_arena everywhere and changes nothing", async () => {
    const { w, a } = await arena();
    const id = await opened(a);
    const other = await arena();
    const before = await counts(w);
    const x = other.a;
    expect(await accept(x, id)).toMatchObject({ code: "not_found" });
    expect(await cancelChallenge(pool, x.w.scope, x.caller, id)).toMatchObject({
      code: "not_found",
    });
    expect(await move(x, id, 1, "guard")).toMatchObject({ code: "not_found" });
    expect(await giveUpMatch(pool, x.w.scope, x.caller, id)).toMatchObject({ code: "not_found" });
    expect(await readOwnMatch(pool, x.w.scope, x.caller, id)).toMatchObject({ code: "not_found" });
    expect(await readRoomBattle(pool, x.w.scope, x.caller, w.room)).toMatchObject({
      code: "not_found",
    });
    expect(await open(x, { room: w.room })).toMatchObject({ code: "no_arena" });
    // The verified scope decides, not the sub: the same member asked in the other org is nobody.
    expect(await readOwnMatch(pool, x.w.scope, a.caller, id)).toMatchObject({
      code: "not_found",
    });
    expect(await counts(w)).toEqual(before);
  });

  it("settling one org leaves another org's overdue match", async () => {
    const one = await arena();
    const two = await arena();
    const first = await running(one.a, one.b);
    const second = await running(two.a, two.b);
    await openNow(two.w, second);
    await backdateRound(one.w, first, 60_000);
    await backdateRound(two.w, second, 60_000);
    await settleBattlesDue(pool, one.w.scope, "wait");
    const status = async (id: string) =>
      (await pool.query("select status from pet_battles where id = $1", [id])).rows[0].status;
    expect([await status(first), await status(second)]).toEqual(["finished", "running"]);
  });
});
