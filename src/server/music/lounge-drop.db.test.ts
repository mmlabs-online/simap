import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { endOfWorkDate, workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { insertLedgerRow } from "@/server/points/ledger";
import { writeMusicRefunds } from "@/server/points/music-charge";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom, updateRoom } from "@/server/rooms/rooms";
import { addToLounge, clearLounge, skipLoungeItem } from "./lounge";
import { setTrackHidden, deleteTrack } from "./library";
import { createLoungeStore } from "./lounge-store";
import { readMusic } from "./playback";
import { createPlaybackStore, createRoomQueue } from "./playback-store";

const signal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signal(...a),
}));

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  signal.mockReset();
  globalThis.__simapPlayback = undefined;
  globalThis.__simapLounge = undefined;
});

const SUB = randomUUID();

async function addTrack(orgId: string, i: number): Promise<string> {
  const r = await pool.query(
    `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by)
     values ($1, $2, 'A', 'mp3', 10000, 10, $3, $4, $5, now(), $5) returning id`,
    [orgId, `T${i}`, `drive${randomUUID().replaceAll("-", "")}`, "c".repeat(64), SUB],
  );
  return r.rows[0].id;
}

type Who = { id: string; sub: string };

async function fixture(o: { points?: boolean } = {}) {
  const org = newOrg();
  const roomId = await addRoom(pool, org.orgId, "L01", { seatCounter: 40 });
  await pool.query("update rooms set music_lounge = true where id = $1", [roomId]);
  const other = await addRoom(pool, org.orgId, "R02", { seatCounter: 40 });
  if (o.points !== false)
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [
      org.orgId,
    ]);
  const clock = { t: Date.now() };
  const d = { store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock.t };
  let seq = 0;
  const lounge = createLoungeStore();
  // Hide, delete, disable, unmark and room delete reach the stores through the process globals.
  globalThis.__simapLounge = lounge;
  globalThis.__simapPlayback = d;
  const f = {
    ...org,
    roomId,
    other,
    clock,
    d,
    lounge,
    // A member with a seat and an active check-in in `room`, and `funds` points.
    async member(funds = 20, o: { room?: string; checkedIn?: boolean } = {}): Promise<Who> {
      const id = await addMember(pool, org.orgId);
      const sub = (await pool.query("select sub from members where id = $1", [id])).rows[0]
        .sub as string;
      const room = o.room ?? roomId;
      const seat = await addSeat(pool, org.orgId, room, `S${++seq}`, seq, { occupantId: id });
      if (o.checkedIn !== false)
        await pool.query(
          `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
           values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self')`,
          [org.orgId, id, seat, workDateUtc7(new Date())],
        );
      if (funds > 0)
        await insertLedgerRow(pool, org.scope, {
          memberId: id,
          amount: funds,
          source: "grant",
          ref: randomUUID(),
          reason: "seed",
          actor: "system",
        });
      return { id, sub };
    },
  };
  return f;
}
type F = Awaited<ReturnType<typeof fixture>>;

const add = (f: F, who: Who, trackId: string) =>
  addToLounge(
    pool,
    f.scope,
    who.sub,
    "member",
    "user",
    f.roomId,
    trackId,
    { requestId: null, expectedPrice: null },
    f.d,
    f.lounge,
  );
const skip = (
  f: F,
  who: { sub: string },
  itemId: string,
  o: {
    expectedPrice?: number | null;
    access?: "member" | "super_admin";
    room?: string;
    scope?: F["scope"];
  } = {},
) =>
  skipLoungeItem(
    pool,
    o.scope ?? f.scope,
    who.sub,
    o.access ?? "member",
    "user",
    o.room ?? f.roomId,
    itemId,
    { expectedPrice: o.expectedPrice ?? null },
    f.d,
    f.lounge,
  );

const items = (f: F) => f.lounge.get(f.orgId, f.roomId)?.items ?? [];
const rows = async (f: F, source = "music_refund") =>
  (
    await pool.query(
      "select member_id, amount, ref from points_ledger where org_id = $1 and source = $2 order by amount, ref",
      [f.orgId, source],
    )
  ).rows;
const amounts = async (f: F) => (await rows(f)).map((r) => r.amount as number);
const ledgerCount = async (f: F) =>
  Number(
    (await pool.query("select count(*) from points_ledger where org_id = $1", [f.orgId])).rows[0]
      .count,
  );
