import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DriveError } from "@/server/drive/client";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { deleteTrack, listTracks } from "./library";
import { reserveLoungeUpload } from "./lounge";
import { replayLoungeUpload, uploadToLounge } from "./lounge-upload";
import { uploadTrackId } from "./upload-id";
import { createLoungeStore } from "./lounge-store";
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
afterEach(() => signal.mockReset());

const deps = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: Date.now });

function drive(opts: { fail?: boolean } = {}) {
  const uploadOrgFile = vi.fn(async () => {
    if (opts.fail) throw new DriveError("drive_bad_response" as never);
    return { id: `drive${randomUUID().replaceAll("-", "")}`, size: 1, mimeType: "x" };
  });
  const deleteFile = vi.fn(async () => {});
  return { uploadOrgFile, deleteFile, getter: () => ({ uploadOrgFile, deleteFile }) as never };
}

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

const reserve = (
  f: F,
  who: { sub: string },
  o: { access?: "member" | "super_admin"; room?: string; scope?: F["scope"] } = {},
) =>
  reserveLoungeUpload(
    pool,
    o.scope ?? f.scope,
    who.sub,
    o.access ?? "member",
    "user",
    o.room ?? f.roomId,
    f.d,
    f.lounge,
  );

const mp3 = (n = 4) => ({
  bytes: new Uint8Array(n).fill(7),
  durationMs: 1000,
  title: "Sóng gió",
  artist: null as string | null,
});

/** Reserve, then upload; returns the upload result or the refusal. */
async function up(
  f: F,
  who: { sub: string },
  dr: ReturnType<typeof drive>,
  n = 4,
  opts: { requestId: string | null; expectedPrice: number | null } = {
    requestId: null,
    expectedPrice: null,
  },
) {
  const r = await reserve(f, who);
  if (!r.ok) return r;
  try {
    return await uploadToLounge(
      pool,
      dr.getter,
      f.scope,
      who.sub,
      f.roomId,
      r.value,
      mp3(n),
      opts,
      f.d,
      f.lounge,
    );
  } finally {
    r.value.release();
  }
}

async function insertRow(
  orgId: string,
  sub: string,
  o: { size: number; source?: string; hidden?: boolean; deleted?: boolean },
) {
  await pool.query(
    `insert into music_tracks (org_id, title, format, duration_ms, size_bytes, drive_file_id, etag,
       licence_confirmed_by, licence_confirmed_at, uploaded_by, hidden, source, deleted_at, deleted_by)
     values ($1, 'x', 'mp3', 1000, $2, $3, $4, $5, now(), $5, $6, $7,
       case when $8::boolean then now() end, case when $8::boolean then $5::uuid end)`,
    [
      orgId,
      o.size,
      `drive${randomUUID().replaceAll("-", "")}`,
      "b".repeat(64),
      sub,
      o.hidden ?? false,
      o.source ?? "lounge",
      o.deleted ?? false,
    ],
  );
}

const counts = async (orgId: string) => ({
  tracks: Number(
    (await pool.query("select count(*) from music_tracks where org_id = $1", [orgId])).rows[0]
      .count,
  ),
  audit: Number(
    (await pool.query("select count(*) from audit_log where org_id = $1", [orgId])).rows[0].count,
  ),
});
const QUOTA = MUSIC_LIMITS.memberBytes;

