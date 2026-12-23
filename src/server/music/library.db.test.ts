import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addRoom,
  assertTestDb,
  newOrg,
  testEmail,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";
import {
  deleteTrack,
  getTrackAudio,
  listTracks,
  lockTrackForPlaylistAdd,
  renameTrack,
  setTrackHidden,
  uploadTrack,
} from "./library";
import { withTx } from "@/server/db/tx";
import { getPlayback } from "./playback-store";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const SUB = randomUUID();
/** The org library limit (D239): 2 GiB, written out so a change of the constant fails here. */
const LIMIT = 2 * 1024 ** 3;

function drive(barrier?: () => Promise<void>) {
  const uploadOrgFile = vi.fn(async () => {
    await barrier?.();
    return { id: `drive${randomUUID().replaceAll("-", "")}`, size: 1, mimeType: "x" };
  });
  const deleteFile = vi.fn(async () => {});
  return { uploadOrgFile, deleteFile, getter: () => ({ uploadOrgFile, deleteFile }) as never };
}

const input = (n = 4, extra: Record<string, unknown> = {}) => ({
  bytes: new Uint8Array(n).fill(9),
  format: "mp3" as const,
  durationMs: 1000,
  title: "Song",
  artist: "Band",
  ...extra,
});

async function insertTrack(
  orgId: string,
  o: {
    sizeBytes?: number;
    hidden?: boolean;
    title?: string;
    uploadedBy?: string;
    deleted?: boolean;
  } = {},
): Promise<string> {
  const r = await pool.query(
    `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by, hidden, deleted_at, deleted_by)
     values ($1, $2, 'mp3', 1000, $3, $4, $5, $6, now(), $6, $7,
       case when $8::boolean then now() end, case when $8::boolean then $6::uuid end) returning id`,
    [
      orgId,
      o.title ?? "Track",
      o.sizeBytes ?? 1000,
      `drive${randomUUID().replaceAll("-", "")}`,
      "b".repeat(64),
      o.uploadedBy ?? SUB,
      o.hidden ?? false,
      o.deleted ?? false,
    ],
  );
  return r.rows[0].id;
}

const addEntry = (orgId: string, roomId: string, trackId: string, position: number) =>
  pool.query(
    "insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, $4)",
    [orgId, roomId, trackId, position],
  );
const positions = async (orgId: string, roomId: string) =>
  (
    await pool.query(
      "select track_id, position from jukebox_playlist_entries where org_id = $1 and room_id = $2 order by position",
      [orgId, roomId],
    )
  ).rows.map((r) => [r.track_id, r.position]);
const audits = async (orgId: string, action: string) =>
  (await pool.query("select * from audit_log where org_id = $1 and action = $2", [orgId, action]))
    .rows;

describe("listTracks source", () => {
  it("listTracks mine and memberQuota", async () => {
    const o = newOrg();
    const other = newOrg();
    const OTHER_SUB = randomUUID();
    const lounge = async (orgId: string, by: string, size: number, extra = "") => {
      const id = await insertTrack(orgId, { sizeBytes: size, uploadedBy: by });
      await pool.query(`update music_tracks set source = 'lounge' ${extra} where id = $1`, [id]);
      return id;
    };
    const mine = await lounge(o.orgId, SUB, 10);
    await lounge(o.orgId, SUB, 100).then((id) =>
      pool.query("update music_tracks set hidden = true where id = $1", [id]),
    );
    await lounge(o.orgId, SUB, 1000, ", deleted_at = now(), deleted_by = uploaded_by");
    await insertTrack(o.orgId, { sizeBytes: 10_000 });
    await lounge(o.orgId, OTHER_SUB, 100_000);
    await lounge(other.orgId, SUB, 1_000_000);
    const admin = await listTracks(pool, o.scope, { includeHidden: true, sub: SUB });
    expect(admin.memberQuota).toEqual({ usedBytes: 110, limitBytes: 500 * 1024 * 1024 });
    expect(admin.tracks.filter((t) => t.mine).length).toBe(3);
    const member = await listTracks(pool, o.scope, { includeHidden: false, sub: OTHER_SUB });
    expect(member.tracks.filter((t) => t.mine).length).toBe(1);
    expect(member.memberQuota?.usedBytes).toBe(100_000);
    expect(admin.tracks.find((t) => t.id === mine)?.mine).toBe(true);
  });

  it("returns source for admin and lounge rows", async () => {
    const o = newOrg();
    const d = drive();
    const r = await uploadTrack(pool, d.getter, o.scope, SUB, input(4));
    expect(r.ok).toBe(true);
    await pool.query(
      `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
         licence_confirmed_by, licence_confirmed_at, uploaded_by, source)
       values ($1, 'L', 'mp3', 1000, 1, $2, $3, $4, now(), $4, 'lounge')`,
      [o.orgId, `drive${randomUUID().replaceAll("-", "")}`, "b".repeat(64), SUB],
    );
    const l = await listTracks(pool, o.scope, { includeHidden: true, sub: SUB });
    expect(l.tracks.map((t) => [t.title, t.source]).sort()).toEqual([
      ["L", "lounge"],
      ["Song", "admin"],
    ]);
  });
});