const read = (
  f: F,
  db: { query: (t: string, v: unknown[]) => Promise<unknown> } = pool,
  lounge = f.lounge,
) => readMusic(db as never, f.scope, "admin", f.roomId, f.d, lounge);
const failing = (): pg.Pool =>
  new Proxy(pool, {
    get(t, p) {
      if (p === "query")
        return (text: string, v: unknown[]) =>
          /insert into points_ledger/.test(text)
            ? Promise.reject(new Error("boom secret"))
            : t.query(text, v);
      const v = Reflect.get(t, p);
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
const errSpy = () => vi.spyOn(console, "error").mockImplementation(() => {});
const LOGGED = [[JSON.stringify({ event: "lounge_refund_failed" })]];

/** Queue price 4: the head (a) is playing (cut short), b and c are pending. Returns members, tracks and items. */
async function lineup(f: F, n = 3) {
  await pool.query("update points_settings set music_queue_price = 4 where org_id = $1", [f.orgId]);
  const out: { who: Who; track: string; item: ReturnType<typeof items>[number] }[] = [];
  for (let i = 0; i < n; i++) {
    const who = await f.member();
    const track = await addTrack(f.orgId, i + 1);
    const r = await add(f, who, track);
    expect(r.ok).toBe(true);
    out.push({ who, track, item: items(f).find((x) => x.trackId === track)! });
  }
  f.clock.t += 500;
  signal.mockReset();
  return out;
}
const admin = async (f: F) => {
  const id = await addMember(pool, f.orgId);
  return (await pool.query("select sub from members where id = $1", [id])).rows[0].sub as string;
};
/** Moves the fixture's clock across the end of today's work date, after adding with the head 15 s from it. */
async function nearMidnight(f: F, n = 3) {
  f.clock.t = endOfWorkDate(workDateUtc7(new Date())) - 15_000;
  const l = await lineup(f, n);
  f.clock.t = endOfWorkDate(workDateUtc7(new Date())) + 1000;
  return l;
}

describe("hide and delete", () => {
  it("hide: pending item full, playing head half, other tracks untouched", async () => {
    const f = await fixture();
    const [a, b, c] = await lineup(f);
    await setTrackHidden(pool, f.scope, SUB, b!.track, true);
    await setTrackHidden(pool, f.scope, SUB, a!.track, true);
    expect(await rows(f)).toEqual(
      expect.arrayContaining([
        { member_id: a!.who.id, amount: 2, ref: a!.item.id },
        { member_id: b!.who.id, amount: 4, ref: b!.item.id },
      ]),
    );
    expect(await rows(f)).toHaveLength(2);
    expect(items(f).map((x) => x.id)).toEqual([c!.item.id]);
  });

  it("delete (uploader's own item): the uploader's own pending item is refunded in full (A1)", async () => {
    const f = await fixture();
    await pool.query("update points_settings set music_queue_price = 4 where org_id = $1", [
      f.orgId,
    ]);
    const up = await f.member();
    const other = await f.member();
    // Track `t` is uploaded by `up`; `other` queues a filler track first, so the filler is the head and `up`'s item is pending.
    const own = await pool.query(
      `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
         licence_confirmed_by, licence_confirmed_at, uploaded_by)
       values ($1, 'Own', 'A', 'mp3', 10000, 10, $2, $3, $4, now(), $4) returning id`,
      [f.orgId, `drive${randomUUID().replaceAll("-", "")}`, "d".repeat(64), up.sub],
    );
    const t = own.rows[0].id as string;
    const filler = await addTrack(f.orgId, 9);
    await add(f, other, filler);
    f.clock.t += 500;
    await add(f, up, t);
    await pool.query("update points_settings set music_queue_price = 4 where org_id = $1", [
      f.orgId,
    ]);
    const itemUp = items(f).find((x) => x.trackId === t)!;
    // `up` deletes their own track: the pending item is refunded in full (price 4); the filler head is untouched.
    const drive = { get: async () => ({ deleteFile: async () => {} }) } as never;
    const r = await deleteTrack(pool, drive, f.scope, { sub: up.sub, isAdmin: false }, t);
    expect(r.ok).toBe(true);
    expect(items(f).map((x) => x.trackId)).toEqual([filler]);
    expect(await rows(f)).toEqual([{ member_id: up.id, amount: 4, ref: itemUp.id }]);
  });

  it("delete by uploader: another member's pending item full, another member's playing head half, queue empty", async () => {
    const f = await fixture();
    await pool.query("update points_settings set music_queue_price = 4 where org_id = $1", [
      f.orgId,
    ]);
    const up = await f.member();
    const x = await f.member();
    const y = await f.member();
    const upTrack = async (i: number, hash: string) =>
      (
        await pool.query(
          `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
             licence_confirmed_by, licence_confirmed_at, uploaded_by)
           values ($1, $2, 'A', 'mp3', 10000, 10, $3, $4, $5, now(), $5) returning id`,
          [f.orgId, `U${i}`, `drive${randomUUID().replaceAll("-", "")}`, hash.repeat(64), up.sub],
        )
      ).rows[0].id as string;
    const t1 = await upTrack(1, "e");
    const t2 = await upTrack(2, "f");
    expect((await add(f, x, t1)).ok).toBe(true);
    expect((await add(f, y, t2)).ok).toBe(true);
    const i1 = items(f).find((i) => i.trackId === t1)!;
    const i2 = items(f).find((i) => i.trackId === t2)!;
    f.clock.t += 500;
    const drive = { get: async () => ({ deleteFile: async () => {} }) } as never;
    const del = (t: string) =>
      deleteTrack(pool, drive, f.scope, { sub: up.sub, isAdmin: false }, t);
    expect((await del(t2)).ok).toBe(true);
    expect(items(f).map((i) => i.id)).toEqual([i1.id]);
    expect(await rows(f)).toEqual([{ member_id: y.id, amount: 4, ref: i2.id }]);
    expect((await del(t1)).ok).toBe(true);
    expect(items(f)).toEqual([]);
    expect(await rows(f)).toEqual([
      { member_id: x.id, amount: 2, ref: i1.id },
      { member_id: y.id, amount: 4, ref: i2.id },
    ]);
  });
});

describe("room paths", () => {
  it("disable via disableRoom: pending full, playing half; repeat disable writes nothing", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    const sub = await admin(f);
    expect((await disableRoom(pool, f.scope, sub, f.roomId)).ok).toBe(true);
    expect(await rows(f)).toEqual([
      { member_id: a!.who.id, amount: 2, ref: a!.item.id },
      { member_id: b!.who.id, amount: 4, ref: b!.item.id },
    ]);
    expect(items(f)).toEqual([]);
    const n = await ledgerCount(f);
    await disableRoom(pool, f.scope, sub, f.roomId);
    expect(await ledgerCount(f)).toBe(n);
  });

  it("unmark via updateRoom: pending full, playing half, one music signal", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    const sub = await admin(f);
    const r = await updateRoom(pool, f.scope, sub, f.roomId, { musicLounge: false });
    expect(r.ok).toBe(true);
    expect(await rows(f)).toEqual([
      { member_id: a!.who.id, amount: 2, ref: a!.item.id },
      { member_id: b!.who.id, amount: 4, ref: b!.item.id },
    ]);
    expect(items(f)).toEqual([]);
    expect(signal.mock.calls.filter((c) => c[2] === "music")).toHaveLength(1);
  });

  it("room delete via deleteRoom: pending full, playing half", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    const sub = await admin(f);
    expect((await deleteRoom(pool, f.scope, sub, f.roomId, true)).ok).toBe(true);
    expect(await rows(f)).toEqual([
      { member_id: a!.who.id, amount: 2, ref: a!.item.id },
      { member_id: b!.who.id, amount: 4, ref: b!.item.id },
    ]);
    expect(items(f)).toEqual([]);
  });

  it("not-a-lounge and disabled read backstops refund (readMusic)", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    await pool.query("update rooms set music_lounge = false where id = $1", [f.roomId]);
    expect((await read(f)).ok).toBe(true);
    expect(items(f)).toEqual([]);
    expect((await rows(f)).map((r) => r.ref)).toEqual([a!.item.id, b!.item.id]);
    const g = await fixture();
    const [c] = await lineup(g, 1);
    await pool.query("update seats set occupant_id = null where org_id = $1", [g.orgId]);
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      g.roomId,
      await admin(g),
    ]);
    expect((await read(g)).ok).toBe(true);
    expect(await rows(g)).toEqual([{ member_id: c!.who.id, amount: 2, ref: c!.item.id }]);
  });
});

