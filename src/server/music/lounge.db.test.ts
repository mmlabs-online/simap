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
      `insert into presence (org_id, member_id, seat_id, work_date, checked_in_at, source)
       values ($1, $2, $3, $4::date, now(), 'self')`,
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

const add = (
  f: F,
  who: { sub: string },
  trackId: string,
  o: { access?: "member" | "super_admin"; tier?: "user" | "manager" | "admin"; room?: string } = {},
) =>
  addToLounge(
    pool,
    f.scope,
    who.sub,
    o.access ?? "member",
    o.tier ?? "user",
    o.room ?? f.roomId,
    trackId,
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
      await addToLounge(pool, foreign.scope, me.sub, "member", "user", f.roomId, t, f.d, f.lounge),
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
    const r = await addToLounge(pool, f.scope, u.sub, "member", "user", f.roomId, t, f.d, lounge);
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
      await addToLounge(pool, f.scope, who.sub, "member", "user", f.roomId, t, f.d, lounge);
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
    await addToLounge(pool, f.scope, u.sub, "member", "user", f.roomId, t, f.d, lounge);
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
