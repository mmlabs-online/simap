import "server-only";
import { randomUUID } from "node:crypto";
import type { Tier } from "@/lib/auth/tier";
import {
  dropRefund,
  exitRefunds,
  planAdd,
  queueLimit,
  refundsOf,
  removeItem,
  settleSplit,
  trim,
  type LoungeItem,
  type LoungeRefund,
  type LoungeState,
} from "@/lib/music/lounge";
import { planSkip } from "@/lib/points/music-charge";
import type { JukeboxTrackDto, LoungeItemDto, MusicStateDto } from "@/lib/music/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "@/server/points/balance";
import {
  chargeMusic,
  readMusicPrices,
  refundQueueCharge,
  writeMusicRefunds,
} from "@/server/points/music-charge";
import { findLedgerRowByKey, insertLedgerRow } from "@/server/points/ledger";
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
  | Refusal<"queue_full", 409>
  | Refusal<"price_changed", 409>
  | Refusal<"not_enough_points", 422>;
export type LoungeResult<T> = { ok: true; value: T } | LoungeRefusal;

// Lock order (SIM-160, SIM-195): lounge add takes the track row `for share`, then the member row `for no key update`
// (taken first and never upgraded, so two adds of one member queue instead of deadlocking; PTS-01), then the room row
// `for share`, and no advisory lock (it never touches `jukebox_playlist_entries`). Nothing awaits the room task while
// holding a DB lock except the add itself, which only delays that room's music reads.
// Upload (SIM-185): the preflight takes room task, member row, room row (`for share`) and releases the task before the
// Drive upload; the library store takes the `simap.music:<org>` advisory lock, then (PTS-12) the member row
// `for no key update`, outside any room task, and never a jukebox lock; no path takes the member row and then waits for
// the advisory lock (the preflight's transaction has ended before the Drive call). The append takes the room task and
// only reads.
// Skip (SIM-196): room task, then the normalise (before the transaction), then the skipper's member row `for no key
// update` (first), the room row `for share`, and the ledger inserts (the owner's row is taken `for key share` by the FK).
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
 * Writes drop refunds (OQ-195). Never throws and never checks `enabled` (refunds are written while points are off); the
 * writer skips a deactivated member. A failed write is lost and logged without ids (AC5).
 */
async function writeDropRefunds(db: Query, scope: OrgScope, list: LoungeRefund[]): Promise<void> {
  if (list.length === 0) return;
  const byId = new Map(list.map((r) => [r.item.id, r]));
  try {
    await writeMusicRefunds(
      db,
      scope,
      [...byId.values()].map((r) => ({
        memberId: r.item.memberId,
        itemId: r.item.id,
        trackId: r.item.trackId,
        amount: r.amount,
      })),
    );
  } catch {
    console.error(JSON.stringify({ event: "lounge_refund_failed" }));
  }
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
  const sp = settleSplit(cur, now);
  let state = sp.next;
  const refunds = refundsOf(sp.cut, sp.dropped);
  let facts = noFacts();
  let trimmed = false;
  if (state) {
    facts = await factsOf(db, scope, state.items);
    const drop = (i: LoungeItem) => !facts.tracks.has(i.trackId) || !facts.names.has(i.memberId);
    // Before the trim, which restarts the head's clock; the writer skips a deactivated member (no refund).
    refunds.push(...exitRefunds(state, drop, now));
    const t = trim(state, drop, now);
    state = t.next;
    trimmed = t.changed;
  }
  // Refunds first (OQ-196: before the items are dropped), then memory and the signal; no await after the store write.
  await writeDropRefunds(db, scope, refunds);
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
    await clearLoungeLocked(db, scope, roomId, now, lounge);
    return dtoOf(roomId, undefined, noFacts(), now);
  }
  const n = await normalizeLocked(db, scope, roomId, now, lounge);
  return dtoOf(roomId, n.state, n.facts, now);
}

/**
 * Inside a room task: refunds the queue's paid items (a stale date by the day-end rules, else the playing head half and
 * the rest full), then forgets the queue and signals when it held items (unless `opts.signal` is false). Never throws on a
 * failed refund write; never enters the room task.
 */
export async function clearLoungeLocked(
  db: Query,
  scope: OrgScope,
  room: string,
  now: number,
  lounge: LoungeStore = getLounge(),
  opts: { signal: boolean } = { signal: true },
): Promise<boolean> {
  const org = scope.orgId;
  const cur = lounge.get(org, room);
  if (!cur) return false;
  const sp = settleSplit(cur, now);
  await writeDropRefunds(db, scope, [
    ...refundsOf(sp.cut, sp.dropped),
    ...exitRefunds(sp.next, () => true, now),
  ]);
  lounge.delete(org, room);
  if (opts.signal) signalRoomLocal(org, room, "music");
  return true;
}

