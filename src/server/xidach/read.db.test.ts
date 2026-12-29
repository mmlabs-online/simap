import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { checkOut, disableRoom, moveTo, standAt, type Fighter } from "@/test/db/pet-battle";
import {
  addEmptyRound,
  addFinishedRound,
  addPlayer,
  addTable,
  age,
  bet,
  cancel,
  deal,
  dealDeck,
  enlargeTable,
  draw,
  opened,
  roundOf,
  stand,
  xidachSwitch,
  xidachWorld,
} from "@/test/db/xidach";
import { createGridCache, createPositionStore } from "@/server/realtime/positions";
import { readMyXidach, readRoomXidach } from "./read";
import { settleXidachDue } from "./settle";
import { shuffledDeck } from "./shuffle";

// SIM-283: GAM-16 reads. SIM-284: cards, the reveal, the last result and who may bet (D260).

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

const room = (f: Fighter, id = f.w.room, caller = f.caller) =>
  readRoomXidach(pool, f.w.scope, caller, id, f.w.deps);
const mine = (f: Fighter, caller = f.caller) => readMyXidach(pool, f.w.scope, caller);
const grantAccount = (f: Fighter) => ({ ...f.caller, access: "super_admin" as const });
const value = async (r: ReturnType<typeof room>) => {
  const v = await r;
  if (!v.ok) throw new Error(v.code);
  return v.value;
};

async function table() {
  const w = await xidachWorld(pool);
  const banker = await addPlayer(w, { balance: 200 });
  const a = await addPlayer(w);
  const b = await addPlayer(w);
  const id = await opened(banker);
  roundOf(await bet(a, id, 11));
  roundOf(await bet(b, id, 13));
  return { w, banker, a, b, id };
}

describe("viewers (db)", () => {
  it("room read: the bank for the banker, each bet for its player and the banker", async () => {
    const { w, banker, a, b } = await table();
    const spectator = await addPlayer(w);
    const seen = async (f: Fighter, caller = f.caller) => {
      const r = (await value(room(f, w.room, caller))).round!;
      return [r.you, r.banker.bank, r.players.map((p) => p.bet), r.betCap];
    };
    expect(await seen(banker)).toEqual(["banker", 100, [11, 13], undefined]);
    expect(await seen(a)).toEqual(["player", undefined, [11, undefined], undefined]);
    expect(await seen(b)).toEqual(["player", undefined, [undefined, 13], undefined]);
    expect(await seen(spectator)).toEqual(["spectator", undefined, [undefined, undefined], 26]);
    const admin = { ...spectator.caller, tier: "admin" as const };
    expect(await seen(spectator, admin)).toEqual(await seen(spectator));
    expect(await seen(spectator, grantAccount(spectator))).toEqual([
      "spectator",
      undefined,
      [undefined, undefined],
      undefined,
    ]);
    expect(await value(room(spectator))).toMatchObject({ hasTable: true, enabled: true });
  });

  it("own state: the live round from another room and after checkout; balance rules", async () => {
    const { w, banker, a, id } = await table();
    await moveTo(a, await addTable(w, "X02"));
    await checkOut(banker);
    expect(await mine(a)).toMatchObject({
      enabled: true,
      balance: 78,
      round: { id, you: "player" },
    });
    expect(await mine(banker)).toMatchObject({ balance: 100, round: { id, you: "banker" } });
    const other = await addPlayer(w);
    expect(await mine(other)).toMatchObject({ balance: 100, round: null });
    expect(await mine(other, grantAccount(other))).toMatchObject({ balance: null, round: null });
    await enablePoints(pool, w.orgId, false);
    expect(await mine(a)).toMatchObject({ enabled: false, balance: null, round: { id } });
  });

  it("enabled flags; the round stays shown when the table is gone", async () => {
    const { w, banker, id } = await table();
    await xidachSwitch(w, false);
    expect(await value(room(banker))).toMatchObject({ enabled: false, round: { id } });
    expect((await mine(banker)).enabled).toBe(false);
    await xidachSwitch(w, true);
    await pool.query("delete from layout_fixtures where org_id = $1 and room_id = $2", [
      w.orgId,
      w.room,
    ]);
    expect(await value(room(banker))).toMatchObject({
      hasTable: false,
      enabled: false,
      round: { id },
    });
    expect((await mine(banker)).enabled).toBe(true);
  });

  it("the 7 x 5 set counts as the room's table, with betCap from 2 tiles away (SIM-302)", async () => {
    const { w, banker } = await table();
    await enlargeTable(w);
    // A saved 20 x 20 room, so that the stored positions below are on its walk grid.
    await pool.query(
      "update rooms set layout_version = 1, floor_zones = '[]', grid_w = 20, grid_h = 20 where id = $1",
      [w.room],
    );
    const near = await addPlayer(w);
    await standAt(near, 13, 11);
    const seen = await value(room(near));
    expect(seen).toMatchObject({ hasTable: true, round: { betCap: expect.any(Number) } });
    await standAt(near, 14, 11);
    const far = await value(room(near));
    expect(far).toMatchObject({ hasTable: true });
    expect(far.round!.betCap).toBeUndefined();
    expect((await value(room(banker))).hasTable).toBe(true);
  });

  it("a cancelled round is not shown", async () => {
    const w = await xidachWorld(pool);
    const banker = await addPlayer(w, { balance: 200 });
    roundOf(await cancel(banker, await opened(banker)));
    expect((await value(room(banker))).round).toBeNull();
    expect((await mine(banker)).round).toBeNull();
  });
});