describe("deactivated members", () => {
  it("deactivated owner: no row on hide, clear and day end", async () => {
    const hide = await fixture();
    const [a1, b1] = await lineup(hide, 2);
    await pool.query("update members set status = 'deactivated' where id = $1", [b1!.who.id]);
    await setTrackHidden(pool, hide.scope, SUB, b1!.track, true);
    expect(await rows(hide)).toEqual([]);
    expect(items(hide).map((x) => x.id)).toEqual([a1!.item.id]);

    const clear = await fixture();
    const [, b2] = await lineup(clear, 2);
    await pool.query("update members set status = 'deactivated' where id = $1", [b2!.who.id]);
    await clearLounge(pool, clear.scope, clear.roomId, clear.d, clear.lounge);
    expect(await rows(clear)).toHaveLength(1);

    const day = await fixture();
    const [, b3, c3] = await nearMidnight(day);
    await pool.query("update members set status = 'deactivated' where id = $1", [c3!.who.id]);
    await read(day);
    expect((await rows(day)).map((r) => r.member_id)).toEqual([b3!.who.id]);
  });

  it("deactivated adder trimmed by the read backstop: no row, item gone", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    await pool.query("update members set status = 'deactivated' where id = $1", [b!.who.id]);
    await read(f);
    expect(items(f).map((x) => x.id)).toEqual([a!.item.id]);
    expect(await rows(f)).toEqual([]);
  });
});

