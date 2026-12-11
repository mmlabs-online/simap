import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  MUSIC_LIMITS,
  type MusicFormat,
  type MusicLibraryDto,
  type MusicLibraryTrackDto,
  type MusicTrackDto,
  type MusicTrackSource,
} from "@/lib/music/types";
import { trackDeleteDecision } from "@/lib/music/track-delete";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import {
  IMAGE_DRIVE_ERROR,
  etagMatches,
  mapDriveFailure,
  useDrive,
  type DriveGetter,
} from "@/server/drive/image-flow";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  chargeMusic,
  lockMemberForCharge,
  preflightMusicCharge,
} from "@/server/points/music-charge";
import { syncLounges } from "./lounge";
import { syncJukeboxes } from "./playback";
import { lockJukeboxPlaylists, renumberPlaylists } from "./playlist-sql";
import { libraryBytesUsed, memberBytesUsed, toTrackDto, toTrackRecord, trackById } from "./tracks";

type Db = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

type Refusal<C extends string, S extends number> = { ok: false; status: S; code: C };
export type LibraryRefusal =
  | Refusal<"not_found", 404>
  | Refusal<"library_full", 409>
  | Refusal<"member_quota", 409>
  | Refusal<"track_hidden", 422>
  | Refusal<"not_allowed", 422>
  | Refusal<"price_changed", 409>
  | Refusal<"not_enough_points", 422>
  | Refusal<"drive_error", 502>
  | Refusal<"unavailable", 503>;
export type LibraryResult<T> = { ok: true; value: T } | LibraryRefusal;

const NOT_FOUND: LibraryRefusal = { ok: false, status: 404, code: "not_found" };
const LIBRARY_FULL: LibraryRefusal = { ok: false, status: 409, code: "library_full" };
const MEMBER_QUOTA: LibraryRefusal = { ok: false, status: 409, code: "member_quota" };
export type StoredTrack = { dto: MusicTrackDto; replay: boolean; paidQueue: number };
/** The PTS-12 charge of a lounge member upload; `ref` is the browser request id (D168), `memberId` the checked-in member. */
export type UploadCharge = { memberId: string; ref: string; expectedPrice: number | null };
const chargeRefusal = (code: "price_changed" | "not_enough_points"): LibraryRefusal =>
  code === "price_changed" ? { ok: false, status: 409, code } : { ok: false, status: 422, code };
const UPLOAD_TIMEOUT_MS = 120_000;
export const AUDIO_HEADER_TIMEOUT_MS = 15_000;
export const AUDIO_IDLE_TIMEOUT_MS = 15_000;

const log = (entry: Record<string, unknown>) => console.error(JSON.stringify(entry));

/** A Drive failure as a response: 502 `drive_error` or 503 `unavailable`; never 401/403 (R7), never the Drive code. */
export function musicDriveFailure(err: unknown, op: string): LibraryRefusal {
  const r = mapDriveFailure(err, op, "music_drive");
  return r.code === "images_unavailable"
    ? { ok: false, status: 503, code: "unavailable" }
    : (IMAGE_DRIVE_ERROR as LibraryRefusal);
}

const COLS = `id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag, licence_confirmed_by,
              licence_confirmed_at, uploaded_by, uploaded_at, hidden, source`;

/** The org's library: Admin sees shown and hidden tracks, others shown only; `usedBytes` counts hidden ones too. */
export async function listTracks(
  db: Db,
  scope: OrgScope,
  o: { includeHidden: boolean; sub: string },
): Promise<MusicLibraryDto> {
  const r = await orgQuery(
    db,
    scope,
    `select ${COLS.split(",")
      .map((c) => `t.${c.trim()}`)
      .join(", ")}, m.display_name as uploaded_by_name,
            coalesce(m.status = 'deactivated', false) as uploaded_by_deactivated,
            coalesce(t.uploaded_by = $3, false) as mine
       from music_tracks t
       left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by
      where t.org_id = $1 and t.deleted_at is null and ($2::boolean or not t.hidden)
      order by t.uploaded_at desc, t.id`,
    [o.includeHidden, o.sub],
  );
  return {
    tracks: r.rows.map((row) => ({
      ...toTrackDto(toTrackRecord(row)),
      uploadedByName: (row.uploaded_by_name as string | null) ?? null,
      uploadedByDeactivated: row.uploaded_by_deactivated === true,
      mine: row.mine === true,
    })),
    usedBytes: await libraryBytesUsed(db, scope),
    limitBytes: MUSIC_LIMITS.libraryBytes,
    memberQuota: {
      usedBytes: await memberBytesUsed(db, scope, o.sub),
      limitBytes: MUSIC_LIMITS.memberBytes,
    },
  };
}

