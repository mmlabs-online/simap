import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { checkOut, disableRoom, moveTo, type Fighter } from "@/test/db/pet-battle";
import {
  addPlayer,
  addTable,
  bet,
  cancel,
  opened,
  roundOf,
  xidachSwitch,
  xidachWorld,
} from "@/test/db/xidach";
import { readMyXidach, readRoomXidach } from "./read";

// SIM-283: GAM-16 reads.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const room = (f: Fighter, id = f.w.room, caller = f.caller) =>
  readRoomXidach(pool, f.w.scope, caller, id);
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