describe("day end", () => {
  it("day end via GET: ended-before-midnight nothing, playing-at-midnight half, rest full, one signal, key gone", async () => {
    const f = await fixture();
    const [, b, c] = await nearMidnight(f);
    const r = await read(f);
    expect(r.ok && r.value.queue).toEqual([]);
    expect(await rows(f)).toEqual([
      { member_id: b!.who.id, amount: 2, ref: b!.item.id },
      { member_id: c!.who.id, amount: 4, ref: c!.item.id },
    ]);
    expect(signal.mock.calls.filter((x) => x[2] === "music")).toHaveLength(1);
    expect(f.lounge.get(f.orgId, f.roomId)).toBeUndefined();
  });

  it("second read issues no ledger insert", async () => {
    const f = await fixture();
    await nearMidnight(f);
    await read(f);
    const sql: string[] = [];
    const spy = {
      query: (t: string, v: unknown[]) => (sql.push(t), pool.query(t, v)),
    };
    await read(f, spy);
    expect(sql.filter((t) => /insert into points_ledger/.test(t))).toEqual([]);
  });

  it("item already refunded hits day end: nothing written", async () => {
    const f = await fixture();
    const [, b, c] = await nearMidnight(f);
    await writeMusicRefunds(pool, f.scope, [
      { memberId: b!.who.id, itemId: b!.item.id, trackId: b!.track, amount: 1 },
    ]);
    await read(f);
    expect(await rows(f)).toEqual([
      { member_id: b!.who.id, amount: 1, ref: b!.item.id },
      { member_id: c!.who.id, amount: 4, ref: c!.item.id },
    ]);
  });

  it("day end via add (F1): stale queue in store, add with the clock past midnight after the normalize, stale items refunded, new item queued", async () => {
    const f = await fixture();
    const [, b, c] = await nearMidnight(f);
    const d = await f.member();
    const t = await addTrack(f.orgId, 7);
    // The add's normalize sees the queue before midnight; the clock then passes it.
    const end = endOfWorkDate(workDateUtc7(new Date()));
    f.clock.t = end - 1000;
    let calls = 0;
    f.d.now = () => (++calls <= 1 ? end - 1000 : end + 1000);
    const r = await add(f, d, t);
    expect(r.ok).toBe(true);
    expect(items(f).map((x) => x.trackId)).toEqual([t]);
    const got = await rows(f);
    expect(got.map((x) => x.ref).sort()).toEqual([b!.item.id, c!.item.id].sort());
    expect(got).toEqual([
      { member_id: b!.who.id, amount: 2, ref: b!.item.id },
      { member_id: c!.who.id, amount: 4, ref: c!.item.id },
    ]);
  });
});

