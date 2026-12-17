import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { disableRoom } from "@/server/rooms/disable";
import { deleteTrack, setTrackHidden } from "./library";
import { addToLounge, removeFromLounge } from "./lounge";
import { createLoungeStore, getLounge } from "./lounge-store";
import { controlJukebox, readMusic } from "./playback";
import { createPlaybackStore, createRoomQueue } from "./playback-store";
import { editPlaylist } from "./playlist";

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

// The real clock: hide and disable use the global deps, and tracks last 10 s, so nothing ends during a test.
const deps = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: Date.now });
const SUB = randomUUID();

async function addTrack(orgId: string, i: number, hidden = false): Promise<string> {
  const r = await pool.query(
    `insert into music_tracks (org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by, hidden)
     values ($1, $2, 'A', 'mp3', 10000, 10, $3, $4, $5, now(), $5, $6) returning id`,
    [orgId, `T${i}`, `drive${randomUUID().replaceAll("-", "")}`, "c".repeat(64), SUB, hidden],
  );
  return r.rows[0].id;
}

/** A member with a seat in `roomId` and an active check-in there (or none). */
async function sitter(orgId: string, roomId: string, code: string, seq: number, checkedIn = true) {
  const id = await addMember(pool, orgId);
  const sub = (await pool.query("select sub from members where id = $1", [id])).rows[0]
    .sub as string;
  const seat = await addSeat(pool, orgId, roomId, code, seq, { occupantId: id });
  if (checkedIn) {
    await pool.query(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self')`,
      [orgId, id, seat, workDateUtc7(new Date())],
    );
  }
  return { id, sub };
}

async function fixture() {
  const org = newOrg();
  const roomId = await addRoom(pool, org.orgId, "L01", { seatCounter: 40 });
  await pool.query("update rooms set music_lounge = true where id = $1", [roomId]);
  const other = await addRoom(pool, org.orgId, "R02", { seatCounter: 40 });
  return { ...org, roomId, other, lounge: createLoungeStore(), d: deps() };
}
type F = Awaited<ReturnType<typeof fixture>>;

const NO_OPTS = { requestId: null, expectedPrice: null };
const add = (
  f: F,
  who: { sub: string },
  trackId: string,
  o: {
    access?: "member" | "super_admin";
    tier?: "user" | "manager" | "admin";
    room?: string;
    opts?: { requestId: string | null; expectedPrice: number | null };
  } = {},
) =>
  addToLounge(
    pool,
    f.scope,
    who.sub,
    o.access ?? "member",
    o.tier ?? "user",
    o.room ?? f.roomId,
    trackId,
    o.opts ?? NO_OPTS,
    f.d,
    f.lounge,
  );
const refusal = (status: number, code: string) => ({ ok: false, status, code });
const queueOf = (f: F) => f.lounge.get(f.orgId, f.roomId)?.items.map((i) => i.trackId) ?? [];

