import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { parseRoomSignal, type RoomSignal } from "@/lib/validate/room-signal";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteMessage, markRead, postMessage } from "@/server/chat/chat";
import { deactivateMember } from "@/server/members/manage";
import { applyProviderCheckIn, checkIn, checkOut, moveSeat } from "@/server/presence/presence";
import { deleteRoom } from "@/server/rooms/rooms";
import { releaseSeat, setOccupant } from "@/server/seats/seats";
import { withTx } from "@/server/db/tx";
import { notifyRoom } from "./notify";

let pool: pg.Pool;
let listener: pg.PoolClient;
const received: { raw: string; sig: RoomSignal | null }[] = [];
const NOW = new Date("2026-11-26T03:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  listener = await pool.connect();
  listener.on("notification", (m) => {
    if (m.channel === ROOM_EVENTS_CHANNEL && m.payload) {
      received.push({ raw: m.payload, sig: parseRoomSignal(m.payload) });
    }
  });
  await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
});
afterAll(async () => {
  listener.release();
  await pool.end();
});

/** Runs `fn` and returns the signals of `orgId` it caused (waits up to 1 s for `expected`, 300 ms to prove absence). */
async function signals(orgId: string, fn: () => Promise<unknown>, expected = 0) {
  const mine = () => received.filter((r) => r.sig?.org === orgId);
  const before = mine().length;
  await fn();
  const start = Date.now();
  while (mine().length - before < expected && Date.now() - start < 1000) await sleep(20);
  await sleep(expected > 0 ? 100 : 300);
  return mine().slice(before);
}

const subOf = async (id: string) =>
  (await pool.query("select sub from members where id = $1", [id])).rows[0].sub as string;
const emailOf = async (id: string) =>
  (await pool.query("select email from members where id = $1", [id])).rows[0].email as string;

/** Org with R1 (x seat 99 and 100, y seat 1) and R2 (x seat 1); z has no seat. */
async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 100 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const x = await addMember(pool, o.orgId);
  const y = await addMember(pool, o.orgId);
  const z = await addMember(pool, o.orgId);
  const s100 = await addSeat(pool, o.orgId, r1, "R1", 100, { occupantId: x });
  const s99 = await addSeat(pool, o.orgId, r1, "R1", 99, { occupantId: x });
  const sy = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: y });
  const s2 = await addSeat(pool, o.orgId, r2, "R2", 1, { occupantId: x });
  return { ...o, r1, r2, x, y, z, s100, s99, sy, s2, xSub: await subOf(x), ySub: await subOf(y) };
}

const expectOne = (
  got: { sig: RoomSignal | null; raw: string }[],
  org: string,
  room: string,
  kind: string,
) => {
  expect(got).toHaveLength(1);
  expect(got[0]!.sig).toEqual({ org, room, kind });
  expect(Object.keys(JSON.parse(got[0]!.raw))).toEqual(["org", "room", "kind"]);
};

describe("notify (db): presence writes send one signal", () => {
  it("checkIn (insert and D81 reopen), checkOut, moveSeat", async () => {
    const w = await world();
    expectOne(
      await signals(w.orgId, () => checkIn(pool, w.scope, w.xSub, w.r1, NOW), 1),
      w.orgId,
      w.r1,
      "presence",
    );
    expectOne(
      await signals(w.orgId, () => moveSeat(pool, w.scope, w.xSub, w.s100, NOW), 1),
      w.orgId,
      w.r1,
      "presence",
    );
    expectOne(
      await signals(w.orgId, () => checkOut(pool, w.scope, w.xSub, at(1000)), 1),
      w.orgId,
      w.r1,
      "presence",
    );
    expectOne(
      await signals(w.orgId, () => checkIn(pool, w.scope, w.xSub, w.r1, at(2000)), 1),
      w.orgId,
      w.r1,
      "presence",
    );
  });

  it("applyProviderCheckIn applied", async () => {
    const w = await world();
    const email = await emailOf(w.x);
    const run = () =>
      applyProviderCheckIn(
        pool,
        w.scope,
        { member: { kind: "email", value: email }, roomCode: "R1" },
        NOW,
        NOW,
        "mock",
      );
    const got = await signals(w.orgId, async () => expect(await run()).toBe("applied"), 1);
    expectOne(got, w.orgId, w.r1, "presence");
  });

  it("D82 system check-outs: releaseSeat, setOccupant reassign, deactivateMember, deleteRoom force (one per room)", async () => {
    const t = new Date();
    const a = await world();
    await signals(a.orgId, () => checkIn(pool, a.scope, a.xSub, a.r1, t), 1);
    expectOne(
      await signals(a.orgId, () => releaseSeat(pool, a.scope, a.xSub, "user", a.s99), 1),
      a.orgId,
      a.r1,
      "presence",
    );

    const b = await world();
    await signals(b.orgId, () => checkIn(pool, b.scope, b.xSub, b.r1, t), 1);
    const rep = () =>
      setOccupant(pool, b.scope, randomUUID(), b.s99, { memberId: b.z, expectedOccupantId: b.x });
    expectOne(await signals(b.orgId, rep, 1), b.orgId, b.r1, "presence");

    const c = await world();
    await signals(c.orgId, () => checkIn(pool, c.scope, c.xSub, c.r1, t), 1);
    expectOne(
      await signals(c.orgId, () => deactivateMember(pool, c.scope, randomUUID(), c.x, true), 1),
      c.orgId,
      c.r1,
      "presence",
    );

    const d = await world();
    await signals(d.orgId, () => checkIn(pool, d.scope, d.xSub, d.r1, t), 1);
    await signals(d.orgId, () => checkIn(pool, d.scope, d.ySub, d.r1, t), 1);
    const got = await signals(
      d.orgId,
      () => deleteRoom(pool, d.scope, randomUUID(), d.r1, true),
      1,
    );
    expectOne(got, d.orgId, d.r1, "presence");
  });
});