/** The room's queue is emptied (disable, unmark). A repeat finds it empty and signals nothing. */
export function clearLounge(
  db: Query,
  scope: OrgScope,
  room: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  return deps.queue.run(keyOf(scope.orgId, room), async () => {
    await clearLoungeLocked(db, scope, room, deps.now(), lounge);
  });
}

/**
 * Inside a transaction, after the caller's track lock if any. Takes the member row (`memberLock`) and the room row
 * `for share`, then refuses in this order: room (404), lounge (409), then `afterRoom` (the add's replay check, only
 * with a member row; `true` ends the checks with `replay`), a member row (422), an active check-in (409), in this room
 * (422). Shared by add and upload.
 */
async function checkInLocked(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  today: string,
  memberLock: "share" | "no key update" = "share",
  afterRoom?: (memberId: string) => Promise<boolean>,
): Promise<
  LoungeRefusal | { ok: true; replay: boolean; member: { id: string; displayName: string } }
> {
  const me =
    access === "super_admin"
      ? { rows: [] }
      : await orgQuery<{ id: string; display_name: string }>(
          c,
          scope,
          `select id, display_name from members where org_id = $1 and sub = $2 and status = 'active' for ${memberLock}`,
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
  if (member && afterRoom && (await afterRoom(member.id)))
    return { ok: true, replay: true, member: { id: member.id, displayName: member.display_name } };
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
  return {
    ok: true,
    replay: false,
    member: { id: member.id, displayName: member.display_name },
  };
}

/**
 * PRE-15 add with the PTS-12 charge. Inside the room task: the stored queue is normalised first (it may write), then
 * one transaction takes the locks and checks, in this order: track row, member row `for no key update`, room (404),
 * lounge (409), a replay of `opts.requestId` (200, nothing written), a member row (422), an active check-in (409), in
 * this room (422), track (404), hidden (422), the queue refusals on the in-memory state (409), then the charge
 * (`price_changed` 409, `not_enough_points` 422) and its ledger row. A refusal commits nothing. After the commit, with
 * no await in between, the item is appended (D183, OQ-194 a). `opts.expectedPrice` is the queue price the member saw.
 */
export function addToLounge(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  trackId: string,
  opts: { requestId: string | null; expectedPrice: number | null } = {
    requestId: null,
    expectedPrice: null,
  },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<MusicStateDto>> {
  const org = scope.orgId;
  return deps.queue.run(keyOf(org, roomId), async (): Promise<LoungeResult<MusicStateDto>> => {
    const now = deps.now();
    const today = workDateUtc7(new Date(now));
    // Before the charge transaction: a normalise may write (and must not sit inside it).
    const n = await normalizeLocked(db, scope, roomId, now, lounge);
    const requestId = opts.requestId ?? randomUUID();
    const itemId = randomUUID();
    const out = await withTx(
      db,
      async (
        c,
      ): Promise<
        | LoungeRefusal
        | { ok: true; replay: true }
        | {
            ok: true;
            replay: false;
            item: LoungeItem;
            track: JukeboxTrackDto;
            name: string;
            upload: Upload;
            memberId: string;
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
        const ck = await checkInLocked(
          c,
          scope,
          sub,
          access,
          tier,
          roomId,
          today,
          "no key update",
          opts.requestId === null
            ? undefined
            : async (memberId) =>
                (await findLedgerRowByKey(c, scope, memberId, "music_queue", requestId)) !== null,
        );
        if (!ck.ok) return ck;
        if (ck.replay) return { ok: true, replay: true };
        const member = { id: ck.member.id, display_name: ck.member.displayName };
        const tr = t.rows[0];
        if (!tr) return { ok: false, status: 404, code: "not_found" };
        if (tr.hidden) return { ok: false, status: 422, code: "track_hidden" };
        const item: LoungeItem = {
          id: itemId,
          trackId,
          memberId: member.id,
          durationMs: tr.duration_ms,
          paid: 0,
        };
        const plan = planAdd(n.state, item, now, lounge.reserved(org, roomId));
        if (!plan.ok) return { ok: false, status: 409, code: plan.code };
        const ch = await chargeMusic(c, scope, {
          memberId: member.id,
          actorSub: sub,
          ref: requestId,
          reason: tr.title,
          parts: "queue",
          expectedPrice: opts.expectedPrice,
        });
        if (!ch.ok)
          return ch.code === "price_changed"
            ? { ok: false, status: 409, code: ch.code }
            : { ok: false, status: 422, code: ch.code };
        return {
          ok: true,
          replay: false,
          item: { ...item, paid: ch.paidQueue },
          track: { id: trackId, title: tr.title, artist: tr.artist, durationMs: tr.duration_ms },
          name: member.display_name,
          upload: {
            name: tr.uploaded_by_name,
            deactivated: tr.uploaded_by_deactivated === true,
            at: new Date(tr.uploaded_at).toISOString(),
          },
          memberId: member.id,
        };
      },
    );
    if (!out.ok) return out;

    // No await from here to the store write (OQ-194 a). The re-plan at the later time can only be more permissive than
    // the in-transaction plan (items ended, a new work date), and it keeps `plan.next` free of a stale work date.
    const now2 = deps.now();
    const sp = settleSplit(lounge.get(org, roomId), now2);
    const cur = sp.next;
    if (out.replay) return { ok: true, value: dtoOf(roomId, cur, n.facts, now2) };
    const final = planAdd(cur, out.item, now2, lounge.reserved(org, roomId));
    if (!final.ok) {
      // The in-transaction plan passed, so this cannot happen; no ids in the log.
      console.error(JSON.stringify({ event: "lounge_add_not_queued" }));
      if (out.item.paid > 0)
        await refundQueueCharge(db, scope, {
          memberId: out.memberId,
          itemId,
          amount: out.item.paid,
          reason: out.track.title,
        });
      return { ok: false, status: 409, code: final.code };
    }
    lounge.set(org, roomId, final.next);
    signalRoomLocal(org, roomId, "music");
    n.facts.tracks.set(out.track.id, out.track);
    n.facts.names.set(out.item.memberId, out.name);
    n.facts.uploads.set(out.track.id, out.upload);
    // After the store write (OQ-194 a): a day end that rolled during the add refunds the stale items it dropped.
    await writeDropRefunds(db, scope, refundsOf(sp.cut, sp.dropped));
    return { ok: true, value: dtoOf(roomId, final.next, n.facts, now2) };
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
 * After the upload's commit: releases the reservation and appends the track as the member's item (`itemId` and the
 * queue price `paid` come from the caller, which refunds `paid` when `queued` is false). `queued` is false when the room
 * is not (or no longer) a lounge, is disabled or gone (a 404 refusal), or the append was refused: the track stays in
 * the library only and the caller answers with the room's current state. A member who checked out meanwhile still
 * gets the item (PRE-15); a track hidden or deleted meanwhile is trimmed by the read backstop.
 */
export function appendUploadedTrack(
  db: Query,
  scope: OrgScope,
  roomId: string,
  reservation: UploadReservation,
  track: JukeboxTrackDto & { uploadedAt: string },
  item: { id: string; paid: number },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<{ queued: boolean; state: MusicStateDto | null }>> {
  const org = scope.orgId;
  const notQueued = { ok: true, value: { queued: false, state: null } } as const;
  return deps.queue.run(
    keyOf(org, roomId),
    async (): Promise<LoungeResult<{ queued: boolean; state: MusicStateDto | null }>> => {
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
      if (!r.lounge || r.disabled) return notQueued;
      const now = deps.now();
      const n = await normalizeLocked(db, scope, roomId, now, lounge);
      const plan = planAdd(
        n.state,
        {
          id: item.id,
          trackId: track.id,
          memberId: reservation.member.id,
          durationMs: track.durationMs,
          paid: item.paid,
        },
        now,
        lounge.reserved(org, roomId),
      );
      if (!plan.ok) {
        // The reservation held the slot, so this cannot happen; no ids in the log.
        console.error(JSON.stringify({ event: "lounge_upload_not_queued" }));
        return notQueued;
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
      return { ok: true, value: { queued: true, state: dtoOf(roomId, plan.next, n.facts, now) } };
    },
  );
}

/**
 * PRE-15 / PTS-12 member skip of the playing item. Inside the room task: the queue is normalised first (it may write),
 * then one transaction takes the skipper's member row `for no key update` and the room row, refuses (404, 409
 * `not_a_lounge`, 422 `not_allowed`, 409 `not_checked_in`, 422 `not_checked_in_here`), answers a stale `itemId` (not the
 * playing head) as `skipped: false` with nothing charged, and for another member's item refuses with `planSkip`
 * (`not_allowed` with points off, `price_changed`, `not_enough_points`), then writes the `music_skip` row and the owner's
 * refund. A refusal commits nothing. After the commit, with no await in between, the item leaves the queue (D183,
 * OQ-194 a). Nothing names the skipper to anyone else.
 */
export function skipLoungeItem(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  itemId: string,
  opts: { expectedPrice: number | null },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LoungeResult<MusicStateDto & { skipped: boolean }>> {
  const org = scope.orgId;
  return deps.queue.run(
    keyOf(org, roomId),
    async (): Promise<LoungeResult<MusicStateDto & { skipped: boolean }>> => {
      const now = deps.now();
      const today = workDateUtc7(new Date(now));
      // Before the transaction: a normalise may write. A head trimmed here is stale, so it is never charged.
      const n = await normalizeLocked(db, scope, roomId, now, lounge);
      const head = n.state?.items[0];
      const out = await withTx(
        db,
        async (c): Promise<LoungeRefusal | { ok: true; kind: "stale" | "skip" }> => {
          const ck = await checkInLocked(
            c,
            scope,
            sub,
            access,
            tier,
            roomId,
            today,
            "no key update",
          );
          if (!ck.ok) return ck;
          if (!head || head.id !== itemId) return { ok: true, kind: "stale" };
          const own = head.memberId === ck.member.id;
          const prices = await readMusicPrices(c, scope);
          const spend =
            !own && prices.enabled && prices.skip > 0
              ? (await readMemberBalance(c, scope, ck.member.id)).spend
              : 0;
          const plan = planSkip({
            own,
            enabled: prices.enabled,
            skipPrice: prices.skip,
            expectedPrice: opts.expectedPrice,
            spend,
            paid: head.paid,
          });
          if (!plan.ok)
            return plan.code === "price_changed"
              ? { ok: false, status: 409, code: plan.code }
              : { ok: false, status: 422, code: plan.code };
          if (plan.charge > 0) {
            const led = await insertLedgerRow(c, scope, {
              memberId: ck.member.id,
              amount: -plan.charge,
              source: "music_skip",
              ref: itemId,
              reason: n.facts.tracks.get(head.trackId)?.title ?? null,
              actor: sub,
            });
            // Already paid for this item: the queue still advances, with no second refund.
            if (!led.inserted) return { ok: true, kind: "skip" };
          }
          await writeMusicRefunds(c, scope, [
            { memberId: head.memberId, itemId, trackId: head.trackId, amount: plan.refund },
          ]);
          return { ok: true, kind: "skip" };
        },
      );
      if (!out.ok) return out;
      // No await from here to the store write (OQ-194 a); the same `now` as the head check.
      if (out.kind === "stale")
        return { ok: true, value: { ...dtoOf(roomId, n.state, n.facts, now), skipped: false } };
      const e = removeItem(n.state, itemId, now);
      lounge.set(org, roomId, e.next);
      signalRoomLocal(org, roomId, "music");
      return { ok: true, value: { ...dtoOf(roomId, e.next, n.facts, now), skipped: true } };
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
      const refund = dropRefund(n.state, itemId, now);
      const e = removeItem(n.state, itemId, now);
      if (e.changed) {
        lounge.set(org, roomId, e.next);
        signalRoomLocal(org, roomId, "music");
      }
      if (e.changed && refund) {
        // After the memory change, so a failed write never wedges a read; the refund is then lost (logged, no ids).
        try {
          await writeMusicRefunds(db, scope, [
            {
              memberId: refund.item.memberId,
              itemId,
              trackId: refund.item.trackId,
              amount: refund.amount,
            },
          ]);
        } catch {
          console.error(JSON.stringify({ event: "lounge_refund_failed" }));
        }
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
  db: Query,
  scope: OrgScope,
  trackId: string,
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<void> {
  const org = scope.orgId;
  for (const roomId of lounge.roomsOfOrg(org)) {
    try {
      await deps.queue.run(keyOf(org, roomId), async () => {
        if (!lounge.get(org, roomId)?.items.some((i) => i.trackId === trackId)) return;
        // The hide or delete is committed, so the facts no longer hold the track: the trim drops and refunds it.
        await normalizeLocked(db, scope, roomId, deps.now(), lounge);
      });
    } catch {
      console.error(JSON.stringify({ event: "lounge_sync_failed" }));
    }
  }
}