describe("member upload", () => {
  it("a User uploads: lounge row with uploader and time, audit row, last queue item, one signal", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const dr = drive();
    const r = await up(f, u, dr);
    expect(r.ok).toBe(true);
    if (!r.ok || !("track" in r.value)) throw new Error("upload");
    const row = (await pool.query("select * from music_tracks where org_id = $1", [f.orgId]))
      .rows[0];
    expect(row).toMatchObject({
      uploaded_by: u.sub,
      licence_confirmed_by: u.sub,
      source: "lounge",
      format: "mp3",
    });
    expect(row.uploaded_at).toBeInstanceOf(Date);
    const a = (
      await pool.query("select * from audit_log where org_id = $1 and action = 'music.upload'", [
        f.orgId,
      ])
    ).rows;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ actor_sub: u.sub, entity_id: row.id });
    expect(a[0].meta).toEqual({
      format: "mp3",
      sizeBytes: 4,
      durationMs: 1000,
      licenceConfirmed: true,
      source: "lounge",
    });
    const lib = await listTracks(pool, f.scope, { includeHidden: false, sub: u.sub });
    expect(lib.tracks[0]).toMatchObject({
      id: row.id,
      source: "lounge",
      uploadedBy: u.sub,
      uploadedByName: "Test Member",
    });
    const q = f.lounge.get(f.orgId, f.roomId)?.items ?? [];
    expect(q.at(-1)).toMatchObject({ trackId: row.id, memberId: u.id });
    expect(r.value.state?.queue.at(-1)?.track.id).toBe(row.id);
    expect(r.value.track).toMatchObject({
      source: "lounge",
      uploadedByName: "Test Member",
      mine: true,
    });
    expect(r.value.state?.queue.at(-1)).toMatchObject({
      uploadedBy: { name: "Test Member", deactivated: false },
      uploadedAt: new Date(row.uploaded_at).toISOString(),
    });
    expect(signal).toHaveBeenCalledTimes(1);
    expect(f.lounge.reserved(f.orgId, f.roomId)).toEqual([]);
  });

  it("preflight refusals write nothing and never call Drive", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const away = await sitter(f.orgId, f.other, "R02", 1);
    const none = await sitter(f.orgId, f.roomId, "L01", 2, false);
    const ghost = { sub: randomUUID() };
    const dr = drive();
    const before = await counts(f.orgId);
    const codes = async (who: { sub: string }, o = {}) => {
      const r = await up(f, who, dr);
      void o;
      return r.ok ? "ok" : r.code;
    };
    expect(await codes(none)).toBe("not_checked_in");
    expect(await codes(away)).toBe("not_checked_in_here");
    expect(await codes(ghost)).toBe("not_allowed");
    const sa = await reserve(f, u, { access: "super_admin" });
    expect(sa).toMatchObject({ ok: false, status: 422, code: "not_allowed" });
    const nl = await reserve(f, u, { room: f.other });
    expect(nl).toMatchObject({ ok: false, status: 409, code: "not_a_lounge" });
    const gone = await reserve(f, u, { room: randomUUID() });
    expect(gone).toMatchObject({ ok: false, status: 404 });
    expect(dr.uploadOrgFile).not.toHaveBeenCalled();
    expect(await counts(f.orgId)).toEqual(before);
    expect(f.lounge.reserved(f.orgId, f.roomId)).toEqual([]);
  });

  it("queue_limit and queue_full count open reservations; nothing is written", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const held = [];
    for (let i = 0; i < MUSIC_LIMITS.loungePerMember; i++) {
      const r = await reserve(f, u);
      expect(r.ok).toBe(true);
      held.push(r);
    }
    expect(await reserve(f, u)).toMatchObject({ ok: false, status: 409, code: "queue_limit" });
    for (const h of held) if (h.ok) h.value.release();
    expect((await reserve(f, u)).ok).toBe(true);
    expect(await counts(f.orgId)).toEqual({ tracks: 0, audit: 0 });
  });

  it("member_quota counts hidden lounge tracks and not tombstoned ones; delete frees quota", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    await insertRow(f.orgId, u.sub, { size: QUOTA - 4, hidden: true });
    const dr = drive();
    const ok = await up(f, u, dr, 4);
    expect(ok.ok).toBe(true);
    const full = await up(f, u, dr, 1);
    expect(full).toMatchObject({ ok: false, status: 409, code: "member_quota" });
    expect(dr.uploadOrgFile).toHaveBeenCalledTimes(1);

    // Delete frees the quota (own delete by the member).
    const mine = (
      await pool.query(
        "select id from music_tracks where org_id = $1 and uploaded_by = $2 order by size_bytes desc limit 1",
        [f.orgId, u.sub],
      )
    ).rows[0].id;
    const del = await deleteTrack(pool, dr.getter, f.scope, { sub: u.sub, isAdmin: false }, mine);
    expect(del.ok).toBe(true);
    const again = await up(f, u, dr, 1000);
    expect(again.ok).toBe(true);

    // A tombstone set directly is not counted either.
    const g = await fixture();
    const v = await sitter(g.orgId, g.roomId, "L01", 1);
    await insertRow(g.orgId, v.sub, { size: QUOTA, deleted: true });
    expect((await up(g, v, drive(), 10)).ok).toBe(true);
  });

  it("member_quota ignores the member's Admin-route uploads under the same sub", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    await insertRow(f.orgId, u.sub, { size: QUOTA, source: "admin" });
    expect((await up(f, u, drive(), 10)).ok).toBe(true);
  });

  it("another org's tracks and rooms are not seen", async () => {
    const f = await fixture();
    const o = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    // Same sub in another org holds the full quota: not counted here.
    await insertRow(o.orgId, u.sub, { size: QUOTA });
    expect((await up(f, u, drive(), 10)).ok).toBe(true);
    // Another org's token cannot see this room.
    expect(await reserve(f, u, { scope: o.scope })).toMatchObject({ ok: false, status: 404 });
  });

  it("two concurrent uploads at the quota edge: one passes, one is member_quota and its Drive file is deleted", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    await insertRow(f.orgId, u.sub, { size: QUOTA - 4 });
    const dr = drive();
    const [a, b] = await Promise.all([up(f, u, dr, 4), up(f, u, dr, 4)]);
    const results = [a, b];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "member_quota")).toHaveLength(1);
    expect(dr.deleteFile).toHaveBeenCalledTimes(dr.uploadOrgFile.mock.calls.length - 1);
    expect(
      Number(
        (
          await pool.query(
            "select count(*) from music_tracks where org_id = $1 and source = 'lounge'",
            [f.orgId],
          )
        ).rows[0].count,
      ),
    ).toBe(2);
  });

  it("a Drive failure is 502, the reservation is released and no row exists", async () => {
    const f = await fixture();
    const u = await sitter(f.orgId, f.roomId, "L01", 1);
    const r = await up(f, u, drive({ fail: true }));
    expect(r).toMatchObject({ ok: false, status: 502, code: "drive_error" });
    expect(f.lounge.reserved(f.orgId, f.roomId)).toEqual([]);
    expect(await counts(f.orgId)).toEqual({ tracks: 0, audit: 0 });
  });
});