/** Best-effort delete of a Drive file the DB did not keep. Never throws. */
async function discardFile(drive: DriveGetter, fileId: string, trackId: string): Promise<void> {
  try {
    await useDrive(drive).deleteFile(fileId);
  } catch {
    log({ event: "music_drive_orphan", trackId });
  }
}

const LOCK = `select pg_advisory_xact_lock(hashtextextended('simap.music:' || o.org_id::text, 0))
from (select $1::uuid as org_id) o where o.org_id = $1::uuid`;

type Upload = {
  bytes: Uint8Array;
  format: MusicFormat;
  durationMs: number;
  title: string;
  artist: string | null;
};

/**
 * Shared upload core (bytes already inspected by the route). Two-phase limit check: a cheap pre-check before any Drive
 * call, then the authoritative re-check under a per-org advisory lock in the same transaction as the insert. No
 * transaction is held across the Drive upload. Order: `library_full`, then `member_quota` (member uploads only), then
 * the PTS-12 charge check (`price_changed`, `not_enough_points`; member uploads with `o.charge` only).
 *
 * `o.id` (a re-sendable member upload) is the deterministic track id: under the advisory lock a stored row with that id
 * is a replay (`replay: true`, the new Drive file is discarded, nothing is charged or written). Lock order in the
 * transaction: advisory lock, then the member row `for no key update` for the charge, then the track insert.
 */