describe("uploadTrack", () => {
  it("inserts the row with licence_confirmed_by = sub and an audit row music.upload", async () => {
    const o = newOrg();
    const d = drive();
    const r = await uploadTrack(pool, d.getter, o.scope, SUB, input(4));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      title: "Song",
      artist: "Band",
      sizeBytes: 4,
      durationMs: 1000,
      hidden: false,
    });
    const row = (await pool.query("select * from music_tracks where org_id = $1", [o.orgId]))
      .rows[0];
    expect(row.licence_confirmed_by).toBe(SUB);
    expect(row.uploaded_by).toBe(SUB);
    expect(row.source).toBe("admin");
    expect(row.licence_confirmed_at).toBeInstanceOf(Date);
    expect(row.etag).toBe(createHash("sha256").update(new Uint8Array(4).fill(9)).digest("hex"));
    const a = await audits(o.orgId, "music.upload");
    expect(a).toHaveLength(1);
    expect(a[0].entity_id).toBe(r.value.id);
    expect(a[0].actor_sub).toBe(SUB);
    expect(a[0].meta).toEqual({
      format: "mp3",
      sizeBytes: 4,
      durationMs: 1000,
      licenceConfirmed: true,
    });
  });

  it("usedBytes counts hidden tracks; reaching exactly 2 GiB is ok, one byte more is library_full with no Drive call", async () => {
    const o = newOrg();
    await insertTrack(o.orgId, { sizeBytes: LIMIT - 10, hidden: true });
    const d = drive();
    expect((await uploadTrack(pool, d.getter, o.scope, SUB, input(10))).ok).toBe(true);
    expect((await listTracks(pool, o.scope, { includeHidden: true, sub: SUB })).usedBytes).toBe(
      LIMIT,
    );
    const d2 = drive();
    expect(await uploadTrack(pool, d2.getter, o.scope, SUB, input(1))).toEqual({
      ok: false,
      status: 409,
      code: "library_full",
    });
    expect(d2.uploadOrgFile).not.toHaveBeenCalled();
  });

  it("two concurrent uploads that each fit alone but not together: exactly one 201, one library_full, its Drive file deleted", async () => {
    const o = newOrg();
    await insertTrack(o.orgId, { sizeBytes: LIMIT - 6 });
    let arrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    const d = drive(async () => {
      if (++arrived === 2) release();
      await gate;
    });
    const rs = await Promise.all([
      uploadTrack(pool, d.getter, o.scope, SUB, input(4)),
      uploadTrack(pool, d.getter, o.scope, SUB, input(4)),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, status: 409, code: "library_full" }]);
    expect(d.deleteFile).toHaveBeenCalledTimes(1);
    expect(
      (await listTracks(pool, o.scope, { includeHidden: true, sub: SUB })).tracks,
    ).toHaveLength(2);
  });
});

