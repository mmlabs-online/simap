import "server-only";
import { randomUUID } from "node:crypto";
import type { Tier } from "@/lib/auth/tier";
import {
  planAdd,
  queueLimit,
  removeItem,
  settle,
  trim,
  type LoungeItem,
  type LoungeState,
} from "@/lib/music/lounge";
import type { JukeboxTrackDto, LoungeItemDto, MusicStateDto } from "@/lib/music/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { signalRoomLocal } from "@/server/realtime";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { getLounge, type LoungeStore } from "./lounge-store";
import { getPlayback, keyOf, type PlaybackDeps } from "./playback-store";

type Db = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

type Refusal<C extends string, S extends number> = { ok: false; status: S; code: C };
export type LoungeRefusal =
  | Refusal<"not_found", 404>
  | Refusal<"not_allowed", 422>
  | Refusal<"track_hidden", 422>
  | Refusal<"not_checked_in_here", 422>
  | Refusal<"not_checked_in", 409>
  | Refusal<"not_a_lounge", 409>
  | Refusal<"already_queued", 409>
  | Refusal<"queue_limit", 409>
  | Refusal<"queue_full", 409>;
export type LoungeResult<T> = { ok: true; value: T } | LoungeRefusal;

// Lock order (SIM-160): lounge add takes the track row, then the member row, then the room row, all `for share`, and no
// advisory lock (it never touches `jukebox_playlist_entries`). Nothing awaits the room task while holding a DB lock
// except the add itself, which only delays that room's music reads.
// Upload (SIM-185): the preflight takes room task, member row, room row (`for share`) and releases the task before the
// Drive upload; the library store takes only the `simap.music:<org>` advisory lock, outside any room task, and never a
// jukebox lock; the append takes the room task and only reads.
// Nothing here logs ids or state (no member id plus track id pair), and no audit row is written for a queue edit (PRE-15 Queue storage).

type Upload = { name: string | null; deactivated: boolean; at: string };
type Facts = {
  tracks: Map<string, JukeboxTrackDto>;
  names: Map<string, string>;
  uploads: Map<string, Upload>;
};
const noFacts = (): Facts => ({ tracks: new Map(), names: new Map(), uploads: new Map() });

function dtoOf(roomId: string, s: LoungeState | undefined, f: Facts, now: number): MusicStateDto {
  const queue: LoungeItemDto[] = [];
  for (const it of s?.items ?? []) {
    const track = f.tracks.get(it.trackId);
    const name = f.names.get(it.memberId);
    if (track && name !== undefined) {
      const up = f.uploads.get(it.trackId);
      queue.push({
        id: it.id,
        track,
        addedBy: { memberId: it.memberId, name },
        ...(up && {
          uploadedBy: { name: up.name, deactivated: up.deactivated },
          uploadedAt: up.at,
        }),
      });
    }
  }
  const head = queue[0];
  return {
    roomId,
    source: "lounge",
    hasJukebox: false,
    status: head ? "playing" : "stopped",
    track: head ? head.track : null,
    startedAtMs: head && s ? s.headStartedAtMs : null,
    pausedOffsetMs: null,
    serverTimeMs: now,
    playlist: [],
    queue,
  };
}

async function factsOf(db: Query, scope: OrgScope, items: LoungeItem[]) {
  const trackIds = [...new Set(items.map((i) => i.trackId))];
  const memberIds = [...new Set(items.map((i) => i.memberId))];
  const t = await orgQuery<{
    id: string;
    title: string;
    artist: string | null;
    duration_ms: number;
    hidden: boolean;
    uploaded_at: Date | string;
    uploaded_by_name: string | null;
    uploaded_by_deactivated: boolean;
  }>(
    db,
    scope,
    `select t.id, t.title, t.artist, t.duration_ms, t.hidden, t.uploaded_at, m.display_name as uploaded_by_name,
            coalesce(m.status = 'deactivated', false) as uploaded_by_deactivated
       from music_tracks t
       left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by
      where t.org_id = $1 and t.id = any($2::uuid[]) and t.deleted_at is null`,
    [trackIds],
  );
  const m = await orgQuery<{ id: string; display_name: string }>(
    db,
    scope,
    "select id, display_name from members where org_id = $1 and id = any($2::uuid[]) and status = 'active'",
    [memberIds],
  );
  const f = noFacts();
  for (const r of t.rows) {
    if (!r.hidden) {
      f.tracks.set(r.id, { id: r.id, title: r.title, artist: r.artist, durationMs: r.duration_ms });
      f.uploads.set(r.id, {
        name: r.uploaded_by_name,
        deactivated: r.uploaded_by_deactivated === true,
        at: new Date(r.uploaded_at).toISOString(),
      });
    }
  }
  for (const r of m.rows) f.names.set(r.id, r.display_name);
  return f;
}