describe("add: refusal order", () => {
  it("returns each documented code and never touches the queue or signals", async () => {
    const f = await fixture();
    const t = await addTrack(f.orgId, 1);
    const me = await sitter(f.orgId, f.roomId, "L01", 1);

    expect(await add(f, me, t, { room: randomUUID() })).toMatchObject(refusal(404, "not_found"));
    const foreign = newOrg();
    expect(
      await addToLounge(
        pool,
        foreign.scope,
        me.sub,
        "member",
        "user",
        f.roomId,
        t,
        NO_OPTS,
        f.d,
        f.lounge,
      ),
    ).toMatchObject(refusal(404, "not_found"));
    expect(await add(f, me, t, { room: f.other })).toMatchObject(refusal(409, "not_a_lounge"));
    expect(await add(f, me, t, { access: "super_admin", tier: "admin" })).toMatchObject(
      refusal(422, "not_allowed"),
    );
    expect(await add(f, { sub: randomUUID() }, t)).toMatchObject(refusal(422, "not_allowed"));

    const away = await sitter(f.orgId, f.roomId, "L01", 2, false);
    expect(await add(f, away, t)).toMatchObject(refusal(409, "not_checked_in"));
    const elsewhere = await sitter(f.orgId, f.other, "R02", 1);
    expect(await add(f, elsewhere, t)).toMatchObject(refusal(422, "not_checked_in_here"));

    expect(await add(f, me, randomUUID())).toMatchObject(refusal(404, "not_found"));
    const otherOrgTrack = await addTrack(newOrg().orgId, 2);
    expect(await add(f, me, otherOrgTrack)).toMatchObject(refusal(404, "not_found"));
    const hidden = await addTrack(f.orgId, 3, true);
    expect(await add(f, me, hidden)).toMatchObject(refusal(422, "track_hidden"));
    expect(f.lounge.size()).toBe(0);
    expect(signal).not.toHaveBeenCalled();

    expect((await add(f, me, t)).ok).toBe(true);
    expect(await add(f, me, t)).toMatchObject(refusal(409, "already_queued"));
    for (let i = 0; i < MUSIC_LIMITS.loungePerMember - 1; i++) {
      expect((await add(f, me, await addTrack(f.orgId, 10 + i))).ok).toBe(true);
    }
    expect(await add(f, me, await addTrack(f.orgId, 99))).toMatchObject(
      refusal(409, "queue_limit"),
    );
    expect(queueOf(f)).toHaveLength(MUSIC_LIMITS.loungePerMember);

    for (let k = 0; k < 4; k++) {
      const m = await sitter(f.orgId, f.roomId, "L01", 10 + k);
      for (let i = 0; i < MUSIC_LIMITS.loungePerMember; i++) {
        expect((await add(f, m, await addTrack(f.orgId, 200 + k * 10 + i))).ok).toBe(true);
      }
    }
    expect(queueOf(f)).toHaveLength(MUSIC_LIMITS.loungeQueueMax);
    const late = await sitter(f.orgId, f.roomId, "L01", 20);
    expect(await add(f, late, await addTrack(f.orgId, 500))).toMatchObject(
      refusal(409, "queue_full"),
    );
  });
});

describe("add: happy path", () => {
  it("a User, a Manager and an Admin each add; FIFO order; a checked-out member's items stay; one signal per add", async () => {
    const f = await fixture();
    const [a, b, c] = [
      await addTrack(f.orgId, 1),
      await addTrack(f.orgId, 2),
      await addTrack(f.orgId, 3),
    ];
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const m = await sitter(f.orgId, f.roomId, "L01", 2);
    const ad = await sitter(f.orgId, f.roomId, "L01", 3);
    const r1 = await add(f, u, a, { tier: "user" });
    await add(f, m, b, { tier: "manager" });
    const r3 = await add(f, ad, c, { tier: "admin" });
    expect(queueOf(f)).toEqual([a, b, c]);
    expect(r1.ok && r1.value).toMatchObject({ source: "lounge", status: "playing" });
    expect(r3.ok && r3.value.queue.map((x) => x.track.id)).toEqual([a, b, c]);
    expect(signal).toHaveBeenCalledTimes(3);

    await pool.query(
      "update presence set checked_out_at = now(), checked_out_by = 'self' where member_id = $1",
      [u.id],
    );
    const r = await readMusic(pool, f.scope, "user", f.roomId, f.d, f.lounge);
    expect(r.ok && r.value.queue.map((x) => x.track.id)).toEqual([a, b, c]);
  });
});

describe("add and upload reservations", () => {
  it("add counts an open upload reservation toward queue_limit and queue_full", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const ids = [];
    for (let i = 0; i < MUSIC_LIMITS.loungePerMember; i++) ids.push(await addTrack(f.orgId, i));
    for (let i = 0; i < MUSIC_LIMITS.loungePerMember - 1; i++) {
      expect((await add(f, u, ids[i]!)).ok).toBe(true);
    }
    const slot = f.lounge.reserve(f.orgId, f.roomId, u.id);
    expect(await add(f, u, ids.at(-1)!)).toEqual(refusal(409, "queue_limit"));
    f.lounge.release(f.orgId, f.roomId, slot);
    expect((await add(f, u, ids.at(-1)!)).ok).toBe(true);

    const g = await fixture();
    const w = await sitter(g.orgId, g.roomId, "L01", 1);
    for (let i = 0; i < MUSIC_LIMITS.loungeQueueMax; i++)
      g.lounge.reserve(g.orgId, g.roomId, `x${i}`);
    expect(await add(g, w, await addTrack(g.orgId, 1))).toEqual(refusal(409, "queue_full"));
  });
});