describe("notify (db): presence no-ops and refusals send nothing", () => {
  it("same room, refusals, nothing open, same seat, provider skips", async () => {
    const w = await world();
    await signals(w.orgId, () => checkIn(pool, w.scope, w.xSub, w.r1, NOW), 1);
    expect(await signals(w.orgId, () => checkIn(pool, w.scope, w.xSub, w.r1, NOW))).toHaveLength(0);
    const refused = await signals(w.orgId, async () => {
      expect(await checkIn(pool, w.scope, w.xSub, w.r2, NOW)).toMatchObject({
        ok: false,
        status: 409,
      });
      expect(await checkIn(pool, w.scope, await subOf(w.z), w.r1, NOW)).toMatchObject({
        ok: false,
        status: 422,
      });
    });
    expect(refused).toHaveLength(0);
    const same = await signals(w.orgId, async () => {
      const cur = (await pool.query("select seat_id from presence where member_id = $1", [w.x]))
        .rows[0];
      expect(await moveSeat(pool, w.scope, w.xSub, cur.seat_id, NOW)).toMatchObject({ ok: true });
      expect(await moveSeat(pool, w.scope, w.xSub, w.sy, NOW)).toMatchObject({ ok: false });
    });
    expect(same).toHaveLength(0);
    const skips = await signals(w.orgId, async () => {
      const email = await emailOf(w.x);
      expect(
        await applyProviderCheckIn(
          pool,
          w.scope,
          { member: { kind: "email", value: email }, roomCode: "R1" },
          NOW,
          NOW,
          "mock",
        ),
      ).toBe("skip_active");
    });
    expect(skips).toHaveLength(0);
    const out = await signals(w.orgId, () => checkOut(pool, w.scope, w.xSub, at(1000)), 1);
    expect(out).toHaveLength(1);
    expect(await signals(w.orgId, () => checkOut(pool, w.scope, w.xSub, at(2000)))).toHaveLength(0);
  });

  it("a rolled-back transaction sends nothing; a committed one sends the payload with the scope's org", async () => {
    const w = await world();
    const boom = new Error("boom");
    expect(
      await signals(w.orgId, () =>
        withTx(pool as never, async (c) => {
          await notifyRoom(c, w.scope, w.r1, "presence");
          throw boom;
        }).catch((e) => expect(e).toBe(boom)),
      ),
    ).toHaveLength(0);
    const got = await signals(
      w.orgId,
      () => withTx(pool as never, (c) => notifyRoom(c, w.scope, w.r2, "chat")),
      1,
    );
    expectOne(got, w.orgId, w.r2, "chat");
  });
});

describe("notify (db): chat", () => {
  it("postMessage and deleteMessage send one chat signal; refusals, repeat delete and markRead send none", async () => {
    const w = await world();
    await signals(w.orgId, () => checkIn(pool, w.scope, w.xSub, w.r1, NOW), 1);
    let id = "";
    const posted = await signals(
      w.orgId,
      async () => {
        const r = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", NOW);
        if (!r.ok) throw new Error("post failed");
        id = r.value.id;
      },
      1,
    );
    expectOne(posted, w.orgId, w.r1, "chat");

    const refused = await signals(w.orgId, async () => {
      expect(
        await postMessage(pool, w.scope, w.xSub, "member", w.r1, "again", at(300)),
      ).toMatchObject({ status: 429 });
      expect(
        await postMessage(pool, w.scope, w.ySub, "member", w.r1, "hi", at(5000)),
      ).toMatchObject({
        status: 422,
        code: "not_checked_in_here",
      });
      expect(
        await markRead(pool, w.scope, w.xSub, "member", "user", w.r1, id, at(5000)),
      ).toMatchObject({
        ok: true,
      });
    });
    expect(refused).toHaveLength(0);

    const notAllowed = await signals(w.orgId, async () =>
      expect(
        await deleteMessage(pool, w.scope, w.ySub, "member", "user", w.r1, id, at(6000)),
      ).toMatchObject({
        status: 422,
        code: "not_allowed",
      }),
    );
    expect(notAllowed).toHaveLength(0);

    const del = () => deleteMessage(pool, w.scope, w.xSub, "member", "user", w.r1, id, at(7000));
    expectOne(await signals(w.orgId, del, 1), w.orgId, w.r1, "chat");
    expect(await signals(w.orgId, del)).toHaveLength(0);
  });
});
