import "server-only";
import type { Tier } from "@/lib/auth/tier";
import {
  decide,
  reconcile,
  STOPPED,
  toMusicState,
  type Control,
  type Playback,
  type PlaylistItem,
  type RoomFacts,
} from "@/lib/music/playback";
import type { JukeboxTrackDto, MusicStateDto } from "@/lib/music/types";
import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { signalRoomLocal } from "@/server/realtime";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { clearLounge, clearLoungeLocked, readLoungeLocked } from "./lounge";
import { getLounge, type LoungeStore } from "./lounge-store";
import { getPlayback, keyOf, type PlaybackDeps } from "./playback-store";

export { keyOf };

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

type Refusal<C extends string, S extends number> = { ok: false; status: S; code: C };
export type PlaybackRefusal =
  | Refusal<"not_found", 404>
  | Refusal<"room_disabled", 422>
  | Refusal<"no_jukebox", 409>
  | Refusal<"playlist_empty", 409>;
export type PlaybackResult<T> = { ok: true; value: T } | PlaybackRefusal;

const NOT_FOUND: PlaybackRefusal = { ok: false, status: 404, code: "not_found" };

export type Loaded = RoomFacts & { tracks: JukeboxTrackDto[]; lounge: boolean };

/** The room's facts and its shown playlist in order; null when the room is not in the org or the tier may not see it. */
export async function loadJukeboxRoom(
  db: Db,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
): Promise<Loaded | null> {
  const room = await orgQuery<{ disabled: boolean; has_jukebox: boolean; lounge: boolean }>(
    db,
    scope,
    `select r.disabled_at is not null as disabled, r.music_lounge as lounge,
       (not r.music_lounge and exists(select 1 from layout_fixtures f where f.org_id = r.org_id and f.room_id = r.id and f.sprite_key = $3)) as has_jukebox
     from rooms r where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", tier)}`,
    [roomId, JUKEBOX_KEY],
  );
  if (!room.rows[0]) return null;
  const entries = await orgQuery<{
    id: string;
    title: string;
    artist: string | null;
    duration_ms: number;
  }>(
    db,
    scope,
    `select t.id, t.title, t.artist, t.duration_ms
     from jukebox_playlist_entries e
     join music_tracks t on t.org_id = e.org_id and t.id = e.track_id
     where e.org_id = $1 and e.room_id = $2 and not t.hidden and t.deleted_at is null
     order by e.position limit 100`,
    [roomId],
  );
  return {
    disabled: room.rows[0].disabled,
    hasJukebox: room.rows[0].has_jukebox,
    lounge: room.rows[0].lounge === true,
    tracks: entries.rows.map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      durationMs: r.duration_ms,
    })),
  };
}

const itemsOf = (tracks: JukeboxTrackDto[]): PlaylistItem[] =>
  tracks.map((t) => ({ trackId: t.id, durationMs: t.durationMs }));

/** Reconciles the stored state with the loaded room, stores it and signals a structural change. Returns the state. */
export function applyReconcile(
  deps: PlaybackDeps,
  org: string,
  room: string,
  l: Loaded,
  now: number,
  forceSignal = false,
): Playback {
  const cur = deps.store.get(org, room);
  const base = cur ?? STOPPED;
  const r = reconcile(base, itemsOf(l.tracks), l, now);
  if (cur !== undefined || r.next !== base) deps.store.set(org, room, r.next);
  if (r.signal || forceSignal) signalRoomLocal(org, room, "music");
  return r.next;
}

/**
 * GET: any member who sees the room. A room without a jukebox, or a disabled room, reads as stopped. A lounge reads
 * as its queue (PRE-15); a stale queue entry of a room that is no longer a lounge is dropped.
 */
