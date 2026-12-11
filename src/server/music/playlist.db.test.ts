import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { setTrackHidden } from "./library";
import { controlJukebox } from "./playback";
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
});

let clock = 1_000_000;
const mk = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock });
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

async function addJukebox(orgId: string, roomId: string) {
  await pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, 1, 1, 0, 'jukebox')`,
    [orgId, roomId],
  );
}

/** `listed` tracks already on the playlist in order, `spare` more tracks in the library. */
async function fixture(
  o: { jukebox?: boolean; disabled?: boolean; listed?: number; spare?: number } = {},
) {
  const org = newOrg();
  const roomId = await addRoom(pool, org.orgId, "J01");
  await pool.query("select map_items_seed($1)", [org.orgId]);
  if (o.jukebox ?? true) await addJukebox(org.orgId, roomId);
  if (o.disabled)
    await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [
      roomId,
      SUB,
    ]);
  const ids: string[] = [];
  for (let i = 0; i < (o.listed ?? 0); i++) {
    const id = await addTrack(org.orgId, i);
    ids.push(id);
    await pool.query(
      "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, $4)",
      [org.orgId, roomId, id, i],
    );
  }
  const spare: string[] = [];
  for (let i = 0; i < (o.spare ?? 0); i++) spare.push(await addTrack(org.orgId, 1000 + i));
  return { ...org, roomId, ids, spare };
}

type F = Awaited<ReturnType<typeof fixture>>;
const rows = async (f: F, roomId = f.roomId) =>
  (
    await pool.query(
      "select track_id, position from jukebox_playlist_entries where org_id = $1 and room_id = $2 order by position",
      [f.orgId, roomId],
    )
  ).rows as { track_id: string; position: number }[];
const dense = async (f: F, roomId = f.roomId) => {
  const r = await rows(f, roomId);
  expect(r.map((x) => x.position)).toEqual(r.map((_, i) => i));
  return r.map((x) => x.track_id);
};
const audits = async (f: F) =>
  (
    await pool.query(
      "select action, entity, entity_id, meta from audit_log where org_id = $1 and action like 'jukebox.%' order by created_at, id",
      [f.orgId],
    )
  ).rows;
const edit = (f: F, e: Parameters<typeof editPlaylist>[4], d = mk(), roomId = f.roomId) =>
  editPlaylist(pool, f.scope, SUB, roomId, e, d);
const refusal = (status: number, code: string) => ({ ok: false, status, code });

describe("happy path and refusals", () => {
  it("Admin add appends, remove closes the gap, reorder applies the order; each DTO matches the rows", async () => {
    const f = await fixture({ spare: 3 });
    const [a, b, c] = f.spare as [string, string, string];
    const d = mk();
    for (const t of [a, b, c]) {
      const r = await edit(f, { kind: "add", trackId: t }, d);
      expect(r.ok && r.value.playlist.map((x) => x.id)).toEqual(await dense(f));
    }
    expect(await dense(f)).toEqual([a, b, c]);
    const rm = await edit(f, { kind: "remove", trackId: a }, d);
    expect(rm.ok && rm.value.playlist.map((x) => x.id)).toEqual([b, c]);
    expect(await dense(f)).toEqual([b, c]);
    const ro = await edit(f, { kind: "reorder", trackIds: [c, b] }, d);
    expect(ro.ok && ro.value.playlist.map((x) => x.id)).toEqual([c, b]);
    expect(await dense(f)).toEqual([c, b]);
  });

  it("another org's room is 404; another org's track is 404; no jukebox is 409 on all three, even for a hidden track", async () => {
    const f = await fixture({ spare: 1 });
    const other = newOrg();
    const t = f.spare[0]!;
    expect(
      await editPlaylist(pool, other.scope, SUB, f.roomId, { kind: "add", trackId: t }, mk()),
    ).toMatchObject(refusal(404, "not_found"));
    const g = await fixture({ spare: 1 });
    expect(await edit(f, { kind: "add", trackId: g.spare[0]! })).toMatchObject(
      refusal(404, "not_found"),
    );
    expect(await edit(f, { kind: "add", trackId: randomUUID() })).toMatchObject(
      refusal(404, "not_found"),
    );
    const n = await fixture({ jukebox: false });
    const hidden = await addTrack(n.orgId, 5, true);
    for (const e of [
      { kind: "add", trackId: hidden },
      { kind: "remove", trackId: hidden },
      { kind: "reorder", trackIds: [] as string[] },
    ] as const) {
      expect(await edit(n, e)).toMatchObject(refusal(409, "no_jukebox"));
    }
    expect(await audits(n)).toHaveLength(0);
  });

  it("a disabled room with a jukebox accepts edits and stays stopped", async () => {
    const f = await fixture({ disabled: true, spare: 2 });
    const [a, b] = f.spare as [string, string];
    const d = mk();
    await edit(f, { kind: "add", trackId: a }, d);
    await edit(f, { kind: "add", trackId: b }, d);
    await edit(f, { kind: "reorder", trackIds: [b, a] }, d);
    const r = await edit(f, { kind: "remove", trackId: a }, d);
    expect(r.ok && r.value.status).toBe("stopped");
    expect(await dense(f)).toEqual([b]);
  });
});

describe("no-ops and limits", () => {
  it("duplicate add, absent remove and the same order: 200, no row change, no audit, no signal", async () => {
    const f = await fixture({ listed: 2, spare: 1 });
    const before = await rows(f);
    const d = mk();
    for (const e of [
      { kind: "add", trackId: f.ids[0]! },
      { kind: "remove", trackId: f.spare[0]! },
      { kind: "remove", trackId: randomUUID() },
      { kind: "reorder", trackIds: f.ids },
    ] as const) {
      expect((await edit(f, e, d)).ok).toBe(true);
    }
    expect(await rows(f)).toEqual(before);
    expect(await audits(f)).toHaveLength(0);
    expect(signal).not.toHaveBeenCalled();
  });

  it("100 entries: a new track is 409 playlist_full, an existing one is a 200 no-op", async () => {
    const f = await fixture({ listed: 100, spare: 1 });
    expect(await edit(f, { kind: "add", trackId: f.spare[0]! })).toMatchObject(
      refusal(409, "playlist_full"),
    );
    expect((await edit(f, { kind: "add", trackId: f.ids[7]! })).ok).toBe(true);
    expect(await rows(f)).toHaveLength(100);
  });

  it("a hidden track is 422 track_hidden; hide then show does not restore its entry", async () => {
    const f = await fixture({ listed: 1, spare: 1 });
    const hidden = await addTrack(f.orgId, 9, true);
    expect(await edit(f, { kind: "add", trackId: hidden })).toMatchObject(
      refusal(422, "track_hidden"),
    );
    const t = f.ids[0]!;
    expect((await setTrackHidden(pool, f.scope, SUB, t, true)).ok).toBe(true);
    expect((await setTrackHidden(pool, f.scope, SUB, t, false)).ok).toBe(true);
    expect(await rows(f)).toEqual([]);
  });

  it("adding a deleted track is 404 not_found", async () => {
    const f = await fixture({ listed: 1, spare: 1 });
    await pool.query(
      "update music_tracks set deleted_at = now(), deleted_by = uploaded_by where id = $1",
      [f.spare[0]],
    );
    expect(await edit(f, { kind: "add", trackId: f.spare[0]! })).toMatchObject(
      refusal(404, "not_found"),
    );
    expect(await dense(f)).toEqual(f.ids);
  });

  it("a stale reorder (missing, extra or concurrently added id) is 409 playlist_changed", async () => {
    const f = await fixture({ listed: 2, spare: 1 });
    const [a, b] = f.ids as [string, string];
    for (const trackIds of [[a], [a, b, f.spare[0]!], [a, f.spare[0]!], [a, b, a]]) {
      expect(await edit(f, { kind: "reorder", trackIds })).toMatchObject(
        refusal(409, "playlist_changed"),
      );
    }
    expect(await dense(f)).toEqual([a, b]);
  });
});

describe("audit and signals", () => {
  it("one audit row and one music signal per committed edit, stopped and playing", async () => {
    const f = await fixture({ spare: 3, listed: 1 });
    const [a] = f.ids as [string];
    const [b, c] = f.spare as [string, string];
    const d = mk();
    await edit(f, { kind: "add", trackId: b }, d);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenLastCalledWith(f.orgId, f.roomId, "music");
    await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    signal.mockReset();
    await edit(f, { kind: "add", trackId: c }, d);
    await edit(f, { kind: "reorder", trackIds: [c, b, a] }, d);
    await edit(f, { kind: "remove", trackId: b }, d);
    expect(signal).toHaveBeenCalledTimes(3);
    const a1 = await audits(f);
    expect(a1.map((x) => x.action)).toEqual([
      "jukebox.playlist_add",
      "jukebox.playlist_add",
      "jukebox.playlist_reorder",
      "jukebox.playlist_remove",
    ]);
    expect(a1.every((x) => x.entity === "room" && x.entity_id === f.roomId)).toBe(true);
    expect(a1[0].meta).toEqual({ trackId: b, position: 1, size: 2 });
    expect(a1[2].meta).toEqual({ size: 3 });
    expect(a1[3].meta).toEqual({ trackId: b, position: 1, size: 2 });
  });

  it("removing the playing entry plays the next one from now, with one signal", async () => {
    const f = await fixture({ listed: 3 });
    const [a, b, c] = f.ids as [string, string, string];
    const d = mk();
    await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    signal.mockReset();
    clock += 1000;
    const r = await edit(f, { kind: "remove", trackId: a }, d);
    expect(r.ok && r.value).toMatchObject({ status: "playing", startedAtMs: clock });
    expect(r.ok && r.value.track?.id).toBe(b);
    expect(signal).toHaveBeenCalledTimes(1);
    // remove the last playing entry: wraps to the first
    await controlJukebox(pool, f.scope, f.roomId, { kind: "skip", trackId: b }, d);
    await controlJukebox(
      pool,
      f.scope,
      f.roomId,
      { kind: "pick", currentTrackId: b, trackId: c },
      d,
    );
    const w = await edit(f, { kind: "remove", trackId: c }, d);
    expect(w.ok && w.value.track?.id).toBe(b);
    // removing the only entry stops
    const s = await edit(f, { kind: "remove", trackId: b }, d);
    expect(s.ok && s.value.status).toBe("stopped");
    expect(d.store.get(f.orgId, f.roomId)).toEqual({ status: "stopped", resumeTrackId: b });
  });

  it("reorder while playing keeps the current track and startedAtMs", async () => {
    const f = await fixture({ listed: 3 });
    const [a, b, c] = f.ids as [string, string, string];
    const d = mk();
    await controlJukebox(pool, f.scope, f.roomId, { kind: "play" }, d);
    const r = await edit(f, { kind: "reorder", trackIds: [c, b, a] }, d);
    expect(r.ok && r.value).toMatchObject({ status: "playing", startedAtMs: clock });
    expect(r.ok && r.value.track?.id).toBe(a);
  });
});

describe("concurrency", () => {
  it("add and hide of the same track: no deadlock, positions dense, the entry never survives a hide", async () => {
    for (let i = 0; i < 5; i++) {
      const f = await fixture({ listed: 2, spare: 1 });
      const t = f.spare[0]!;
      const [add] = await Promise.all([
        edit(f, { kind: "add", trackId: t }),
        setTrackHidden(pool, f.scope, SUB, t, true),
      ]);
      expect(add.ok || (!add.ok && add.code === "track_hidden")).toBe(true);
      const ids = await dense(f);
      expect(ids).not.toContain(t);
      expect(ids).toHaveLength(2);
    }
  });

  it("remove and reorder of one room: each is 200 or playlist_changed, positions dense", async () => {
    for (let i = 0; i < 5; i++) {
      const f = await fixture({ listed: 3 });
      const [a, b, c] = f.ids as [string, string, string];
      const rs = await Promise.all([
        edit(f, { kind: "remove", trackId: a }),
        edit(f, { kind: "reorder", trackIds: [c, b, a] }),
      ]);
      for (const r of rs) expect(r.ok || (!r.ok && r.code === "playlist_changed")).toBe(true);
      await dense(f);
    }
  });

  it("two adds of different tracks at 99 entries: one 200, one playlist_full, 100 dense rows", async () => {
    const f = await fixture({ listed: 99, spare: 2 });
    const rs = await Promise.all(f.spare.map((t) => edit(f, { kind: "add", trackId: t })));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([refusal(409, "playlist_full")]);
    expect(await dense(f)).toHaveLength(100);
  });

  it("a burst of adds, removes, reorders and hides over two rooms: no error, positions dense", async () => {
    const f = await fixture({ listed: 4, spare: 6 });
    const room2 = await addRoom(pool, f.orgId, "J02");
    await addJukebox(f.orgId, room2);
    const [l0, l1, l2, l3] = f.ids as [string, string, string, string];
    const s = f.spare;
    const rs = await Promise.all([
      edit(f, { kind: "add", trackId: s[0]! }),
      edit(f, { kind: "add", trackId: s[1]! }, mk(), room2),
      edit(f, { kind: "add", trackId: s[2]! }, mk(), room2),
      edit(f, { kind: "remove", trackId: l0 }),
      edit(f, { kind: "reorder", trackIds: [l3, l2, l1, l0] }),
      edit(f, { kind: "add", trackId: l1 }, mk(), room2),
      edit(f, { kind: "remove", trackId: s[1]! }, mk(), room2),
      setTrackHidden(pool, f.scope, SUB, l2, true),
      setTrackHidden(pool, f.scope, SUB, s[2]!, true),
      edit(f, { kind: "add", trackId: s[3]! }),
    ]);
    for (const r of rs) {
      expect(r.ok || (!r.ok && ["playlist_changed", "track_hidden"].includes(r.code))).toBe(true);
    }
    await dense(f);
    await dense(f, room2);
  });
});