describe("listTracks", () => {
  it("Admin sees hidden, a member does not; another org's tracks are never listed; newest first", async () => {
    const a = newOrg();
    const b = newOrg();
    const t1 = await insertTrack(a.orgId, { title: "Shown" });
    const t2 = await insertTrack(a.orgId, { title: "Hidden", hidden: true });
    await insertTrack(b.orgId, { title: "Other" });
    const adm = await listTracks(pool, a.scope, { includeHidden: true, sub: SUB });
    expect(adm.tracks.map((t) => t.id).sort()).toEqual([t1, t2].sort());
    expect(adm.limitBytes).toBe(LIMIT);
    const mem = await listTracks(pool, a.scope, { includeHidden: false, sub: SUB });
    expect(mem.tracks.map((t) => t.id)).toEqual([t1]);
    expect(mem.usedBytes).toBe(2000);
    expect(JSON.stringify(adm)).not.toMatch(/driveFileId|etag/);
  });
});

describe("listTracks uploadedByName", () => {
  it("is the same org's member display name; null without a member; another org's same sub is ignored", async () => {
    const a = newOrg();
    const b = newOrg();
    const named = await insertTrack(a.orgId, { title: "Named" });
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, $3, $4)",
      [a.orgId, SUB, testEmail(), "Nguyễn Văn Ánh"],
    );
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, $3, $4)",
      [b.orgId, SUB, testEmail(), "Other Org Person"],
    );
    const orphan = await insertTrack(b.orgId, { title: "Orphan" });
    await pool.query("delete from members where org_id = $1", [b.orgId]);
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, $3, $4)",
      [b.orgId, randomUUID(), testEmail(), "Someone Else"],
    );
    const la = await listTracks(pool, a.scope, { includeHidden: true, sub: SUB });
    expect(la.tracks.find((t) => t.id === named)?.uploadedByName).toBe("Nguyễn Văn Ánh");
    const lb = await listTracks(pool, b.scope, { includeHidden: true, sub: SUB });
    expect(lb.tracks.find((t) => t.id === orphan)?.uploadedByName).toBeNull();
  });
});

describe("listTracks uploadedByDeactivated", () => {
  it("true for a deactivated member's track (name still returned), false for active or no member row", async () => {
    const o = newOrg();
    const gone = randomUUID();
    const active = randomUUID();
    const none = randomUUID();
    const ids = {
      gone: await insertTrack(o.orgId, { uploadedBy: gone }),
      active: await insertTrack(o.orgId, { uploadedBy: active }),
      none: await insertTrack(o.orgId, { uploadedBy: none }),
    };
    for (const [sub, name, status] of [
      [gone, "Nguyễn Văn Ánh", "deactivated"],
      [active, "Active One", "active"],
    ] as const) {
      await pool.query(
        "insert into members (org_id, sub, email, display_name, status) values ($1, $2, $3, $4, $5)",
        [o.orgId, sub, testEmail(), name, status],
      );
    }
    const l = await listTracks(pool, o.scope, { includeHidden: true, sub: SUB });
    const by = (id: string) => l.tracks.find((t) => t.id === id)!;
    expect(by(ids.gone)).toMatchObject({
      uploadedByDeactivated: true,
      uploadedByName: "Nguyễn Văn Ánh",
    });
    expect(by(ids.active).uploadedByDeactivated).toBe(false);
    expect(by(ids.none)).toMatchObject({ uploadedByDeactivated: false, uploadedByName: null });
  });
});