describe("org scope (db)", () => {
  it("404 for another org's room, an unknown room and a disabled room for a User", async () => {
    const theirs = await table();
    const w = await xidachWorld(pool);
    const me = await addPlayer(w);
    const notFound = { ok: false, status: 404, code: "not_found" };
    expect(await room(me, theirs.w.room)).toEqual(notFound);
    expect(await room(me, randomUUID())).toEqual(notFound);
    expect((await mine(me)).round).toBeNull();
    await disableRoom(w, w.room);
    expect(await room(me)).toEqual(notFound);
    expect(await value(room(me, w.room, { ...me.caller, tier: "manager" }))).toMatchObject({
      hasTable: true,
      enabled: false,
    });
  });
});

const BANKER_CARDS = ["KH", "8H"] as const;
const A = ["9S", "7S"] as const;
const B = ["6D", "5D"] as const;
const ALL = [...BANKER_CARDS, ...A, ...B, "4C"];
const shown = (v: object) => ALL.filter((card) => JSON.stringify(v).includes(`"${card}"`)).sort();

/** `table()` dealt with fixed cards, and B has drawn a third one. */
async function dealtTable() {
  vi.mocked(shuffledDeck).mockReturnValue(dealDeck([[...A], [...B]], [...BANKER_CARDS], ["4C"]));
  const t = await table();
  roundOf(await deal(t.banker, t.id));
  roundOf(await draw(t.b, t.id));
  return t;
}

describe("running round (db)", () => {
  it("own cards only, for every viewer and tier, in both reads", async () => {
    const { w, banker, a, b, id } = await dealtTable();
    const spectator = await addPlayer(w);
    const views = async (f: Fighter, caller = f.caller) => {
      const r = (await value(room(f, w.room, caller))).round!;
      return { cards: shown(r), counts: r.players.map((p) => p.cardCount), ended: r.handEnded };
    };
    const counts = [2, 3];
    expect(await views(banker)).toEqual({ cards: [...BANKER_CARDS].sort(), counts });
    expect(await views(a)).toEqual({ cards: [...A].sort(), counts, ended: false });
    expect(await views(b)).toEqual({ cards: ["4C", "5D", "6D"], counts, ended: false });
    for (const tier of ["user", "manager", "admin"] as const) {
      expect(await views(spectator, { ...spectator.caller, tier })).toEqual({ cards: [], counts });
    }
    expect(await views(spectator, grantAccount(spectator))).toEqual({ cards: [], counts });
    expect(shown(await mine(banker))).toEqual([...BANKER_CARDS].sort());
    expect(shown(await mine(a))).toEqual([...A].sort());

    // A stand changes nothing that others can see.
    const before = [(await value(room(banker))).round, (await value(room(b))).round];
    roundOf(await stand(a, id));
    expect([(await value(room(banker))).round, (await value(room(b))).round]).toEqual(before);
    expect((await value(room(a))).round!.handEnded).toBe(true);
  });
});