/**
 * Caller holds the room task. Settles the stored queue, then drops items whose track is hidden or deleted or whose adder is not
 * an active member (a read-time backstop, PRE-13 / OQ-159). Stores the result. Signals once when a day end or a
 * removal changed the queue; a plain track end sends no signal.
 */
async function normalizeLocked(
  db: Query,
  scope: OrgScope,
  roomId: string,
  now: number,
  lounge: LoungeStore,
): Promise<{ state: LoungeState | undefined; facts: Facts }> {
  const org = scope.orgId;
  const cur = lounge.get(org, roomId);
  if (!cur) return { state: undefined, facts: noFacts() };
  const rolled = cur.workDate !== workDateUtc7(new Date(now));
  let state = settle(cur, now);
  let facts = noFacts();
  let trimmed = false;
  if (state) {
    facts = await factsOf(db, scope, state.items);
    const t = trim(state, (i) => !facts.tracks.has(i.trackId) || !facts.names.has(i.memberId), now);
    state = t.next;
    trimmed = t.changed;
  }
  if (state !== cur) lounge.set(org, roomId, state);
  if (rolled || trimmed) signalRoomLocal(org, roomId, "music");
  return { state, facts };
}

/** For `readMusic`, inside its room task: the lounge read. A disabled lounge plays nothing and holds no queue. */
export async function readLoungeLocked(
  db: Query,
  scope: OrgScope,
  roomId: string,
  disabled: boolean,
  now: number,
  lounge: LoungeStore = getLounge(),
): Promise<MusicStateDto> {
  if (disabled) {
    clearLoungeLocked(scope.orgId, roomId, lounge);
    return dtoOf(roomId, undefined, noFacts(), now);
  }
  const n = await normalizeLocked(db, scope, roomId, now, lounge);
  return dtoOf(roomId, n.state, n.facts, now);
}

/** Inside a room task: forgets the queue and signals when it held items. */
export function clearLoungeLocked(
  org: string,
  room: string,
  lounge: LoungeStore = getLounge(),
): void {
  if (lounge.delete(org, room)) signalRoomLocal(org, room, "music");
}

/** The room's queue is emptied (disable, unmark). A repeat finds it empty and signals nothing. */
export function clearLounge(
  org: string,
  room: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  return deps.queue.run(keyOf(org, room), async () => clearLoungeLocked(org, room, lounge));
}

/**
 * Inside a transaction, after the caller's track lock if any. Takes the member row and the room row `for share`, then
 * refuses in this order: room (404), lounge (409), a member row (422), an active check-in (409), in this room (422).
 * Shared by add and upload.
 */
async function checkInLocked(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  today: string,
): Promise<LoungeRefusal | { ok: true; member: { id: string; displayName: string } }> {
  const me =
    access === "super_admin"
      ? { rows: [] }
      : await orgQuery<{ id: string; display_name: string }>(
          c,
          scope,
          "select id, display_name from members where org_id = $1 and sub = $2 and status = 'active' for share",
          [sub],
        );
  const room = await orgQuery<{ lounge: boolean }>(
    c,
    scope,
    `select r.music_lounge as lounge from rooms r
     where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", tier)} for share of r`,
    [roomId],
  );
  if (!room.rows[0]) return { ok: false, status: 404, code: "not_found" };
  if (!room.rows[0].lounge) return { ok: false, status: 409, code: "not_a_lounge" };
  const member = me.rows[0];
  if (!member) return { ok: false, status: 422, code: "not_allowed" };
  // Lazy: presence/sql imports requests, which reaches this module; a static import would make a cycle.
  const { activeWhere, PRESENCE_FROM } = await import("@/server/presence/sql");
  const act = await orgQuery<{ room_id: string }>(
    c,
    scope,
    `select s.room_id from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}
     order by p.checked_in_at desc limit 1`,
    [member.id, today],
  );
  if (!act.rows[0]) return { ok: false, status: 409, code: "not_checked_in" };
  if (act.rows[0].room_id !== roomId)
    return { ok: false, status: 422, code: "not_checked_in_here" };
  return { ok: true, member: { id: member.id, displayName: member.display_name } };
}