describe("renameTrack", () => {
  it("changes title/artist with an audit of field names only; equal values write no audit; another org is 404", async () => {
    const o = newOrg();
    const id = await insertTrack(o.orgId, { title: "Old" });
    const r = await renameTrack(pool, o.scope, SUB, id, { title: "New", artist: "Who" });
    expect(r).toMatchObject({ ok: true, value: { title: "New", artist: "Who" } });
    const a = await audits(o.orgId, "music.rename");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({ fields: ["title", "artist"] });
    expect((await renameTrack(pool, o.scope, SUB, id, { title: "New", artist: "Who" })).ok).toBe(
      true,
    );
    expect(await audits(o.orgId, "music.rename")).toHaveLength(1);
    const cleared = await renameTrack(pool, o.scope, SUB, id, { artist: null });
    expect(cleared).toMatchObject({ ok: true, value: { artist: null, title: "New" } });
    expect(await renameTrack(pool, newOrg().scope, SUB, id, { title: "X" })).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});

describe("setTrackHidden", () => {
  it("hide deletes the track's entries in every room, renumbers densely, keeps the row and drive_file_id, audits counts, no Drive call", async () => {
    const o = newOrg();
    const [t0, t1, t2, t3] = await Promise.all([1, 2, 3, 4].map(() => insertTrack(o.orgId)));
    const before = (await pool.query("select drive_file_id from music_tracks where id = $1", [t1]))
      .rows[0];
    const r1 = await addRoom(pool, o.orgId, "R1");
    const r2 = await addRoom(pool, o.orgId, "R2");
    for (const [i, t] of [t0, t1, t2, t3].entries()) await addEntry(o.orgId, r1, t, i);
    await addEntry(o.orgId, r2, t1, 0);
    await addEntry(o.orgId, r2, t0, 1);
    const r = await setTrackHidden(pool, o.scope, SUB, t1, true);
    expect(r).toMatchObject({ ok: true, value: { id: t1, hidden: true } });
    expect(await positions(o.orgId, r1)).toEqual([
      [t0, 0],
      [t2, 1],
      [t3, 2],
    ]);
    expect(await positions(o.orgId, r2)).toEqual([[t0, 0]]);
    const row = (
      await pool.query("select drive_file_id, hidden from music_tracks where id = $1", [t1])
    ).rows[0];
    expect(row).toEqual({ drive_file_id: before.drive_file_id, hidden: true });
    const a = await audits(o.orgId, "music.hide");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({ entriesRemoved: 2, rooms: 2 });
  });

  it("leaves another org's playlist entries alone; another org's id is 404", async () => {
    const a = newOrg();
    const b = newOrg();
    const ta = await insertTrack(a.orgId);
    const tb = await insertTrack(b.orgId);
    const rb = await addRoom(pool, b.orgId, "RB");
    await addEntry(b.orgId, rb, tb, 0);
    expect(await setTrackHidden(pool, a.scope, SUB, tb, true)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect((await setTrackHidden(pool, a.scope, SUB, ta, true)).ok).toBe(true);
    expect(await positions(b.orgId, rb)).toEqual([[tb, 0]]);
    expect(
      (await pool.query("select hidden from music_tracks where id = $1", [tb])).rows[0].hidden,
    ).toBe(false);
  });

  it("repeat hide and repeat show return 200 with no second audit row; show does not restore entries", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId);
    const room = await addRoom(pool, o.orgId, "R1");
    await addEntry(o.orgId, room, t, 0);
    expect((await setTrackHidden(pool, o.scope, SUB, t, true)).ok).toBe(true);
    expect(await setTrackHidden(pool, o.scope, SUB, t, true)).toMatchObject({
      ok: true,
      value: { hidden: true },
    });
    expect(await audits(o.orgId, "music.hide")).toHaveLength(1);
    expect(await setTrackHidden(pool, o.scope, SUB, t, false)).toMatchObject({
      ok: true,
      value: { hidden: false },
    });
    expect(await setTrackHidden(pool, o.scope, SUB, t, false)).toMatchObject({ ok: true });
    expect(await audits(o.orgId, "music.show")).toHaveLength(1);
    expect(await positions(o.orgId, room)).toEqual([]);
  });
});

describe("lockTrackForPlaylistAdd", () => {
  it("hidden is 422 track_hidden; another org or unknown is 404; shown is ok", async () => {
    const o = newOrg();
    const shown = await insertTrack(o.orgId);
    const hidden = await insertTrack(o.orgId, { hidden: true });
    const run = (scope: typeof o.scope, id: string) =>
      withTx(pool, (c) => lockTrackForPlaylistAdd(c, scope, id));
    expect(await run(o.scope, shown)).toEqual({ ok: true, value: null });
    expect(await run(o.scope, hidden)).toEqual({ ok: false, status: 422, code: "track_hidden" });
    expect(await run(newOrg().scope, shown)).toMatchObject({ status: 404 });
    expect(await run(o.scope, randomUUID())).toMatchObject({ status: 404 });
    expect(await run(o.scope, "nope")).toMatchObject({ status: 404 });
  });
});

describe("setTrackHidden moves a playing jukebox on (db)", () => {
  afterEach(() => {
    globalThis.__simapPlayback = undefined;
  });

  it("hiding the playing track moves to the next entry, starting now; hiding another keeps the current one", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "J01");
    await pool.query("select map_items_seed($1)", [o.orgId]);
    await pool.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, 1, 1, 0, 'jukebox')`,
      [o.orgId, room],
    );
    const [t0, t1, t2] = await Promise.all([1, 2, 3].map(() => insertTrack(o.orgId)));
    for (const [i, t] of [t0, t1, t2].entries()) await addEntry(o.orgId, room, t!, i);
    const deps = getPlayback();
    const list = [t0, t1, t2].map((t) => ({ trackId: t!, durationMs: 1000 }));
    const started = Date.now() - 100;
    deps.store.set(o.orgId, room, { status: "playing", trackId: t1!, startedAtMs: started, list });
    await setTrackHidden(pool, o.scope, SUB, t2!, true);
    expect(deps.store.get(o.orgId, room)).toMatchObject({ trackId: t1, startedAtMs: started });
    const before = Date.now();
    await setTrackHidden(pool, o.scope, SUB, t1!, true);
    const s = deps.store.get(o.orgId, room);
    expect(s).toMatchObject({ status: "playing", trackId: t0 });
    expect(s?.status === "playing" && s.startedAtMs).toBeGreaterThanOrEqual(before);
  });
});

describe("setTrackHidden takes the simap.jukebox lock", () => {
  it("a hide waits on a held org lock and completes after release; a show does not wait", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId);
    const u = await insertTrack(o.orgId, { hidden: true });
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.jukebox:' || $1::text, 0))",
        [o.orgId],
      );
      expect((await setTrackHidden(pool, o.scope, SUB, u, false)).ok).toBe(true);
      let done = false;
      const hide = setTrackHidden(pool, o.scope, SUB, t, true).then((r) => {
        done = true;
        return r;
      });
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      expect(done).toBe(false);
      await holder.query("commit");
      expect((await hide).ok).toBe(true);
    } finally {
      holder.release();
    }
  });
});

describe("deleteTrack", () => {
  const OTHER = randomUUID();
  const admin = { sub: SUB, isAdmin: true };
  const row = async (id: string) =>
    (await pool.query("select * from music_tracks where id = $1", [id])).rows[0];

  it("Admin deletes another member's shown and hidden track: tombstone set, audit fields kept, Drive file removed after the commit", async () => {
    const o = newOrg();
    const shown = await insertTrack(o.orgId, {
      uploadedBy: OTHER,
      title: "Sóng gió",
      sizeBytes: 77,
    });
    const hidden = await insertTrack(o.orgId, { uploadedBy: OTHER, hidden: true });
    const before = await row(shown);
    const d = drive();
    let tombstonedAtDrive: unknown;
    d.deleteFile.mockImplementation(async () => {
      tombstonedAtDrive = (await row(shown)).deleted_at;
    });
    expect(await deleteTrack(pool, d.getter, o.scope, admin, shown)).toEqual({
      ok: true,
      value: { id: shown },
    });
    expect(await deleteTrack(pool, d.getter, o.scope, admin, hidden)).toEqual({
      ok: true,
      value: { id: hidden },
    });
    const after = await row(shown);
    expect(after.deleted_at).toBeInstanceOf(Date);
    expect(after.deleted_by).toBe(SUB);
    expect(after).toMatchObject({
      title: "Sóng gió",
      artist: before.artist,
      uploaded_by: OTHER,
      licence_confirmed_by: before.licence_confirmed_by,
      drive_file_id: before.drive_file_id,
      hidden: false,
    });
    expect((await row(hidden)).hidden).toBe(true);
    expect(d.deleteFile).toHaveBeenCalledTimes(2);
    expect(d.deleteFile).toHaveBeenCalledWith(before.drive_file_id);
    expect(tombstonedAtDrive).toBeInstanceOf(Date);
  });

  it("the uploader as a non-Admin with no check-in deletes their own (shown and hidden)", async () => {
    const o = newOrg();
    const a = await insertTrack(o.orgId, { uploadedBy: OTHER });
    const b = await insertTrack(o.orgId, { uploadedBy: OTHER, hidden: true });
    const d = drive();
    const me = { sub: OTHER, isAdmin: false };
    expect((await deleteTrack(pool, d.getter, o.scope, me, a)).ok).toBe(true);
    expect((await deleteTrack(pool, d.getter, o.scope, me, b)).ok).toBe(true);
    expect((await row(a)).deleted_by).toBe(OTHER);
    expect((await row(b)).deleted_at).toBeInstanceOf(Date);
  });

  it("another member's live track is 422 not_allowed: no tombstone, no entry removed, no audit, no Drive call", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "R1");
    const t = await insertTrack(o.orgId, { uploadedBy: OTHER });
    const hidden = await insertTrack(o.orgId, { uploadedBy: OTHER, hidden: true });
    await addEntry(o.orgId, room, t, 0);
    const d = drive();
    for (const id of [t, hidden])
      expect(
        await deleteTrack(pool, d.getter, o.scope, { sub: randomUUID(), isAdmin: false }, id),
      ).toEqual({ ok: false, status: 422, code: "not_allowed" });
    expect((await row(t)).deleted_at).toBeNull();
    expect(await positions(o.orgId, room)).toEqual([[t, 0]]);
    expect(await audits(o.orgId, "music.delete")).toHaveLength(0);
    expect(d.deleteFile).not.toHaveBeenCalled();
  });

  it("another org's id is 404 for Admin and for the uploader's sub; unknown and non-canonical ids are 404; the other row is untouched", async () => {
    const o = newOrg();
    const other = newOrg();
    const t = await insertTrack(other.orgId, { uploadedBy: OTHER });
    const d = drive();
    for (const actor of [admin, { sub: OTHER, isAdmin: false }]) {
      expect(await deleteTrack(pool, d.getter, o.scope, actor, t)).toMatchObject({ status: 404 });
    }
    expect(await deleteTrack(pool, d.getter, o.scope, admin, randomUUID())).toMatchObject({
      status: 404,
    });
    expect(await deleteTrack(pool, d.getter, o.scope, admin, "nope")).toMatchObject({
      status: 404,
    });
    expect((await row(t)).deleted_at).toBeNull();
    expect(d.deleteFile).not.toHaveBeenCalled();
  });

  it("removes the track's entries in every room of the org, renumbers densely, leaves another org's entries", async () => {
    const o = newOrg();
    const [t0, t1, t2] = await Promise.all([1, 2, 3].map(() => insertTrack(o.orgId)));
    const r1 = await addRoom(pool, o.orgId, "R1");
    const r2 = await addRoom(pool, o.orgId, "R2");
    for (const [i, t] of [t0, t1, t2].entries()) await addEntry(o.orgId, r1, t!, i);
    await addEntry(o.orgId, r2, t1!, 0);
    await addEntry(o.orgId, r2, t0!, 1);
    const x = newOrg();
    const xt = await insertTrack(x.orgId);
    const xr = await addRoom(pool, x.orgId, "X1");
    await addEntry(x.orgId, xr, xt, 0);
    expect((await deleteTrack(pool, drive().getter, o.scope, admin, t1!)).ok).toBe(true);
    expect(await positions(o.orgId, r1)).toEqual([
      [t0, 0],
      [t2, 1],
    ]);
    expect(await positions(o.orgId, r2)).toEqual([[t0, 0]]);
    expect(await positions(x.orgId, xr)).toEqual([[xt, 0]]);
  });

  it("frees quota: usedBytes drops by size_bytes and an upload that was library_full now succeeds", async () => {
    const o = newOrg();
    const big = await insertTrack(o.orgId, { sizeBytes: LIMIT - 10 });
    await insertTrack(o.orgId, { sizeBytes: 10, hidden: true });
    const d = drive();
    expect((await uploadTrack(pool, d.getter, o.scope, SUB, input(5))).ok).toBe(false);
    expect((await deleteTrack(pool, d.getter, o.scope, admin, big)).ok).toBe(true);
    expect((await listTracks(pool, o.scope, { includeHidden: true, sub: SUB })).usedBytes).toBe(10);
    expect((await uploadTrack(pool, d.getter, o.scope, SUB, input(5))).ok).toBe(true);
  });

  it("a Drive delete failure still returns 200, the tombstone stays, and the log line is only event + driveFileId", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId, { title: "Secret title" });
    const fileId = (await row(t)).drive_file_id;
    const d = drive();
    d.deleteFile.mockRejectedValue(new Error("boom Secret title"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await deleteTrack(pool, d.getter, o.scope, admin, t)).ok).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(spy.mock.calls[0]![0] as string)).toEqual({
        event: "music_drive_delete_failed",
        driveFileId: fileId,
      });
    } finally {
      spy.mockRestore();
    }
    expect((await row(t)).deleted_at).toBeInstanceOf(Date);
  });

  it("a tombstoned track is 404 everywhere: not listed, audio (also with a matching If-None-Match, no Drive call), rename, hide, show, playlist add", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId, { deleted: true });
    const d = drive();
    for (const includeHidden of [true, false])
      expect((await listTracks(pool, o.scope, { includeHidden, sub: SUB })).tracks).toEqual([]);
    const openFile = vi.fn();
    const etag = `"${"b".repeat(64)}"`;
    for (const ifNoneMatch of [null, etag])
      for (const isAdmin of [true, false])
        expect(
          await getTrackAudio(pool, () => ({ openFile }) as never, o.scope, t, {
            isAdmin,
            ifNoneMatch,
          }),
        ).toMatchObject({ ok: false, status: 404 });
    expect(openFile).not.toHaveBeenCalled();
    expect(await renameTrack(pool, o.scope, SUB, t, { title: "x" })).toMatchObject({ status: 404 });
    expect(await setTrackHidden(pool, o.scope, SUB, t, true)).toMatchObject({ status: 404 });
    expect(await setTrackHidden(pool, o.scope, SUB, t, false)).toMatchObject({ status: 404 });
    expect(await withTx(pool, (c) => lockTrackForPlaylistAdd(c, o.scope, t))).toMatchObject({
      status: 404,
    });
    // No update path clears a tombstone.
    expect((await row(t)).deleted_at).toBeInstanceOf(Date);
    expect(d.deleteFile).not.toHaveBeenCalled();
  });

  it("a repeat delete by Admin or the uploader is 200 { id }: deleted_at unchanged, one audit row, no second Drive call", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId, { uploadedBy: OTHER });
    const d = drive();
    expect((await deleteTrack(pool, d.getter, o.scope, admin, t)).ok).toBe(true);
    const at = (await row(t)).deleted_at;
    for (const actor of [admin, { sub: OTHER, isAdmin: false }])
      expect(await deleteTrack(pool, d.getter, o.scope, actor, t)).toEqual({
        ok: true,
        value: { id: t },
      });
    expect((await row(t)).deleted_at).toEqual(at);
    expect((await row(t)).deleted_by).toBe(SUB);
    expect(await audits(o.orgId, "music.delete")).toHaveLength(1);
    expect(d.deleteFile).toHaveBeenCalledTimes(1);
  });

  it("a repeat delete by a non-Admin non-owner is 404", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId, { uploadedBy: OTHER, deleted: true });
    expect(
      await deleteTrack(pool, drive().getter, o.scope, { sub: randomUUID(), isAdmin: false }, t),
    ).toMatchObject({ ok: false, status: 404, code: "not_found" });
  });

  it("writes one music.delete audit row: entity music_track, entityId id, meta without the uploader", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "R1");
    const t = await insertTrack(o.orgId, { title: "Sóng gió", sizeBytes: 321, uploadedBy: OTHER });
    await addEntry(o.orgId, room, t, 0);
    expect((await deleteTrack(pool, drive().getter, o.scope, admin, t)).ok).toBe(true);
    const a = await audits(o.orgId, "music.delete");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ entity: "music_track", entity_id: t, actor_sub: SUB });
    expect(a[0].meta).toEqual({
      title: "Sóng gió",
      sizeBytes: 321,
      entriesRemoved: 1,
      rooms: 1,
      own: false,
    });
  });

  it("takes the simap.jukebox lock: waits on a held org lock and completes after release", async () => {
    const o = newOrg();
    const t = await insertTrack(o.orgId);
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query(
        "select pg_advisory_xact_lock(hashtextextended('simap.jukebox:' || $1::text, 0))",
        [o.orgId],
      );
      let done = false;
      const del = deleteTrack(pool, drive().getter, o.scope, admin, t).then((r) => {
        done = true;
        return r;
      });
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      expect(done).toBe(false);
      await holder.query("commit");
      expect((await del).ok).toBe(true);
    } finally {
      holder.release();
    }
  });
});