async function storeTrack(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  t: Upload,
  o: {
    source: MusicTrackSource;
    memberQuota: boolean;
    id?: string;
    charge?: UploadCharge;
  },
): Promise<LibraryResult<StoredTrack>> {
  const size = t.bytes.byteLength;
  const refusal = async (q: Db | TxClient): Promise<LibraryRefusal | null> => {
    if ((await libraryBytesUsed(q, scope)) + size > MUSIC_LIMITS.libraryBytes) return LIBRARY_FULL;
    if (
      o.memberQuota &&
      (await memberBytesUsed(q, scope, actorSub)) + size > MUSIC_LIMITS.memberBytes
    )
      return MEMBER_QUOTA;
    return null;
  };
  const early = await refusal(db);
  if (early) return early;
  const chargeOf = () =>
    o.charge && {
      memberId: o.charge.memberId,
      actorSub,
      ref: o.charge.ref,
      reason: t.title,
      parts: "upload+queue" as const,
      expectedPrice: o.charge.expectedPrice,
    };
  const pre = o.charge && (await preflightMusicCharge(db, scope, chargeOf()!));
  if (pre && !pre.ok) return chargeRefusal(pre.code);

  const id = o.id ?? randomUUID();
  const etag = createHash("sha256").update(t.bytes).digest("hex");
  let fileId: string;
  try {
    const up = await useDrive(drive).uploadOrgFile(scope.orgId, {
      name: `music-${id}.${t.format === "mp3" ? "mp3" : "m4a"}`,
      mimeType: t.format === "mp3" ? "audio/mpeg" : "audio/mp4",
      bytes: t.bytes,
      maxBytes: MUSIC_LIMITS.fileBytes,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
    fileId = up.id;
  } catch (err) {
    return musicDriveFailure(err, "upload");
  }

  let inserted = false;
  let out: StoredTrack | LibraryRefusal;
  try {
    out = await withTx(db, async (c) => {
      await c.query(LOCK, [scope.orgId]);
      if (o.id) {
        const prior = await orgQuery(
          c,
          scope,
          `select ${COLS}, deleted_at is not null as deleted from music_tracks where org_id = $1 and id = $2`,
          [id],
        );
        const row = prior.rows[0];
        if (row) {
          return row.deleted
            ? NOT_FOUND
            : { dto: toTrackDto(toTrackRecord(row)), replay: true, paidQueue: 0 };
        }
      }
      const late = await refusal(c);
      if (late) return late;
      let paidQueue = 0;
      if (o.charge) {
        await lockMemberForCharge(c, scope, o.charge.memberId);
        const ch = await chargeMusic(c, scope, chargeOf()!);
        if (!ch.ok) return chargeRefusal(ch.code);
        paidQueue = ch.paidQueue;
      }
      const r = await orgQuery(
        c,
        scope,
        `insert into music_tracks (id, org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
           licence_confirmed_by, licence_confirmed_at, uploaded_by, source)
         select $2::uuid, o.org_id, $3::text, $4::text, $5::text, $6::int, $7::bigint, $8::text, $9::text, $10::uuid, now(), $10::uuid, $11::text
         from (select $1::uuid as org_id) o where o.org_id = $1::uuid
         returning ${COLS}`,
        [id, t.title, t.artist, t.format, t.durationMs, size, fileId, etag, actorSub, o.source],
      );
      inserted = true;
      const dto = toTrackDto(toTrackRecord(r.rows[0]));
      await writeAudit(c, scope, {
        actorSub,
        action: "music.upload",
        entity: "music_track",
        entityId: id,
        meta: {
          format: t.format,
          sizeBytes: size,
          durationMs: t.durationMs,
          licenceConfirmed: true,
          ...(o.source === "lounge" ? { source: "lounge" } : {}),
        },
      });
      return { dto, replay: false, paidQueue };
    });
  } catch (err) {
    if (!inserted) await discardFile(drive, fileId, id);
    else await settleAfterInsertFailure(db, drive, scope, fileId, id);
    throw err;
  }
  if ("dto" in out) {
    if (out.replay) await discardFile(drive, fileId, id);
    return { ok: true, value: out };
  }
  await discardFile(drive, fileId, id);
  return out;
}

/**
 * The insert ran but the audit insert or COMMIT threw. Row absent: the transaction rolled back, so the file is
 * removed. Row present, or the check fails: the outcome is unknown, so the file is kept and logged (track id only).
 */
async function settleAfterInsertFailure(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  fileId: string,
  id: string,
): Promise<void> {
  try {
    const r = await orgQuery(
      db,
      scope,
      "select 1 from music_tracks where org_id = $1 and id = $2",
      [id],
    );
    if (r.rows.length === 0) await discardFile(drive, fileId, id);
    else log({ event: "music_drive_orphan", trackId: id });
  } catch {
    log({ event: "music_drive_orphan", trackId: id });
  }
}

/** Admin upload: no per-person quota (OQ-179). The row's `source` is `admin`. */
export function uploadTrack(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  t: Upload,
): Promise<LibraryResult<MusicTrackDto>> {
  return storeTrack(db, drive, scope, actorSub, t, { source: "admin", memberQuota: false }).then(
    (r) => (r.ok ? { ok: true, value: r.value.dto } : r),
  );
}

/**
 * Lounge member upload (PRE-15): MP3 only (the route refuses an MP4), `source = 'lounge'`, uploaded and licence
 * confirmed by the member's sub, counted toward the member's 100 MB. `o.charge` adds the PTS-12 charge in the insert
 * transaction; `o.id` is the deterministic id of a re-sendable upload (see `storeTrack`).
 */
export function uploadMemberTrack(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  sub: string,
  t: Omit<Upload, "format">,
  o: { id?: string; charge?: UploadCharge } = {},
): Promise<LibraryResult<StoredTrack>> {
  return storeTrack(
    db,
    drive,
    scope,
    sub,
    { ...t, format: "mp3" },
    {
      source: "lounge",
      memberQuota: true,
      ...o,
    },
  );
}

/**
 * A stored lounge upload of this member by its deterministic id (the re-send check before the Drive write): the library
 * track as the upload answers it, `deleted` when it was deleted since, or null.
 */
export async function findUploadReplay(
  db: Db,
  scope: OrgScope,
  sub: string,
  id: string,
): Promise<{ track: MusicLibraryTrackDto; deleted: boolean } | null> {
  const r = await orgQuery(
    db,
    scope,
    `select ${COLS.split(",")
      .map((c) => `t.${c.trim()}`)
      .join(", ")}, t.deleted_at is not null as deleted, m.display_name as uploaded_by_name,
            coalesce(m.status = 'deactivated', false) as uploaded_by_deactivated
       from music_tracks t
       left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by
      where t.org_id = $1 and t.id = $2 and t.uploaded_by = $3 and t.source = 'lounge'`,
    [id, sub],
  );
  const row = r.rows[0];
  if (!row) return null;
  return {
    track: {
      ...toTrackDto(toTrackRecord(row)),
      uploadedByName: (row.uploaded_by_name as string | null) ?? null,
      uploadedByDeactivated: row.uploaded_by_deactivated === true,
      mine: true,
    },
    deleted: row.deleted === true,
  };
}

/** Admin rename: title and/or artist. Unchanged values: the DTO, no write, no audit. */
export async function renameTrack(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  patch: { title?: string; artist?: string | null },
): Promise<LibraryResult<MusicTrackDto>> {
  return withTx(db, async (c) => {
    const cur = await lockRow(c, scope, id);
    if (!cur) return NOT_FOUND;
    const fields: string[] = [];
    if (patch.title !== undefined && patch.title !== cur.title) fields.push("title");
    if (patch.artist !== undefined && patch.artist !== cur.artist) fields.push("artist");
    if (fields.length === 0) return { ok: true as const, value: toTrackDto(cur) };
    const r = await orgQuery(
      c,
      scope,
      `update music_tracks set title = $3, artist = $4, updated_at = now()
       where org_id = $1 and id = $2 returning ${COLS}`,
      [id, patch.title ?? cur.title, patch.artist === undefined ? cur.artist : patch.artist],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "music.rename",
      entity: "music_track",
      entityId: id,
      meta: { fields },
    });
    return { ok: true as const, value: toTrackDto(toTrackRecord(r.rows[0])) };
  });
}

const lockRow = async (c: TxClient, scope: OrgScope, id: string) => {
  if (!isCanonicalUuid(id)) return null;
  const r = await orgQuery(
    c,
    scope,
    `select ${COLS} from music_tracks where org_id = $1 and id = $2 and deleted_at is null for update`,
    [id],
  );
  return r.rows[0] ? toTrackRecord(r.rows[0]) : null;
};

/**
 * Admin hide / show (the row and Drive file stay; a deleted track is 404). Hiding deletes the track's playlist
 * entries in every room of the org in the same transaction and renumbers each affected room densely with one
 * UPDATE (the position key is deferrable, checked at statement end). Showing does not restore entries. Repeating
 * the current state returns the DTO with no write and no audit.
 *
 * Lock order (SIM-157, SIM-160, SIM-164): the `music_tracks` row, then the `simap.jukebox` advisory lock, then any
 * `jukebox_playlist_entries` row. Hiding takes the advisory lock so it serialises with playlist edits.
 * Lounge add: track, member (`for no key update`), room; no advisory lock. Lounge upload store: advisory lock, then member.
 */
export async function setTrackHidden(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  hidden: boolean,
): Promise<LibraryResult<MusicTrackDto>> {
  let affected: string[] = [];
  const result = await withTx(db, async (c) => {
    // Explicit row lock: a plain UPDATE of `hidden` does not block a concurrent playlist insert's FK check.
    const cur = await lockRow(c, scope, id);
    if (!cur) return NOT_FOUND;
    if (cur.hidden === hidden) return { ok: true as const, value: toTrackDto(cur) };
    if (hidden) await lockJukeboxPlaylists(c, scope);
    const r = await orgQuery(
      c,
      scope,
      `update music_tracks set hidden = $3, updated_at = now() where org_id = $1 and id = $2 returning ${COLS}`,
      [id, hidden],
    );
    let meta: Record<string, unknown> | undefined;
    if (hidden) {
      const del = await orgQuery<{ room_id: string }>(
        c,
        scope,
        "delete from jukebox_playlist_entries where org_id = $1 and track_id = $2 returning room_id",
        [id],
      );
      const rooms = [...new Set(del.rows.map((x) => x.room_id))];
      affected = rooms;
      await renumberPlaylists(c, scope, rooms);
      meta = { entriesRemoved: del.rows.length, rooms: rooms.length };
    }
    await writeAudit(c, scope, {
      actorSub,
      action: hidden ? "music.hide" : "music.show",
      entity: "music_track",
      entityId: id,
      meta,
    });
    return { ok: true as const, value: toTrackDto(toTrackRecord(r.rows[0])) };
  });
  // PRE-13: a source playing the hidden track moves on to its next entry (after the commit, best effort).
  if (result.ok && affected.length > 0) await syncJukeboxes(db, scope, affected);
  // PRE-13 / PRE-15: the track leaves every lounge queue of the org (after the commit, best effort).
  if (result.ok && hidden) await syncLounges(db, scope, id);
  return result;
}

/** Best-effort delete of a deleted track's Drive file. Never throws; the log line holds the file reference only. */
async function removeTrackFile(drive: DriveGetter, fileId: string): Promise<void> {
  try {
    await useDrive(drive).deleteFile(fileId);
  } catch {
    log({ event: "music_drive_delete_failed", driveFileId: fileId });
  }
}

/**
 * Delete (PRE-13, OQ-181, OQ-182): an Admin any track, anyone else their own upload. Tombstones the row and deletes its
 * playlist entries in one transaction (same lock order as hide); after the commit the track leaves every lounge queue,
 * playing sources move on, and the Drive file is removed. A repeat delete is 200 with no write, no audit, no Drive
 * call. Every refusal returns before the first write (R7). No code path clears `deleted_at`.
 */
export async function deleteTrack(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  actor: { sub: string; isAdmin: boolean },
  id: string,
): Promise<LibraryResult<{ id: string }>> {
  if (!isCanonicalUuid(id)) return NOT_FOUND;
  let performed = false;
  let affected: string[] = [];
  let fileId = "";
  const result = await withTx(db, async (c) => {
    // Own locking select: includes tombstones (lockRow is live-only).
    const r = await orgQuery(
      c,
      scope,
      `select title, size_bytes, drive_file_id, uploaded_by, deleted_at is not null as deleted
         from music_tracks where org_id = $1 and id = $2 for update`,
      [id],
    );
    const row = r.rows[0];
    const d = trackDeleteDecision(
      row ? { deleted: row.deleted as boolean, uploadedBy: row.uploaded_by as string } : null,
      actor,
    );
    if (d === "not_found") return NOT_FOUND;
    if (d === "not_allowed")
      return { ok: false as const, status: 422 as const, code: "not_allowed" as const };
    if (d === "repeat") return { ok: true as const, value: { id } };
    await lockJukeboxPlaylists(c, scope);
    await orgQuery(
      c,
      scope,
      `update music_tracks set deleted_at = now(), deleted_by = $3, updated_at = now()
       where org_id = $1 and id = $2 and deleted_at is null`,
      [id, actor.sub],
    );
    const del = await orgQuery<{ room_id: string }>(
      c,
      scope,
      "delete from jukebox_playlist_entries where org_id = $1 and track_id = $2 returning room_id",
      [id],
    );
    const rooms = [...new Set(del.rows.map((x) => x.room_id))];
    await renumberPlaylists(c, scope, rooms);
    await writeAudit(c, scope, {
      actorSub: actor.sub,
      action: "music.delete",
      entity: "music_track",
      entityId: id,
      meta: {
        title: row.title as string,
        sizeBytes: Number(row.size_bytes),
        entriesRemoved: del.rows.length,
        rooms: rooms.length,
        own: row.uploaded_by === actor.sub,
      },
    });
    performed = true;
    affected = rooms;
    fileId = row.drive_file_id as string;
    return { ok: true as const, value: { id } };
  });
  if (!performed) return result;
  if (affected.length > 0) await syncJukeboxes(db, scope, affected);
  await syncLounges(db, scope, id);
  await removeTrackFile(drive, fileId);
  return result;
}

/**
 * For SIM-157 / SIM-160: call inside the transaction that adds a track to a playlist or queue, before touching any
 * `jukebox_playlist_entries` row. Takes `for share` on the track row so a concurrent hide waits. 404 for an unknown
 * or another org's or a deleted track, 422 `track_hidden` for a hidden one.
 */
export async function lockTrackForPlaylistAdd(
  c: TxClient,
  scope: OrgScope,
  id: string,
): Promise<LibraryResult<null>> {
  if (!isCanonicalUuid(id)) return NOT_FOUND;
  const r = await orgQuery<{ hidden: boolean }>(
    c,
    scope,
    "select hidden from music_tracks where org_id = $1 and id = $2 and deleted_at is null for share",
    [id],
  );
  if (!r.rows[0]) return NOT_FOUND;
  if (r.rows[0].hidden) return { ok: false, status: 422, code: "track_hidden" };
  return { ok: true, value: null };
}

export type TrackAudio =
  | { kind: "not_modified"; etag: string }
  | {
      kind: "stream";
      body: ReadableStream<Uint8Array>;
      etag: string;
      format: MusicFormat;
      sizeBytes: number;
    };

/**
 * The audio of one track of the org. Hidden tracks are 404 for non-Admins, checked before the ETag so a non-Admin
 * never learns a hidden track's ETag. A matching `If-None-Match` is 304 with no Drive call. No audit row per GET.
 */
export async function getTrackAudio(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  id: string,
  o: { isAdmin: boolean; ifNoneMatch: string | null; signal?: AbortSignal },
): Promise<LibraryResult<TrackAudio>> {
  const t = await trackById(db, scope, id);
  if (!t || (t.hidden && !o.isAdmin)) return NOT_FOUND;
  const etag = `"${t.etag}"`;
  if (etagMatches(o.ifNoneMatch, etag)) return { ok: true, value: { kind: "not_modified", etag } };
  try {
    const { body } = await useDrive(drive).openFile(t.driveFileId, {
      expectedBytes: t.sizeBytes,
      signal: o.signal,
      headerTimeoutMs: AUDIO_HEADER_TIMEOUT_MS,
      idleTimeoutMs: AUDIO_IDLE_TIMEOUT_MS,
    });
    return {
      ok: true,
      value: { kind: "stream", body, etag, format: t.format, sizeBytes: t.sizeBytes },
    };
  } catch (err) {
    return musicDriveFailure(err, "audio");
  }
}