/**
 * PRE-15 add. Inside the room task, one transaction takes the locks and checks, in this order: room (404), lounge
 * (409), a member row (422), an active check-in (409), in this room (422), track (404), hidden (422). Then, after the
 * commit and before any memory write: already queued (409), 10 per member (409), 50 in all (409). Every refusal returns
 * before the queue is touched.
 */
export function addToLounge(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  trackId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<MusicStateDto>> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, roomId), async (): Promise<LoungeResult<MusicStateDto>> => {
    const today = workDateUtc7(new Date(deps.now()));
    const out = await withTx(
      db,
      async (
        c,
      ): Promise<
        | LoungeRefusal
        | {
            ok: true;
            item: Omit<LoungeItem, "id">;
            track: JukeboxTrackDto;
            name: string;
            upload: Upload;
          }
      > => {
        const t = isCanonicalUuid(trackId)
          ? await orgQuery<{
              hidden: boolean;
              title: string;
              artist: string | null;
              duration_ms: number;
              uploaded_at: Date | string;
              uploaded_by_name: string | null;
              uploaded_by_deactivated: boolean;
            }>(
              c,
              scope,
              `select t.hidden, t.title, t.artist, t.duration_ms, t.uploaded_at, m.display_name as uploaded_by_name,
                      coalesce(m.status = 'deactivated', false) as uploaded_by_deactivated
                 from music_tracks t
                 left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by
                where t.org_id = $1 and t.id = $2 and t.deleted_at is null for share of t`,
              [trackId],
            )
          : { rows: [] };
        const ck = await checkInLocked(c, scope, sub, access, tier, roomId, today);
        if (!ck.ok) return ck;
        const member = { id: ck.member.id, display_name: ck.member.displayName };
        const tr = t.rows[0];
        if (!tr) return { ok: false, status: 404, code: "not_found" };
        if (tr.hidden) return { ok: false, status: 422, code: "track_hidden" };
        return {
          ok: true,
          item: { trackId, memberId: member.id, durationMs: tr.duration_ms },
          track: { id: trackId, title: tr.title, artist: tr.artist, durationMs: tr.duration_ms },
          name: member.display_name,
          upload: {
            name: tr.uploaded_by_name,
            deactivated: tr.uploaded_by_deactivated === true,
            at: new Date(tr.uploaded_at).toISOString(),
          },
        };
      },
    );
    if (!out.ok) return out;

    const now = deps.now();
    const n = await normalizeLocked(db, scope, roomId, now, lounge);
    const plan = planAdd(
      n.state,
      { id: randomUUID(), ...out.item },
      now,
      lounge.reserved(org, roomId),
    );
    if (!plan.ok) return { ok: false, status: 409, code: plan.code };
    lounge.set(org, roomId, plan.next);
    signalRoomLocal(org, roomId, "music");
    n.facts.tracks.set(out.track.id, out.track);
    n.facts.names.set(out.item.memberId, out.name);
    n.facts.uploads.set(out.track.id, out.upload);
    return { ok: true, value: dtoOf(roomId, plan.next, n.facts, now) };
  });
}

export type UploadReservation = {
  id: string;
  member: { id: string; displayName: string };
  /** Idempotent. */
  release: () => void;
};

/**
 * PRE-15 member upload, preflight: the add refusals (room 404, `not_a_lounge`, `not_allowed`, `not_checked_in`,
 * `not_checked_in_here`, `queue_limit`, `queue_full`), reads only. On success it holds a queue slot (a reservation
 * counted by every add and upload of the room) while the file goes to Drive. The room task is released on return, so
 * the lounge is not stalled for the upload. The caller must release the reservation on every exit.
 */
export function reserveLoungeUpload(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<UploadReservation>> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, roomId), async (): Promise<LoungeResult<UploadReservation>> => {
    const today = workDateUtc7(new Date(deps.now()));
    const ck = await withTx(db, (c) => checkInLocked(c, scope, sub, access, tier, roomId, today));
    if (!ck.ok) return ck;
    const n = await normalizeLocked(db, scope, roomId, deps.now(), lounge);
    const limit = queueLimit(n.state, ck.member.id, lounge.reserved(org, roomId));
    if (limit) return { ok: false, status: 409, code: limit };
    const id = lounge.reserve(org, roomId, ck.member.id);
    return {
      ok: true,
      value: { id, member: ck.member, release: () => lounge.release(org, roomId, id) },
    };
  });
}