describe("refund write rules", () => {
  it("skip then hide of the same item: one music_refund row (the skip's half)", async () => {
    const f = await fixture();
    await pool.query("update points_settings set music_skip_price = 2 where org_id = $1", [
      f.orgId,
    ]);
    const [a, b] = await lineup(f, 2);
    const before = f.lounge.get(f.orgId, f.roomId)!;
    const r = await skipLoungeItem(
      pool,
      f.scope,
      b!.who.sub,
      "member",
      "user",
      f.roomId,
      a!.item.id,
      { expectedPrice: 2 },
      f.d,
      f.lounge,
    );
    expect(r.ok && r.value.skipped).toBe(true);
    f.lounge.set(f.orgId, f.roomId, before);
    await setTrackHidden(pool, f.scope, SUB, a!.track, true);
    expect(await rows(f)).toEqual([{ member_id: a!.who.id, amount: 2, ref: a!.item.id }]);
  });

  it("failing refund write: same result, queue cleared, one bare log line", async () => {
    const bad = failing();
    const spy = errSpy();
    try {
      const day = await fixture();
      await nearMidnight(day);
      const r = await read(day, bad);
      expect(r.ok && r.value.queue).toEqual([]);
      expect(day.lounge.get(day.orgId, day.roomId)).toBeUndefined();
      expect(spy.mock.calls).toEqual(LOGGED);
      spy.mockClear();

      const dis = await fixture();
      await lineup(dis, 2);
      expect((await disableRoom(bad, dis.scope, await admin(dis), dis.roomId)).ok).toBe(true);
      expect(items(dis)).toEqual([]);
      expect(spy.mock.calls).toEqual(LOGGED);
      spy.mockClear();

      const un = await fixture();
      await lineup(un, 2);
      expect(
        (await updateRoom(bad, un.scope, await admin(un), un.roomId, { musicLounge: false })).ok,
      ).toBe(true);
      expect(items(un)).toEqual([]);
      expect(spy.mock.calls).toEqual(LOGGED);
      spy.mockClear();

      const del = await fixture();
      await lineup(del, 2);
      expect((await deleteRoom(bad, del.scope, await admin(del), del.roomId, true)).ok).toBe(true);
      expect(items(del)).toEqual([]);
      expect(spy.mock.calls).toEqual(LOGGED);
      spy.mockClear();

      const hide = await fixture();
      const [a, b] = await lineup(hide, 2);
      expect((await setTrackHidden(bad, hide.scope, SUB, b!.track, true)).ok).toBe(true);
      expect(items(hide).map((x) => x.id)).toEqual([a!.item.id]);
      expect(spy.mock.calls).toEqual(LOGGED);
      expect(await rows(hide)).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("points off: drop still refunds", async () => {
    const f = await fixture();
    const [, b] = await lineup(f, 2);
    await pool.query("update points_settings set enabled = false where org_id = $1", [f.orgId]);
    await setTrackHidden(pool, f.scope, SUB, b!.track, true);
    expect(await rows(f)).toEqual([{ member_id: b!.who.id, amount: 4, ref: b!.item.id }]);
  });

  it("uploaded item: refund = queue price only", async () => {
    const f = await fixture();
    const [a, b] = await lineup(f, 2);
    // The item's `paid` is the queue price; the upload price lives only in its own ledger row and is never refunded.
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, -9, 'music_upload', $3, 'upload price', 'system')`,
      [f.orgId, b!.who.id, randomUUID()],
    );
    await setTrackHidden(pool, f.scope, SUB, b!.track, true);
    expect(await rows(f)).toEqual([{ member_id: b!.who.id, amount: 4, ref: b!.item.id }]);
    expect(await rows(f, "music_upload")).toHaveLength(1);
    expect(a).toBeTruthy();
  });

  it("fresh store (restart): read writes nothing", async () => {
    const f = await fixture();
    await nearMidnight(f);
    const n = await ledgerCount(f);
    const r = await read(f, pool, createLoungeStore());
    expect(r.ok).toBe(true);
    expect(await ledgerCount(f)).toBe(n);
    expect(await rows(f)).toEqual([]);
  });

  it("other org's lounge untouched by hide in this org", async () => {
    const f1 = await fixture();
    const f2 = await fixture();
    f2.lounge = f1.lounge;
    globalThis.__simapLounge = f1.lounge;
    const [a1, b1] = await lineup(f1, 2);
    const [a2, b2] = await lineup(f2, 2);
    await setTrackHidden(pool, f1.scope, SUB, b1!.track, true);
    expect(await rows(f1)).toEqual([{ member_id: b1!.who.id, amount: 4, ref: b1!.item.id }]);
    expect(await rows(f2)).toEqual([]);
    expect(items(f2).map((x) => x.id)).toEqual([a2!.item.id, b2!.item.id]);
    expect(a1).toBeTruthy();
  });
});
