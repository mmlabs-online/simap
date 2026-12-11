import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteTrack } from "./library";
import { getPlayback } from "./playback-store";
import { controlJukebox, dropJukebox, readMusic } from "./playback";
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
});

let clock = 1_000_000;
const mk = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock });
const SUB = randomUUID();

async function fixture(o: { jukebox?: boolean; durations?: number[]; disabled?: boolean } = {}) {
  const org = newOrg();
  const roomId = await addRoom(pool, org.orgId, "J01");
  await pool.query("select map_items_seed($1)", [org.orgId]);
  if (o.jukebox ?? true) {
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 1, 1, 0, 'jukebox')`,
      [org.orgId, roomId],
    );
  }
  if (o.disabled)
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      roomId,
      SUB,
    ]);
  const ids: string[] = [];
  for (const [i, d] of (o.durations ?? []).entries()) {
    const r = await pool.query(
      `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
         licence_confirmed_by, licence_confirmed_at, uploaded_by)
       values ($1, $2, 'mp3', $3, 10, $4, $5, $6, now(), $6) returning id`,
      [org.orgId, `T${i}`, d, `drive${randomUUID().replaceAll("-", "")}`, "c".repeat(64), SUB],
    );
    ids.push(r.rows[0].id);
    await pool.query(
      "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, $4)",
      [org.orgId, roomId, r.rows[0].id, i],
    );
  }
  return { ...org, roomId, ids };
}

describe("read and refusals", () => {
  it("another org's room is 404; a User and a disabled room is 404; an Admin read of it is stopped", async () => {
    const f = await fixture({ durations: [1000], disabled: true });
    const other = newOrg();
    const d = mk();
    expect(await readMusic(pool, other.scope, "admin", f.roomId, d)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(await readMusic(pool, f.scope, "user", f.roomId, d)).toMatchObject({ status: 404 });
    const r = await readMusic(pool, f.scope, "admin", f.roomId, d);
    expect(r.ok && r.value.status).toBe("stopped");
    expect(await controlJukebox(pool, other.scope, f.roomId, { kind: "play" }, d)).toMatchObject({
      status: 404,
    });
  });

  it("no jukebox fixture: controls give 409 no_jukebox, read is hasJukebox:false and stopped", async () => {
    const f = await fixture({ jukebox: false, durations: [1000] });
    const d = mk();
    for (const c of [
      { kind: "play" },
      { kind: "pause" },
      { kind: "skip", trackId: f.ids[0]! },
      { kind: "pick", currentTrackId: null, trackId: f.ids[0]! },
    ] as const) {
      expect(await controlJukebox(pool, f.scope, f.roomId, c, d)).toMatchObject({
        status: 409,
        code: "no_jukebox",
      });
    }
    const r = await readMusic(pool, f.scope, "user", f.roomId, d);
    expect(r.ok && r.value).toMatchObject({ hasJukebox: false, status: "stopped" });
  });

  it("play with no entries is 409 playlist_empty; play on a disabled room is 422 room_disabled", async () => {
    const f = await fixture({ durations: [] });
    expect(await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, mk())).toMatchObject({
      status: 409,
      code: "playlist_empty",
    });
    const g = await fixture({ durations: [1000], disabled: true });
    expect(await controlJukebox(pool, g.scope, g.roomId, { kind: "play" }, mk())).toMatchObject({
      status: 422,
      code: "room_disabled",
    });
  });
});

describe("controls with a fake clock", () => {
  it("play, pause, skip and pick; idempotent repeats leave the store and signals unchanged", async () => {
    const f = await fixture({ durations: [10_000, 20_000, 30_000] });
    const [a, b, c] = f.ids as [string, string, string];
    const d = mk();
    const run = (control: Parameters<typeof controlJukebox>[3]) =>
      controlJukebox(pool, f.scope, f.roomId, control, d);
    const play = await run({ kind: "play" });
    expect(play.ok && play.value).toMatchObject({
      status: "playing",
      startedAtMs: clock,
      serverTimeMs: clock,
    });
    expect(play.ok && play.value.track?.id).toBe(a);
    const before = d.store.get(f.orgId, f.roomId);
    signal.mockReset();
    await run({ kind: "play" });
    await run({ kind: "skip", trackId: c });
    await run({ kind: "pick", currentTrackId: a, trackId: a });
    expect(d.store.get(f.orgId, f.roomId)).toEqual(before);
    expect(signal).not.toHaveBeenCalled();

    clock += 4000;
    const paused = await run({ kind: "pause" });
    expect(paused.ok && paused.value).toMatchObject({ status: "paused", pausedOffsetMs: 4000 });
    clock += 60_000;
    await run({ kind: "pause" });
    const resumed = await run({ kind: "play" });
    expect(resumed.ok && resumed.value.startedAtMs).toBe(clock - 4000);
    const skipped = await run({ kind: "skip", trackId: a });
    expect(skipped.ok && skipped.value.track?.id).toBe(b);
    const picked = await run({ kind: "pick", currentTrackId: b, trackId: c });
    expect(picked.ok && picked.value.track?.id).toBe(c);
    expect(await run({ kind: "pick", currentTrackId: c, trackId: randomUUID() })).toMatchObject({
      status: 404,
    });
    expect(signal).toHaveBeenCalledTimes(4);
  });

  it("a read after a track's duration shows the next track; after the last, the first", async () => {
    const f = await fixture({ durations: [10_000, 20_000] });
    const d = mk();
    await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    clock += 10_500;
    let r = await readMusic(pool, f.scope, "user", f.roomId, d);
    expect(r.ok && r.value.track?.id).toBe(f.ids[1]);
    expect(r.ok && r.value.startedAtMs).toBe(clock - 500);
    expect(r.ok && r.value.serverTimeMs).toBe(clock);
    clock += 20_000;
    r = await readMusic(pool, f.scope, "user", f.roomId, d);
    expect(r.ok && r.value.track?.id).toBe(f.ids[0]);
    expect(r.ok && r.value.playlist.map((t) => t.id)).toEqual(f.ids);
  });

  it("play after a stop resumes the entry that was current; after dropJukebox it starts the first", async () => {
    const f = await fixture({ durations: [10_000, 20_000] });
    const d = mk();
    await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    await controlJukebox(pool, f.scope, f.roomId, { kind: "skip", trackId: f.ids[0]! }, d);
    d.store.set(f.orgId, f.roomId, { status: "stopped", resumeTrackId: f.ids[1]! });
    const r = await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    expect(r.ok && r.value.track?.id).toBe(f.ids[1]);
    await dropJukebox(pool, f.scope, f.roomId, d);
    const r2 = await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    expect(r2.ok && r2.value.track?.id).toBe(f.ids[0]);
  });
});

describe("track delete and the jukebox", () => {
  it("deleting the playing track moves to the next entry with one music signal; deleting a non-playing entry keeps the current track", async () => {
    const f = await fixture({ durations: [10000, 10000, 10000] });
    const [t0, t1, t2] = f.ids as [string, string, string];
    const deps = getPlayback();
    const list = f.ids.map((trackId) => ({ trackId, durationMs: 10000 }));
    const started = Date.now() - 100;
    deps.store.set(f.orgId, f.roomId, {
      status: "playing",
      trackId: t1,
      startedAtMs: started,
      list,
    });
    const d = { deleteFile: vi.fn(async () => {}) };
    const actor = { sub: SUB, isAdmin: true };
    expect((await deleteTrack(pool, () => d as never, f.scope, actor, t2)).ok).toBe(true);
    expect(deps.store.get(f.orgId, f.roomId)).toMatchObject({ trackId: t1, startedAtMs: started });
    signal.mockReset();
    const before = Date.now();
    expect((await deleteTrack(pool, () => d as never, f.scope, actor, t1)).ok).toBe(true);
    const s = deps.store.get(f.orgId, f.roomId);
    expect(s).toMatchObject({ status: "playing", trackId: t0 });
    expect(s?.status === "playing" && s.startedAtMs).toBeGreaterThanOrEqual(before);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(f.orgId, f.roomId, "music");
  });

  it("a tombstoned track's entry (left by plain SQL) is not in the room's tracks", async () => {
    const f = await fixture({ durations: [1000, 1000] });
    await pool.query(
      "update music_tracks set deleted_at = now(), deleted_by = uploaded_by where id = $1",
      [f.ids[0]],
    );
    const r = await readMusic(pool, f.scope, "admin", f.roomId, mk());
    expect(r.ok && r.value.playlist.map((t) => t.id)).toEqual([f.ids[1]]);
  });
});