/** The round played to its end; B then has 15 and was not asked to draw. */
async function finishedTable() {
  const t = await dealtTable();
  roundOf(await draw(t.b, t.id, 3));
  roundOf(await stand(t.a, t.id));
  roundOf(await stand(t.b, t.id));
  roundOf(await stand(t.banker, t.id));
  return t;
}

describe("reveal and last result (db)", () => {
  it("both reads show the finished round in `round` during the reveal", async () => {
    const { w, banker, a, b, id } = await finishedTable();
    const spectator = await addPlayer(w);
    const seen = (await value(room(spectator))).round!;
    expect(seen).toMatchObject({ id, status: "finished" });
    expect(seen.players.map((p) => [p.result !== undefined, p.bet, p.amount])).toEqual([
      [true, undefined, undefined],
      [true, undefined, undefined],
    ]);
    expect(seen.banker.cards).toEqual([...BANKER_CARDS]);
    const { rows } = await pool.query("select ended_at from xidach_rounds where id = $1", [id]);
    expect(seen.deadlineAt).toBe(new Date(rows[0].ended_at.getTime() + 10_000).toISOString());
    for (const f of [banker, a, b]) {
      const state = await mine(f);
      expect(state.round).toMatchObject({ id, status: "finished" });
      expect("last" in state).toBe(false);
    }
    expect(await mine(spectator)).toMatchObject({ round: null });
    expect("last" in (await mine(spectator))).toBe(false);
  });

  it("after the reveal: gone from the room, `last` for the banker and each player only", async () => {
    vi.mocked(shuffledDeck).mockReturnValue(dealDeck([[...A], [...B]], [...BANKER_CARDS]));
    const { w, banker, a, b, id } = await table();
    // Every phase ended long ago.
    await age(w, id, 3600);
    await settleXidachDue(pool, w.scope);
    const spectator = await addPlayer(w);
    expect((await value(room(spectator))).round).toBeNull();
    for (const [f, you] of [
      [banker, "banker"],
      [a, "player"],
      [b, "player"],
    ] as const) {
      const state = await mine(f);
      expect(state.round).toBeNull();
      expect(state.last).toMatchObject({ id, you, status: "finished" });
    }
    const last = (await mine(a)).last!;
    expect(last.players.map((p) => [p.bet, p.amount !== undefined])).toEqual([
      [11, true],
      [undefined, false],
    ]);
    expect(last.banker.bank).toBeUndefined();
    expect((await mine(spectator)).last).toBeUndefined();
    expect((await mine(a, grantAccount(a))).last).toBeUndefined();

    // A new round hides it.
    roundOf(await bet(a, await opened(await addPlayer(w), { bank: 100 })));
    const state = await mine(a);
    expect(state.round).toMatchObject({ status: "betting" });
    expect("last" in state).toBe(false);
  });

  it("a cancelled round is `last`; one older than 24 h is not", async () => {
    const w = await xidachWorld(pool);
    const banker = await addPlayer(w, { balance: 200 });
    const id = await opened(banker);
    roundOf(await cancel(banker, id));
    expect(await mine(banker)).toMatchObject({ round: null, last: { id, status: "cancelled" } });

    const old = await addPlayer(w, { balance: 200 });
    await addEmptyRound(old, 90_000);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, created_at)
       select org_id, banker_id, -1, 'xidach_hold', id::text, 'system', now() - interval '25 hours'
       from xidach_rounds where org_id = $1 and banker_id = $2`,
      [w.orgId, old.id],
    );
    expect((await mine(old)).last).toBeUndefined();
  });

  it("a live round comes before a reveal at the same table", async () => {
    const w = await xidachWorld(pool);
    const [a, b] = [await addPlayer(w), await addPlayer(w)];
    const id = await addFinishedRound(a, b, w.room, 5_000);
    expect((await value(room(a))).round).toMatchObject({ id, status: "finished" });
    const banker = await addPlayer(w, { balance: 200 });
    await pool.query(
      `insert into xidach_rounds (org_id, room_id, banker_id, min_bet, max_bet, bank, request_id, deadline_at)
       values ($1, $2, $3, 1, 50, 100, gen_random_uuid(), now() + interval '1 minute')`,
      [w.orgId, w.room, banker.id],
    );
    expect((await value(room(a))).round).toMatchObject({ status: "betting" });
  });
});

describe("who gets betCap (db, D260)", () => {
  it("only a checked-in member near this table who is in no round, and only from the room read", async () => {
    const { w, banker, a } = await table();
    const near = await addPlayer(w);
    const cap = async (f: Fighter, caller = f.caller) =>
      (await value(room(f, w.room, caller))).round!.betCap;
    expect(await cap(near)).toBe(26);
    for (const tier of ["manager", "admin"] as const) {
      expect(await cap(near, { ...near.caller, tier })).toBe(26);
    }
    expect(await cap(near, grantAccount(near))).toBeUndefined();
    expect(await cap(banker)).toBeUndefined();
    expect(await cap(a)).toBeUndefined();

    const far = await addPlayer(w);
    await standAt(far, 15, 15);
    expect(await cap(far)).toBeUndefined();
    const out = await addPlayer(w);
    await checkOut(out);
    expect(await cap(out)).toBeUndefined();

    const elsewhere = await addPlayer(w, { balance: 200 });
    const other = await addTable(w, "X02");
    await moveTo(elsewhere, other);
    expect(await cap(elsewhere)).toBeUndefined();
    await opened(elsewhere, { roomId: other });
    await moveTo(elsewhere, w.room);
    expect(await cap(elsewhere)).toBeUndefined();
    expect((await mine(near)).round).toBeNull();
  });

  it("from the seat when no position is stored; 0 when the bank covers no more", async () => {
    const w = await xidachWorld(pool);
    const banker = await addPlayer(w, { balance: 200 });
    const id = await opened(banker);
    roundOf(await bet(await addPlayer(w), id, 50));
    const near = await addPlayer(w);
    expect((await value(room(near))).round!.betCap).toBe(0);
    // No stored position: the seat is looked up in the layout, inside the same read-only transaction.
    const deps = { ...w.deps, store: createPositionStore({ now: () => Date.now() }) };
    const bySeat = await readRoomXidach(pool, w.scope, near.caller, w.room, deps);
    expect(bySeat).toMatchObject({ ok: true, value: { round: { status: "betting" } } });
  });

  it("keeps the walk grid per room and layout stamp for members without a stored position", async () => {
    const { w } = await table();
    const near = await addPlayer(w);
    await pool.query(
      "update seats set tile_x = 5, tile_y = 7, tile_rotation = 0, sprite_key = 'desk.single' where id = $1",
      [near.seat],
    );
    // A saved tile layout, so that the seat stands where it was put.
    await pool.query(
      "update rooms set layout_version = 1, floor_zones = '[]', grid_w = 20, grid_h = 20 where id = $1",
      [w.room],
    );
    const deps = {
      ...w.deps,
      store: createPositionStore({ now: () => Date.now() }),
      grids: createGridCache(),
    };
    const built = vi.spyOn(deps.grids, "set");
    const cap = async () => {
      const r = await readRoomXidach(pool, w.scope, near.caller, w.room, deps);
      return r.ok ? r.value.round!.betCap : r.code;
    };
    expect(await cap()).toBe(26);
    expect(await cap()).toBe(26);
    expect(built).toHaveBeenCalledTimes(1);
    // A changed layout builds it again.
    await pool.query("update rooms set layout_version = layout_version + 1 where id = $1", [
      w.room,
    ]);
    expect(await cap()).toBe(26);
    expect(built).toHaveBeenCalledTimes(2);
  });
});