/**
 * After the upload's commit: releases the reservation and appends the track as the member's item. `value` is null when
 * the room is not (or no longer) a lounge or is disabled, or the append was refused: the track stays in the library only
 * and the caller answers with the room's current state. A member who checked out meanwhile still gets the item (PRE-15);
 * a track hidden or deleted meanwhile is trimmed by the read backstop.
 */
export function appendUploadedTrack(
  db: Query,
  scope: OrgScope,
  roomId: string,
  reservation: UploadReservation,
  track: JukeboxTrackDto & { uploadedAt: string },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<MusicStateDto | null>> {
  const org = scope.orgId;
  return deps.queue.run(
    keyOf(org, roomId),
    async (): Promise<LoungeResult<MusicStateDto | null>> => {
      reservation.release();
      const room = await orgQuery<{ disabled: boolean; lounge: boolean }>(
        db,
        scope,
        `select r.disabled_at is not null as disabled, r.music_lounge as lounge from rooms r
         where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", "admin")}`,
        [roomId],
      );
      const r = room.rows[0];
      if (!r) return { ok: false, status: 404, code: "not_found" };
      if (!r.lounge || r.disabled) return { ok: true, value: null };
      const now = deps.now();
      const n = await normalizeLocked(db, scope, roomId, now, lounge);
      const plan = planAdd(
        n.state,
        {
          id: randomUUID(),
          trackId: track.id,
          memberId: reservation.member.id,
          durationMs: track.durationMs,
        },
        now,
        lounge.reserved(org, roomId),
      );
      if (!plan.ok) {
        // The reservation held the slot, so this cannot happen; no ids in the log.
        console.error(JSON.stringify({ event: "lounge_upload_not_queued" }));
        return { ok: true, value: null };
      }
      lounge.set(org, roomId, plan.next);
      signalRoomLocal(org, roomId, "music");
      const { uploadedAt, ...jukebox } = track;
      n.facts.tracks.set(track.id, jukebox);
      n.facts.names.set(reservation.member.id, reservation.member.displayName);
      n.facts.uploads.set(track.id, {
        name: reservation.member.displayName,
        deactivated: false,
        at: uploadedAt,
      });
      return { ok: true, value: dtoOf(roomId, plan.next, n.facts, now) };
    },
  );
}

/**
 * PRE-15 remove (Admin; the route has refused everyone else). Any item goes, the playing one included (the next starts
 * at once); an item that is already gone is still 200. `value` is null when the room is not (or no longer) a lounge or
 * is disabled: the caller then answers with the room's current music state.
 */
export function removeFromLounge(
  db: Query,
  scope: OrgScope,
  roomId: string,
  itemId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<MusicStateDto | null>> {
  const org = scope.orgId;
  return deps.queue.run(
    keyOf(org, roomId),
    async (): Promise<LoungeResult<MusicStateDto | null>> => {
      const room = await orgQuery<{ disabled: boolean; lounge: boolean }>(
        db,
        scope,
        `select r.disabled_at is not null as disabled, r.music_lounge as lounge from rooms r
       where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", "admin")}`,
        [roomId],
      );
      const r = room.rows[0];
      if (!r) return { ok: false, status: 404, code: "not_found" };
      if (!r.lounge || r.disabled) return { ok: true, value: null };
      const now = deps.now();
      const n = await normalizeLocked(db, scope, roomId, now, lounge);
      const e = removeItem(n.state, itemId, now);
      if (e.changed) {
        lounge.set(org, roomId, e.next);
        signalRoomLocal(org, roomId, "music");
      }
      return { ok: true, value: dtoOf(roomId, e.next, n.facts, now) };
    },
  );
}

/**
 * After a track is hidden or deleted: removes it from every lounge queue of the scope's org (PRE-13). Touches only this org's
 * keys. Best effort and never throws; the read backstop covers a failure. Logs no ids.
 */
export async function syncLounges(
  scope: OrgScope,
  trackId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  const org = scope.orgId;
  for (const roomId of lounge.roomsOfOrg(org)) {
    try {
      await deps.queue.run(keyOf(org, roomId), async () => {
        const now = deps.now();
        const e = trim(settle(lounge.get(org, roomId), now), (i) => i.trackId === trackId, now);
        if (!e.changed) return;
        lounge.set(org, roomId, e.next);
        signalRoomLocal(org, roomId, "music");
      });
    } catch {
      console.error(JSON.stringify({ event: "lounge_sync_failed" }));
    }
  }
}