describe("upload: charge (PTS-12)", () => {
  const SUPPORT = randomUUID();
  async function pointsOn(orgId: string, o: { upload?: number; enabled?: boolean } = {}) {
    await pool.query(
      "insert into points_settings (org_id, enabled, music_upload_price) values ($1, $2, $3)",
      [orgId, o.enabled ?? true, o.upload ?? 1],
    );
  }
  async function grant(orgId: string, memberId: string, amount: number) {
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, $3, 'grant', $4, 'seed', $5)`,
      [orgId, memberId, amount, randomUUID(), SUPPORT],
    );
  }
  const ledger = async (orgId: string) =>
    (
      await pool.query(
        "select source, amount, ref, reason, actor from points_ledger where org_id = $1 and source <> 'grant' order by created_at, case source when 'music_upload' then 0 else 1 end, id",
        [orgId],
      )
    ).rows;
  const trackCount = async (orgId: string) =>
    Number(
      (await pool.query("select count(*) as n from music_tracks where org_id = $1", [orgId]))
        .rows[0].n,
    );
  const o = (requestId: string | null, expectedPrice: number | null = null) => ({
    requestId,
    expectedPrice,
  });
  async function setup(balance = 5, settings: { upload?: number; enabled?: boolean } = {}) {
    const f = await fixture();
    await pointsOn(f.orgId, settings);
    const me = await sitter(f.orgId, f.roomId, "L01", 1);
    if (balance > 0) await grant(f.orgId, me.id, balance);
    return { f, me };
  }

  it("points on: music_upload and music_queue rows with one ref, track row, item paid", async () => {
    const { f, me } = await setup();
    const dr = drive();
    const rid = randomUUID();
    const r = await up(f, me, dr, 4, o(rid, 2));
    expect(r.ok && r.value.state?.queue).toHaveLength(1);
    expect(await ledger(f.orgId)).toEqual([
      { source: "music_upload", amount: -1, ref: rid, reason: "Sóng gió", actor: me.sub },
      { source: "music_queue", amount: -1, ref: rid, reason: "Sóng gió", actor: me.sub },
    ]);
    const id = uploadTrackId(f.orgId, me.sub, rid);
    expect((await pool.query("select 1 from music_tracks where id = $1", [id])).rows).toHaveLength(
      1,
    );
    expect(f.lounge.get(f.orgId, f.roomId)?.items).toMatchObject([{ trackId: id, paid: 1 }]);
  });

  it("short balance: 422 not_enough_points, Drive never called, nothing written, reservation released", async () => {
    const { f, me } = await setup(1);
    const dr = drive();
    expect(await up(f, me, dr, 4, o(randomUUID()))).toMatchObject({
      ok: false,
      status: 422,
      code: "not_enough_points",
    });
    expect(dr.uploadOrgFile).not.toHaveBeenCalled();
    expect(await ledger(f.orgId)).toEqual([]);
    expect(await trackCount(f.orgId)).toBe(0);
    expect(f.lounge.reserved(f.orgId, f.roomId)).toEqual([]);
  });

  it("stale expectedPrice: 409 before Drive", async () => {
    const { f, me } = await setup();
    const dr = drive();
    expect(await up(f, me, dr, 4, o(randomUUID(), 1))).toMatchObject({
      ok: false,
      status: 409,
      code: "price_changed",
    });
    expect(dr.uploadOrgFile).not.toHaveBeenCalled();
    expect(await ledger(f.orgId)).toEqual([]);
  });

  it("re-send with the same requestId: 200 replay, one track, Drive called once, no reservation", async () => {
    const { f, me } = await setup();
    const dr = drive();
    const rid = randomUUID();
    expect((await up(f, me, dr, 4, o(rid))).ok).toBe(true);
    // The route looks the id up before it reserves or reads the body.
    const prior = await replayLoungeUpload(pool, f.scope, me.sub, rid);
    expect(prior).toMatchObject({
      deleted: false,
      track: { id: uploadTrackId(f.orgId, me.sub, rid) },
    });
    expect(await replayLoungeUpload(pool, f.scope, randomUUID(), rid)).toBeNull();
    expect(dr.uploadOrgFile).toHaveBeenCalledTimes(1);
    expect(f.lounge.reserved(f.orgId, f.roomId)).toEqual([]);
    expect(await ledger(f.orgId)).toHaveLength(2);
    expect(await trackCount(f.orgId)).toBe(1);
  });

  it("two parallel re-sends: one track, the loser's Drive file deleted, charged once", async () => {
    const { f, me } = await setup();
    const dr = drive();
    const rid = randomUUID();
    const r = await Promise.all([up(f, me, dr, 4, o(rid)), up(f, me, dr, 4, o(rid))]);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(r.map((x) => x.ok && x.value.replay).sort()).toEqual([false, true]);
    expect(dr.uploadOrgFile).toHaveBeenCalledTimes(2);
    expect(dr.deleteFile).toHaveBeenCalledTimes(1);
    expect(await trackCount(f.orgId)).toBe(1);
    expect(await ledger(f.orgId)).toHaveLength(2);
    expect(f.lounge.get(f.orgId, f.roomId)?.items).toHaveLength(1);
  });

  it("balance drops between preflight and commit: 422, Drive file deleted, no track, no rows", async () => {
    const { f, me } = await setup(2);
    const dr = drive();
    dr.uploadOrgFile.mockImplementationOnce((async () => {
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
         values ($1, $2, -1, 'purchase', $3, 'x', $4)`,
        [f.orgId, me.id, randomUUID(), me.sub],
      );
      return { id: "driveearly", size: 1, mimeType: "x" };
    }) as never);
    expect(await up(f, me, dr, 4, o(randomUUID()))).toMatchObject({
      ok: false,
      status: 422,
      code: "not_enough_points",
    });
    expect(dr.deleteFile).toHaveBeenCalledWith("driveearly");
    expect(await trackCount(f.orgId)).toBe(0);
    expect((await ledger(f.orgId)).map((r) => r.source)).toEqual(["purchase"]);
  });

  it("room unmarked during the upload: track and music_upload kept, music_queue refunded by one music_refund (ref = item id, actor system), state null", async () => {
    const { f, me } = await setup();
    const dr = drive();
    dr.uploadOrgFile.mockImplementationOnce((async () => {
      await pool.query("update rooms set music_lounge = false where id = $1", [f.roomId]);
      return { id: "driveunmark", size: 1, mimeType: "x" };
    }) as never);
    const r = await up(f, me, dr, 4, o(randomUUID()));
    expect(r.ok && r.value.state).toBeNull();
    expect(await trackCount(f.orgId)).toBe(1);
    const rows = await ledger(f.orgId);
    expect(rows.map((x) => [x.source, x.amount, x.actor])).toEqual([
      ["music_upload", -1, me.sub],
      ["music_queue", -1, me.sub],
      ["music_refund", 1, "system"],
    ]);
    expect(rows[2].ref).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows[2].ref).not.toBe(rows[1].ref);
    expect(f.lounge.get(f.orgId, f.roomId)).toBeUndefined();
  });

  it("upload price 0 writes only music_queue; points off writes nothing; a requestId re-send with points off still makes one track", async () => {
    const free = await setup(5, { upload: 0 });
    expect((await up(free.f, free.me, drive(), 4, o(randomUUID(), 1))).ok).toBe(true);
    expect((await ledger(free.f.orgId)).map((r) => [r.source, r.amount])).toEqual([
      ["music_queue", -1],
    ]);
    const off = await setup(0, { enabled: false });
    const dr = drive();
    const rid = randomUUID();
    expect((await up(off.f, off.me, dr, 4, o(rid, 9))).ok).toBe(true);
    const again = await up(off.f, off.me, dr, 4, o(rid, 9));
    expect(again.ok && again.value.replay).toBe(true);
    expect(await ledger(off.f.orgId)).toEqual([]);
    expect(await trackCount(off.f.orgId)).toBe(1);
    expect(off.f.lounge.get(off.f.orgId, off.f.roomId)?.items).toMatchObject([{ paid: 0 }]);
  });
});