describe("hide, disable, deactivation", () => {
  it("add then hide: the post-commit sweep removes the item from the lounge", async () => {
    const f = await fixture();
    const t = await addTrack(f.orgId, 1);
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const lounge = getLounge();
    const r = await addToLounge(
      pool,
      f.scope,
      u.sub,
      "member",
      "user",
      f.roomId,
      t,
      NO_OPTS,
      f.d,
      lounge,
    );
    expect(r.ok).toBe(true);
    expect(lounge.get(f.orgId, f.roomId)?.items).toHaveLength(1);
    expect((await setTrackHidden(pool, f.scope, SUB, t, true)).ok).toBe(true);
    expect(lounge.get(f.orgId, f.roomId)).toBeUndefined();
    expect(await add(f, u, t)).toMatchObject(refusal(422, "track_hidden"));
  });

  it("own delete by a User removes every queue item of the track (another member's too), the head moves on, one signal", async () => {
    const f = await fixture();
    const [a, b] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const w = await sitter(f.orgId, f.roomId, "L01", 2);
    const lounge = getLounge();
    for (const [who, t] of [
      [u, a],
      [w, b],
      [w, a],
    ] as const)
      await addToLounge(
        pool,
        f.scope,
        who.sub,
        "member",
        "user",
        f.roomId,
        t,
        NO_OPTS,
        f.d,
        lounge,
      );
    signal.mockReset();
    const d = { deleteFile: vi.fn(async () => {}) };
    const r = await deleteTrack(pool, () => d as never, f.scope, { sub: SUB, isAdmin: false }, a);
    expect(r.ok).toBe(true);
    expect(lounge.get(f.orgId, f.roomId)?.items.map((i) => i.trackId)).toEqual([b]);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(f.orgId, f.roomId, "music");
  });

  it("adding a deleted track is 404 not_found; a queue item whose track was tombstoned behind the store's back is dropped on the next read", async () => {
    const f = await fixture();
    const [a, b] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    await add(f, u, a);
    await add(f, u, b);
    const tomb = (id: string) =>
      pool.query(
        "update music_tracks set deleted_at = now(), deleted_by = uploaded_by where id = $1",
        [id],
      );
    await tomb(a);
    expect(await add(f, u, a)).toMatchObject(refusal(404, "not_found"));
    const r = await readMusic(pool, f.scope, "user", f.roomId, f.d, f.lounge);
    expect(r.ok && r.value.queue.map((x) => x.track.id)).toEqual([b]);
    const c = await addTrack(f.orgId, 3);
    await tomb(c);
    expect(await add(f, u, c)).toMatchObject(refusal(404, "not_found"));
  });

  it("disable empties the queue and signals", async () => {
    const f = await fixture();
    const t = await addTrack(f.orgId, 1);
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const lounge = getLounge();
    await addToLounge(pool, f.scope, u.sub, "member", "user", f.roomId, t, NO_OPTS, f.d, lounge);
    signal.mockReset();
    expect((await disableRoom(pool, f.scope, randomUUID(), f.roomId)).ok).toBe(true);
    expect(lounge.get(f.orgId, f.roomId)).toBeUndefined();
    expect(signal).toHaveBeenCalledWith(f.orgId, f.roomId, "music");
  });

  it("a deactivated adder's items leave on the next read; the head moves to the next", async () => {
    const f = await fixture();
    const [a, b] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const w = await sitter(f.orgId, f.roomId, "L01", 2);
    await add(f, u, a);
    await add(f, w, b);
    await pool.query("update members set status = 'deactivated' where id = $1", [u.id]);
    signal.mockReset();
    const r = await readMusic(pool, f.scope, "user", f.roomId, f.d, f.lounge);
    expect(r.ok && r.value.queue.map((x) => x.track.id)).toEqual([b]);
    expect(r.ok && r.value.track?.id).toBe(b);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("Admin removal of the playing item skips to the next", async () => {
    const f = await fixture();
    const [a, b] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    await add(f, u, a);
    await add(f, u, b);
    const head = f.lounge.get(f.orgId, f.roomId)!.items[0]!.id;
    const r = await removeFromLounge(pool, f.scope, f.roomId, head, f.d, f.lounge);
    expect(r.ok && r.value?.track?.id).toBe(b);
    expect(queueOf(f)).toEqual([b]);
  });
});

describe("jukebox in a lounge", () => {
  it("GET is source lounge with hasJukebox false; play and playlist add are 409 no_jukebox; playlist rows are kept", async () => {
    const f = await fixture();
    await pool.query("select map_items_seed($1)", [f.orgId]);
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 1, 1, 0, 'jukebox')`,
      [f.orgId, f.roomId],
    );
    const t = await addTrack(f.orgId, 1);
    await pool.query(
      "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, 0)",
      [f.orgId, f.roomId, t],
    );
    const r = await readMusic(pool, f.scope, "admin", f.roomId, f.d, f.lounge);
    expect(r.ok && r.value).toMatchObject({ source: "lounge", hasJukebox: false, playlist: [] });
    expect(await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, f.d)).toMatchObject(
      refusal(409, "no_jukebox"),
    );
    const t2 = await addTrack(f.orgId, 2);
    expect(
      await editPlaylist(pool, f.scope, SUB, f.roomId, { kind: "add", trackId: t2 }, f.d),
    ).toMatchObject(refusal(409, "no_jukebox"));
    const rows = await pool.query(
      "select track_id from jukebox_playlist_entries where org_id = $1 and room_id = $2",
      [f.orgId, f.roomId],
    );
    expect(rows.rows.map((x) => x.track_id)).toEqual([t]);
  });
});

describe("add: charge (PTS-12)", () => {
  async function pointsOn(orgId: string, prices?: { queue?: number }) {
    await pool.query(
      "insert into points_settings (org_id, enabled, music_queue_price) values ($1, true, $2)",
      [orgId, prices?.queue ?? 1],
    );
  }
  async function grant(orgId: string, memberId: string, amount: number) {
    if (amount === 0) return;
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, $3, 'grant', $4, 'seed', $5)`,
      [orgId, memberId, amount, randomUUID(), SUB],
    );
  }
  const ledger = async (orgId: string) =>
    (
      await pool.query(
        "select member_id, source, amount, ref, reason, actor from points_ledger where org_id = $1 and source <> 'grant' order by created_at, id",
        [orgId],
      )
    ).rows;
  const opts = (requestId: string | null, expectedPrice: number | null = null) => ({
    requestId,
    expectedPrice,
  });
  async function setup(balance = 5) {
    const f = await fixture();
    await pointsOn(f.orgId);
    const me = await sitter(f.orgId, f.roomId, "L01", 1);
    await grant(f.orgId, me.id, balance);
    return { f, me };
  }

  it("points on: one music_queue row of -price (ref = requestId, actor sub, reason = title), item queued with paid", async () => {
    const { f, me } = await setup();
    const t = await addTrack(f.orgId, 1);
    const rid = randomUUID();
    const r = await add(f, me, t, { opts: opts(rid) });
    expect(r.ok).toBe(true);
    expect(await ledger(f.orgId)).toEqual([
      {
        member_id: me.id,
        source: "music_queue",
        amount: -1,
        ref: rid,
        reason: "T1",
        actor: me.sub,
      },
    ]);
    expect(f.lounge.get(f.orgId, f.roomId)?.items).toMatchObject([{ trackId: t, paid: 1 }]);
  });

  it("every refusal with points on writes no ledger row and leaves the queue unchanged", async () => {
    const { f, me } = await setup(100);
    const tracks = await Promise.all([...Array(11)].map((_, i) => addTrack(f.orgId, i + 1)));
    const hidden = await addTrack(f.orgId, 99, true);
    expect((await add(f, me, tracks[0]!, { opts: opts(randomUUID()) })).ok).toBe(true);
    const check = async (code: string, p: Promise<unknown>) => {
      expect(await p).toMatchObject({ ok: false, code });
      expect(await ledger(f.orgId)).toHaveLength(rows);
    };
    let rows = 1;
    await check("already_queued", add(f, me, tracks[0]!, { opts: opts(randomUUID()) }));
    await check("track_hidden", add(f, me, hidden, { opts: opts(randomUUID()) }));
    const away = await sitter(f.orgId, f.roomId, "L01", 2, false);
    await grant(f.orgId, away.id, 5);
    await check("not_checked_in", add(f, away, tracks[1]!, { opts: opts(randomUUID()) }));
    for (const t of tracks.slice(1, 10)) {
      expect((await add(f, me, t, { opts: opts(randomUUID()) })).ok).toBe(true);
      rows++;
    }
    await check("queue_limit", add(f, me, tracks[10]!, { opts: opts(randomUUID()) }));
    expect(queueOf(f)).toHaveLength(10);
    const other = await sitter(f.orgId, f.roomId, "L01", 3);
    await grant(f.orgId, other.id, 5);
    for (let i = 0; i < 40; i++) f.lounge.reserve(f.orgId, f.roomId, randomUUID());
    await check("queue_full", add(f, other, tracks[10]!, { opts: opts(randomUUID()) }));
    expect(queueOf(f)).toHaveLength(10);
  });

  it("short balance: 422 not_enough_points, no row, queue unchanged", async () => {
    const { f, me } = await setup(0);
    const t = await addTrack(f.orgId, 1);
    expect(await add(f, me, t, { opts: opts(randomUUID()) })).toMatchObject(
      refusal(422, "not_enough_points"),
    );
    expect(await ledger(f.orgId)).toEqual([]);
    expect(queueOf(f)).toEqual([]);
  });

  it("stale expectedPrice: 409 price_changed, no row, queue unchanged; the right one passes", async () => {
    const { f, me } = await setup();
    const t = await addTrack(f.orgId, 1);
    expect(await add(f, me, t, { opts: opts(randomUUID(), 2) })).toMatchObject(
      refusal(409, "price_changed"),
    );
    expect(await ledger(f.orgId)).toEqual([]);
    expect(queueOf(f)).toEqual([]);
    expect((await add(f, me, t, { opts: opts(randomUUID(), 1) })).ok).toBe(true);
    expect(await ledger(f.orgId)).toHaveLength(1);
  });

  it("re-send with the same requestId: 200, one row, one item (also after checkout)", async () => {
    const { f, me } = await setup();
    const t = await addTrack(f.orgId, 1);
    const rid = randomUUID();
    expect((await add(f, me, t, { opts: opts(rid) })).ok).toBe(true);
    const again = await add(f, me, t, { opts: opts(rid) });
    expect(again.ok).toBe(true);
    await pool.query("delete from presence where org_id = $1", [f.orgId]);
    const late = await add(f, me, t, { opts: opts(rid) });
    expect(late.ok && late.value.queue).toHaveLength(1);
    expect(await ledger(f.orgId)).toHaveLength(1);
    expect(queueOf(f)).toEqual([t]);
    expect(await add(f, me, t, { opts: opts(randomUUID()) })).toMatchObject(
      refusal(409, "not_checked_in"),
    );
  });

  it("no requestId with points on: charged once under a minted uuid ref", async () => {
    const { f, me } = await setup();
    const t = await addTrack(f.orgId, 1);
    expect((await add(f, me, t)).ok).toBe(true);
    const rows = await ledger(f.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0].ref).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  // Two room queues and two stores stand for two server instances: only the member row lock serialises them.
  const second = (f: F) => ({ d: deps(), lounge: createLoungeStore() });

  it("two parallel adds by one member in two lounges with balance 1: one ok, one not_enough_points", async () => {
    const { f, me } = await setup(1);
    const [t1, t2] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const g = { ...f, ...second(f) };
    const r = await Promise.all([
      add(f, me, t1, { opts: opts(randomUUID()) }),
      add(g, me, t2, { opts: opts(randomUUID()) }),
    ]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok)).toMatchObject([refusal(422, "not_enough_points")]);
    expect(await ledger(f.orgId)).toHaveLength(1);
  });

  it("two parallel adds with enough balance both pass (no deadlock)", async () => {
    const { f, me } = await setup(5);
    const [t1, t2] = [await addTrack(f.orgId, 1), await addTrack(f.orgId, 2)];
    const g = { ...f, ...second(f) };
    const r = await Promise.all([
      add(f, me, t1, { opts: opts(randomUUID()) }),
      add(g, me, t2, { opts: opts(randomUUID()) }),
    ]);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(await ledger(f.orgId)).toHaveLength(2);
  });

  it("price 0 and points off: no row, paid 0, expectedPrice ignored when off; no settings row is off", async () => {
    const f = await fixture();
    const me = await sitter(f.orgId, f.roomId, "L01", 1);
    const [t1, t2, t3] = [1, 2, 3].map((i) => addTrack(f.orgId, i));
    // No settings row: points off, even with a stale expectedPrice.
    expect((await add(f, me, await t1, { opts: opts(randomUUID(), 7) })).ok).toBe(true);
    await pointsOn(f.orgId, { queue: 0 });
    expect((await add(f, me, await t2, { opts: opts(randomUUID(), 0) })).ok).toBe(true);
    await pool.query(
      "update points_settings set enabled = false, music_queue_price = 5 where org_id = $1",
      [f.orgId],
    );
    expect((await add(f, me, await t3, { opts: opts(randomUUID(), 1) })).ok).toBe(true);
    expect(await ledger(f.orgId)).toEqual([]);
    expect(f.lounge.get(f.orgId, f.roomId)?.items.map((i) => i.paid)).toEqual([0, 0, 0]);
  });
});
