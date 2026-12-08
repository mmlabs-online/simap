import "server-only";
import { STOPPED, toMusicState } from "@/lib/music/playback";
import { planEdit, type PlaylistEdit } from "@/lib/music/playlist";
import type { MusicStateDto } from "@/lib/music/types";
import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { lockTrackForPlaylistAdd } from "./library";
import { applyReconcile, keyOf, loadJukeboxRoom, type Loaded } from "./playback";
import { getPlayback, type PlaybackDeps } from "./playback-store";
import { lockJukeboxPlaylists, renumberPlaylists } from "./playlist-sql";

type Db = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

type Refusal<C extends string, S extends number> = { ok: false; status: S; code: C };
export type PlaylistRefusal =
  | Refusal<"not_found", 404>
  | Refusal<"no_jukebox", 409>
  | Refusal<"track_hidden", 422>
  | Refusal<"playlist_full", 409>
  | Refusal<"playlist_changed", 409>;
export type PlaylistResult = { ok: true; value: MusicStateDto } | PlaylistRefusal;

type Done = { ok: true; edited: boolean; snapshot: Loaded };

/**
 * Admin playlist edit (PRE-14). The route has already refused non-Admins. One transaction takes the locks (track row
 * for an add, then the `simap.jukebox` advisory lock, then the room), plans the edit under them, writes it and one
 * audit row. A no-op writes nothing. After the commit, playback is reconciled and one `music` signal is sent.
 */
export async function editPlaylist(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  roomId: string,
  edit: PlaylistEdit,
  deps: PlaybackDeps = getPlayback(),
): Promise<PlaylistResult> {
  const out = await withTx(db, async (c): Promise<Done | PlaylistRefusal> => {
    const track =
      edit.kind === "add" ? await lockTrackForPlaylistAdd(c, scope, edit.trackId) : null;
    await lockJukeboxPlaylists(c, scope);
    const room = await orgQuery<{ has_jukebox: boolean }>(
      c,
      scope,
      `select (not r.music_lounge and exists(select 1 from layout_fixtures f where f.org_id = r.org_id and f.room_id = r.id and f.sprite_key = $3)) as has_jukebox
       from rooms r where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", "admin")} for share of r`,
      [roomId, JUKEBOX_KEY],
    );
    if (!room.rows[0]) return { ok: false, status: 404, code: "not_found" };
    if (!room.rows[0].has_jukebox) return { ok: false, status: 409, code: "no_jukebox" };
    if (track && !track.ok) return track as PlaylistRefusal;

    const cur = await orgQuery<{ track_id: string }>(
      c,
      scope,
      "select track_id from jukebox_playlist_entries where org_id = $1 and room_id = $2 order by position",
      [roomId],
    );
    const current = cur.rows.map((r) => r.track_id);
    const plan = planEdit(current, edit);
    if (plan.kind === "refuse") return { ok: false, status: 409, code: plan.code };

    let edited = true;
    if (plan.kind === "noop") edited = false;
    else {
      let action: string;
      let meta: Record<string, unknown>;
      if (plan.kind === "add" && edit.kind === "add") {
        await orgQuery(
          c,
          scope,
          `insert into jukebox_playlist_entries (org_id, room_id, track_id, position)
           select o.org_id, $2::uuid, $3::uuid, $4::int from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
          [roomId, edit.trackId, plan.position],
        );
        action = "jukebox.playlist_add";
        meta = { trackId: edit.trackId, position: plan.position, size: current.length + 1 };
      } else if (plan.kind === "remove" && edit.kind === "remove") {
        await orgQuery(
          c,
          scope,
          "delete from jukebox_playlist_entries where org_id = $1 and room_id = $2 and track_id = $3",
          [roomId, edit.trackId],
        );
        await renumberPlaylists(c, scope, [roomId]);
        action = "jukebox.playlist_remove";
        meta = {
          trackId: edit.trackId,
          position: current.indexOf(edit.trackId),
          size: current.length - 1,
        };
      } else {
        await orgQuery(
          c,
          scope,
          `update jukebox_playlist_entries e set position = u.ord - 1
           from unnest($3::uuid[]) with ordinality as u(track_id, ord)
           where e.org_id = $1 and e.room_id = $2 and e.track_id = u.track_id and e.position <> u.ord - 1`,
          [roomId, plan.kind === "reorder" ? plan.trackIds : []],
        );
        action = "jukebox.playlist_reorder";
        meta = { size: current.length };
      }
      await writeAudit(c, scope, {
        actorSub,
        action,
        entity: "room",
        entityId: roomId,
        meta,
      });
    }
    const snapshot = await loadJukeboxRoom(c, scope, "admin", roomId);
    if (!snapshot) return { ok: false, status: 404, code: "not_found" };
    return { ok: true, edited, snapshot };
  });
  if (!out.ok || !("snapshot" in out)) return out as PlaylistRefusal;
  return { ok: true, value: await afterEdit(db, scope, roomId, out, deps) };
}

/** After the commit: reconcile playback with the new list and signal once. Never throws; a committed edit stays 200. */
async function afterEdit(
  db: Db,
  scope: OrgScope,
  roomId: string,
  done: Done,
  deps: PlaybackDeps,
): Promise<MusicStateDto> {
  const org = scope.orgId;
  const fallback = () => {
    const now = deps.now();
    const p = deps.store.get(org, roomId) ?? STOPPED;
    const l = done.snapshot;
    return toMusicState(roomId, p, l.tracks, l.hasJukebox, now);
  };
  try {
    return await deps.queue.run(keyOf(org, roomId), async () => {
      let l = done.snapshot;
      try {
        l = (await loadJukeboxRoom(db, scope, "admin", roomId)) ?? l;
      } catch {
        console.error(JSON.stringify({ event: "jukebox_sync_failed" }));
      }
      const now = deps.now();
      const p = applyReconcile(deps, org, roomId, l, now, done.edited);
      return toMusicState(roomId, p, l.tracks, l.hasJukebox, now);
    });
  } catch {
    console.error(JSON.stringify({ event: "jukebox_sync_failed" }));
    return fallback();
  }
}
