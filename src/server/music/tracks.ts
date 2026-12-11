import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import type { MusicFormat, MusicTrackDto, MusicTrackSource } from "@/lib/music/types";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** A music_tracks row as the server uses it: the DTO plus the Drive reference, ETag and licence confirmation. */
export type MusicTrackRecord = MusicTrackDto & {
  driveFileId: string;
  etag: string;
  licenceConfirmedBy: string;
  licenceConfirmedAt: string;
};

const iso = (v: Date | string): string =>
  v instanceof Date ? v.toISOString() : new Date(v).toISOString();

/** Maps a music_tracks row (snake_case; size_bytes is a bigint string from pg). */
export function toTrackRecord(row: Record<string, any>): MusicTrackRecord {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist ?? null,
    format: row.format as MusicFormat,
    durationMs: row.duration_ms,
    sizeBytes: Number(row.size_bytes),
    uploadedBy: row.uploaded_by,
    uploadedAt: iso(row.uploaded_at),
    hidden: row.hidden,
    source: row.source as MusicTrackSource,
    driveFileId: row.drive_file_id,
    etag: row.etag,
    licenceConfirmedBy: row.licence_confirmed_by,
    licenceConfirmedAt: iso(row.licence_confirmed_at),
  };
}

/** Bytes of audio the org has stored, hidden tracks included, deleted ones not (PRE-13). 1 GB fits exactly in a double. */
export async function libraryBytesUsed(db: Db, scope: OrgScope): Promise<number> {
  const r = await orgQuery(
    db,
    scope,
    "select coalesce(sum(size_bytes), 0)::text as n from music_tracks where org_id = $1 and deleted_at is null",
  );
  return Number(r.rows[0].n);
}

/** Bytes of the member's own live lounge uploads, hidden included, deleted and Admin-route uploads not (OQ-179). */
export async function memberBytesUsed(db: Db, scope: OrgScope, sub: string): Promise<number> {
  const r = await orgQuery(
    db,
    scope,
    "select coalesce(sum(size_bytes), 0)::text as n from music_tracks where org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null",
    [sub],
  );
  return Number(r.rows[0].n);
}

/** One live track of the org, hidden ones included (the caller decides); null for an unknown id, another org's id, a deleted track or a non-UUID. */
export async function trackById(
  db: Db,
  scope: OrgScope,
  id: string,
): Promise<MusicTrackRecord | null> {
  if (!isCanonicalUuid(id)) return null;
  const r = await orgQuery(
    db,
    scope,
    `select id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag, licence_confirmed_by,
            licence_confirmed_at, uploaded_by, uploaded_at, hidden, source
       from music_tracks where org_id = $1 and id = $2 and deleted_at is null`,
    [id],
  );
  return r.rows[0] ? toTrackRecord(r.rows[0]) : null;
}

/** The response shape: exactly the DTO fields, never the Drive reference, ETag or licence confirmation (SIM-153 review). */
export function toTrackDto(r: MusicTrackRecord): MusicTrackDto {
  return {
    id: r.id,
    title: r.title,
    artist: r.artist,
    format: r.format,
    durationMs: r.durationMs,
    sizeBytes: r.sizeBytes,
    uploadedBy: r.uploadedBy,
    uploadedAt: r.uploadedAt,
    hidden: r.hidden,
    source: r.source,
  };
}