export function readMusic(
  db: Db,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<PlaybackResult<MusicStateDto>> {
  return deps.queue.run(keyOf(scope.orgId, roomId), async () => {
    const l = await loadJukeboxRoom(db, scope, tier, roomId);
    if (!l) return NOT_FOUND;
    const now = deps.now();
    const p = applyReconcile(deps, scope.orgId, roomId, l, now);
    if (l.lounge) {
      const value = await readLoungeLocked(db, scope, roomId, l.disabled, now, lounge);
      return { ok: true as const, value };
    }
    await clearLoungeLocked(db, scope, roomId, now, lounge);
    return { ok: true as const, value: toMusicState(roomId, p, l.tracks, l.hasJukebox, now) };
  });
}

/** Admin controls (PRE-14). The route has already refused non-Admins. A no-op sends no signal. */
export function controlJukebox(
  db: Db,
  scope: OrgScope,
  roomId: string,
  control: Control,
  deps: PlaybackDeps = getPlayback(),
): Promise<PlaybackResult<MusicStateDto>> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, roomId), async () => {
    const l = await loadJukeboxRoom(db, scope, "admin", roomId);
    if (!l) return NOT_FOUND;
    if (l.disabled) return { ok: false, status: 422, code: "room_disabled" } as const;
    if (!l.hasJukebox) return { ok: false, status: 409, code: "no_jukebox" } as const;
    const now = deps.now();
    const cur = deps.store.get(org, roomId);
    const base = cur ?? STOPPED;
    const items = itemsOf(l.tracks);
    const rec = reconcile(base, items, l, now);
    const d = decide(rec.next, items, control, now);
    if (!d.ok) {
      if (cur !== undefined || rec.next !== base) deps.store.set(org, roomId, rec.next);
      if (rec.signal) signalRoomLocal(org, roomId, "music");
      return d.code === "not_found"
        ? NOT_FOUND
        : ({ ok: false, status: 409, code: "playlist_empty" } as const);
    }
    if (cur !== undefined || d.next !== base) deps.store.set(org, roomId, d.next);
    if (d.changed || rec.signal) signalRoomLocal(org, roomId, "music");
    return {
      ok: true as const,
      value: toMusicState(roomId, d.next, l.tracks, l.hasJukebox, now),
    };
  });
}

/** Stops playback and keeps the entry that was current for the next play (ROO-03, LAY-01). No state or stopped: no signal. */
export function stopJukebox(
  org: string,
  room: string,
  deps: PlaybackDeps = getPlayback(),
): Promise<void> {
  return deps.queue.run(keyOf(org, room), async () => {
    const cur = deps.store.get(org, room);
    if (!cur || cur.status === "stopped") return;
    deps.store.set(org, room, { status: "stopped", resumeTrackId: cur.trackId });
    signalRoomLocal(org, room, "music");
  });
}

/** The room's music stops: the jukebox stops and a lounge queue is emptied (ROO-03, PRE-15). */
export async function stopRoomMusic(
  db: Db,
  scope: OrgScope,
  room: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  await stopJukebox(scope.orgId, room, deps);
  await clearLounge(db, scope, room, deps, lounge);
}

/** The room is gone: forget everything about it, the lounge queue too (ROO-01). */
export function dropJukebox(
  db: Db,
  scope: OrgScope,
  room: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, room), async () => {
    const old = deps.store.delete(org, room);
    if (old && old.status !== "stopped") signalRoomLocal(org, room, "music");
    await clearLoungeLocked(db, scope, room, deps.now(), lounge);
  });
}

/**
 * After a playlist change (a hidden or deleted track): moves the sources playing in these rooms on. Best effort and never throws;
 * the read backstop covers a failure. Logs no ids and no state (PRE-13).
 */
export async function syncJukeboxes(
  db: Db,
  scope: OrgScope,
  roomIds: string[],
  deps: PlaybackDeps = getPlayback(),
): Promise<void> {
  for (const roomId of roomIds) {
    try {
      await deps.queue.run(keyOf(scope.orgId, roomId), async () => {
        const cur = deps.store.get(scope.orgId, roomId);
        if (!cur || cur.status === "stopped") return;
        const l = await loadJukeboxRoom(db, scope, "admin", roomId);
        if (!l) {
          deps.store.delete(scope.orgId, roomId);
          signalRoomLocal(scope.orgId, roomId, "music");
          return;
        }
        applyReconcile(deps, scope.orgId, roomId, l, deps.now());
      });
    } catch {
      console.error(JSON.stringify({ event: "jukebox_sync_failed" }));
    }
  }
}

/**
 * An Admin marks or unmarks the room as a lounge (PRE-15). Marking stops a playing jukebox and keeps its playlist and
 * resume entry; unmarking empties the queue. Exactly one `music` signal either way: the read shape flips between
 * jukebox and lounge, so open clients must re-read.
 */
export function setLoungeMark(
  db: Db,
  scope: OrgScope,
  room: string,
  to: boolean,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, room), async () => {
    if (to) {
      const cur = deps.store.get(org, room);
      if (cur && cur.status !== "stopped") {
        deps.store.set(org, room, { status: "stopped", resumeTrackId: cur.trackId });
      }
    } else {
      // The one signal below covers the clear.
      await clearLoungeLocked(db, scope, room, deps.now(), lounge, { signal: false });
    }
    signalRoomLocal(org, room, "music");
  });
}
