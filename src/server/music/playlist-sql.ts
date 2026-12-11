import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { TxClient } from "@/server/db/tx";

/**
 * Per-org advisory transaction lock serialising playlist edits and hides (SIM-164). A different key from the upload
 * lock `simap.music:`, so an upload never queues behind a playlist edit. Lock order: track row, this lock, entries.
 */
export async function lockJukeboxPlaylists(c: TxClient, scope: OrgScope): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.jukebox:' || o.org_id::text, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [],
  );
}

/** Renumbers the given rooms' entries densely 0..n-1 in one UPDATE (the position key is checked at statement end). */
export async function renumberPlaylists(
  c: TxClient,
  scope: OrgScope,
  roomIds: string[],
): Promise<void> {
  if (roomIds.length === 0) return;
  await orgQuery(
    c,
    scope,
    `update jukebox_playlist_entries e set position = n.rn - 1
     from (select room_id, track_id, row_number() over (partition by room_id order by position) as rn
           from jukebox_playlist_entries where org_id = $1 and room_id = any($2::uuid[])) n
     where e.org_id = $1 and e.room_id = n.room_id and e.track_id = n.track_id and e.position <> n.rn - 1`,
    [roomIds],
  );
}
