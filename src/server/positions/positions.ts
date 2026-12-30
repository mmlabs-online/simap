import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { spawnTile } from "@/lib/presence/spawn";
import { samePresence, type PresenceStamp } from "@/lib/presence/stamp";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { OwnPositionResponse, RoomPositionsResponse } from "@/lib/realtime/positions";
import { decideSceneSpot } from "@/lib/realtime/scene-hold";
import { decideSit } from "@/lib/realtime/sit-spots";
import { sceneIdAt, scenePlaces } from "@/lib/sprites/scene-spots";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { fallbackTile } from "@/lib/sprites/sit-fallback";
import { walkGrid, walkTarget, type WalkGrid } from "@/lib/sprites/walk-path";
import type { PositionWrite } from "@/lib/validate/position";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { getRoomLayout } from "@/server/layout/layout";
import { activeWhere, CHECKED_IN_AT, PRESENCE_FROM } from "@/server/presence/sql";
import { signalRoomLocal } from "@/server/realtime";
import { getPositions, type PositionEntry, type Positions } from "@/server/realtime/positions";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { ownChair } from "@/server/xidach/chair-owner";
import type { TxPool } from "@/server/db/tx";

type Db = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PositionRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "not_checked_in" | "spot_taken" | "not_your_chair" }
  | { ok: false; status: 422; code: "not_checked_in_here" | "position_invalid" };

export type SetPositionResult = { ok: true; value: OwnPositionResponse } | PositionRefusal;
export type ListPositionsResult =
  | { ok: true; value: RoomPositionsResponse }
  | { ok: false; status: 404; code: "not_found" };

type RoomStamp = { version: number; key: string };

/**
 * The room's layout version and the grid cache key: the version plus a cheap stamp of the seats, seat sets and map
 * items the grid is built from (they change without a version bump). All subqueries are scoped by org (R6).
 */
export async function roomVersion(
  db: Pick<Db, "query">,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
): Promise<RoomStamp | null> {
  const { rows } = await orgQuery<{ layout_version: number; stamp: string }>(
    db,
    scope,
    `select r.layout_version,
       (select count(*) || ':' || coalesce(max(s.updated_at)::text, '') || ':'
          || coalesce(md5(string_agg(s.id::text || ':' || coalesce(s.seat_set_id::text, ''), ',' order by s.id)), '')
        from seats s where s.org_id = r.org_id and s.room_id = r.id)
       || '|' || (select coalesce(max(q.updated_at)::text, '') from seat_sets q where q.org_id = r.org_id)
       || '|' || (select coalesce(max(i.updated_at)::text, '') from map_items i where i.org_id = r.org_id) as stamp
     from rooms r where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", tier)}`,
    [roomId],
  );
  const r = rows[0];
  return r ? { version: r.layout_version, key: `${r.layout_version}|${r.stamp}` } : null;
}

/** The walk grid of the effective layout, built once per grid key per process. */
async function gridFor(
  db: Db,
  scope: OrgScope,
  sub: string,
  tier: Tier,
  roomId: string,
  stamp: RoomStamp,
  deps: Positions,
): Promise<{ grid: WalkGrid; version: number; key: string } | null> {
  const hit = deps.grids.get(scope.orgId, roomId, stamp.key);
  if (hit) return { grid: hit, version: stamp.version, key: stamp.key };
  const r = await getRoomLayout(db, scope, sub, roomId, tier);
  if (!r.ok) return null;
  const v = r.value;
  const grid = walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes);
  deps.grids.set(scope.orgId, roomId, stamp.key, grid);
  return { grid, version: v.version, key: stamp.key };
}

/**
 * Whether a stored position still holds on `grid`: the tile is of the same kind and, for a xì dách chair, the same chair
 * (a moved set can put another chair on the tile).
 */
function stillValid(grid: WalkGrid, e: PositionEntry, ownSeatId: string | null): boolean {
  const t = walkTarget(grid, { x: e.x, y: e.y }, { ownSeatId });
  return (
    t.ok &&
    t.kind !== "own_seat" &&
    (t.kind === "sit") === e.sit &&
    grid.sitSpots[`${e.x},${e.y}`]?.chair === e.chair?.index
  );
}

/**
 * GAM-16: moves the sitter off a chair its new owner takes: a free tile beside it that can be reached from the sitter's
 * own seat (lobby member: spawn tile), standing; without one the entry is cleared and they draw at home.
 */
function freeChair(
  deps: Positions,
  org: string,
  room: string,
  grid: WalkGrid,
  holder: PositionEntry,
  now: number,
) {
  const { chair: _, ...e } = holder;
  const { seatId } = e.presence;
  const home = seatId === null ? spawnTile(grid, e.memberId) : grid.spots[seatId];
  const tile = home ? fallbackTile(grid, e, home) : null;
  if (tile)
    deps.store.set(org, room, { ...e, ...tile, sit: false, updatedAt: now, heldSince: now });
  else deps.store.clear(org, room, e.memberId);
}

/** Clears the entry and signals the room only when an entry was removed (synchronous). */
function clearAndSignal(deps: Positions, org: string, room: string, memberId: string) {
  const had = deps.store.get(org, room, memberId) !== null;
  deps.store.clear(org, room, memberId);
  if (had) signalRoomLocal(org, room, "positions");
}

/** The room's active check-ins by member id (same filter as the read); one org-scoped query. */
async function activeInRoom(db: Db, scope: OrgScope, roomId: string, today: string) {
  const { rows } = await orgQuery<{
    member_id: string;
    id: string;
    seat_id: string | null;
    checked_in_at: string;
  }>(
    db,
    scope,
    `select p.member_id, p.id, p.seat_id, ${CHECKED_IN_AT} as checked_in_at
     from ${PRESENCE_FROM}
       join members m on m.org_id = p.org_id and m.id = p.member_id
     where p.org_id = $1 and p.room_id = $2 and ${activeWhere("$3")} and m.status = 'active'`,
    [roomId, today],
  );
  return new Map<string, PresenceStamp>(
    rows.map((r) => [
      r.member_id,
      { id: r.id, roomId, seatId: r.seat_id, checkedInAt: r.checked_in_at },
    ]),
  );
}

/**
 * PRE-09: the member's own position. Checks, in order: room visible (404), own active check-in (409), in this room
 * (422), destination valid on the saved layout (422), xì dách chair owned (409 `not_your_chair`, GAM-16), sit spot
 * free (409 `spot_taken`). Validate, arbitrate and store happen in one synchronous block, so of two writes to one spot
 * the first accepted wins; the chair owner is read just before it. Occupancy is derived from the stored positions
 * (memory only). With `anySpot` on a scene place (PRE-17) the server may give another place of that
 * tile's scene, or take over one held too long, and answers with the tile given.
 */
export async function setOwnPosition(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  input: PositionWrite,
  now: Date,
  deps: Positions = getPositions(),
): Promise<SetPositionResult> {
  const stamp = await roomVersion(db, scope, tier, roomId);
  if (stamp === null) return { ok: false, status: 404, code: "not_found" };
  if (access === "super_admin") return { ok: false, status: 409, code: "not_checked_in" };

  const { rows: me } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2 and status = 'active'",
    [sub],
  );
  const memberId = me[0]?.id;
  if (!memberId) return { ok: false, status: 409, code: "not_checked_in" };
  const { rows: act } = await orgQuery<{
    id: string;
    seat_id: string | null;
    room_id: string;
    checked_in_at: string;
  }>(
    db,
    scope,
    `select p.id, p.seat_id, p.room_id, ${CHECKED_IN_AT} as checked_in_at
     from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}
     order by p.checked_in_at desc limit 1`,
    [memberId, workDateUtc7(now)],
  );
  const a = act[0];
  if (!a) return { ok: false, status: 409, code: "not_checked_in" };
  if (a.room_id !== roomId) return { ok: false, status: 422, code: "not_checked_in_here" };

  // Another member on the destination tile, seen before the awaits: read who is still checked in so that a holder who
  // left is not mistaken for a sitter. No holder (the usual case) costs no query. A holder written after this point is
  // newer than `readAt` and counts as active.
  let fresh: Map<string, PresenceStamp> | null = null;
  let readAt = 0;
  // With `anySpot` any other holder in the room matters: a member who checked out must not make a scene look full.
  if (
    input.kind === "move" &&
    deps.store
      .list(scope.orgId, roomId)
      .some(
        (e) =>
          e.memberId !== memberId &&
          e.sit &&
          (input.anySpot || (e.x === input.x && e.y === input.y)),
      )
  ) {
    readAt = now.getTime();
    fresh = await activeInRoom(db, scope, roomId, workDateUtc7(now));
  }

  const g = await gridFor(db, scope, sub, tier, roomId, stamp, deps);
  if (!g) return { ok: false, status: 404, code: "not_found" };

  // Nothing before the owner query below reads the store for a decision; from it to the end there is no await.
  if (input.kind === "reset") {
    clearAndSignal(deps, scope.orgId, roomId, memberId);
    return { ok: true, value: { position: null, layoutVersion: g.version } };
  }
  const t = walkTarget(g.grid, { x: input.x, y: input.y }, { ownSeatId: a.seat_id });
  if (!t.ok) return { ok: false, status: 422, code: "position_invalid" };
  if (t.kind === "own_seat") {
    clearAndSignal(deps, scope.orgId, roomId, memberId);
    return { ok: true, value: { position: null, layoutVersion: g.version } };
  }
  const sit = t.kind === "sit";
  if (input.sit !== undefined && input.sit !== sit)
    return { ok: false, status: 422, code: "position_invalid" };
  const presence = {
    id: a.id,
    roomId: a.room_id,
    seatId: a.seat_id,
    checkedInAt: a.checked_in_at,
  };
  let { x, y } = input;
  const chair = sit ? g.grid.sitSpots[`${x},${y}`]?.chair : undefined;
  // The last await: validate and store happen in one tick after it.
  let owned: PositionEntry["chair"] | null = null;
  if (chair !== undefined) owned = await ownChair(db, scope, roomId, memberId);
  const isStale = (e: PositionEntry) => {
    if (fresh === null || e.updatedAt >= readAt) return false;
    const a = fresh.get(e.memberId);
    return !a || !samePresence(a, e.presence);
  };
  let claim: PositionEntry["chair"];
  if (chair !== undefined) {
    // Before any write. A sitter may repeat the position after the round; nobody else gets on without owning the chair.
    const cur = deps.store.get(scope.orgId, roomId, memberId);
    const held =
      cur !== null &&
      cur.x === x &&
      cur.y === y &&
      cur.chair?.index === chair &&
      samePresence(cur.presence, presence);
    claim = owned?.index === chair ? owned : held ? cur.chair : undefined;
    // A newer round gave the chair to someone else while this write waited.
    const newer = (e: PositionEntry) =>
      e.memberId !== memberId &&
      e.chair?.index === chair &&
      e.chair.openedAt >= claim!.openedAt &&
      !isStale(e);
    if (!claim || deps.store.list(scope.orgId, roomId).some(newer))
      return { ok: false, status: 409, code: "not_your_chair" };
  }
  if (sit) {
    // Holders written for an older layout are re-checked against this grid first (a removed or moved item frees them).
    const room = deps.store.list(scope.orgId, roomId);
    for (const e of room) {
      if (e.memberId === memberId || e.gridKey === g.key) continue;
      if (stillValid(g.grid, e, e.presence.seatId)) {
        deps.store.set(scope.orgId, roomId, { ...e, layoutVersion: g.version, gridKey: g.key });
      } else deps.store.clear(scope.orgId, roomId, e.memberId);
    }
    const entries = deps.store.list(scope.orgId, roomId);
    const probe = { x, y, memberId };
    let clear: string[] = [];
    // Only the scene of the tile sent: a full scene never gives a place of another one.
    const scene = sceneIdAt(g.grid, probe);
    if (chair !== undefined) {
      for (const e of entries) {
        if (e.memberId === memberId || !e.sit || e.x !== x || e.y !== y) continue;
        if (isStale(e)) clear.push(e.memberId);
        else freeChair(deps, scope.orgId, roomId, g.grid, e, now.getTime());
      }
    } else if (input.anySpot && scene !== null) {
      const places = scenePlaces(g.grid, scene);
      const d = decideSceneSpot(entries, probe, places, now.getTime(), isStale);
      if (!d.ok) return { ok: false, status: 409, code: "spot_taken" };
      ({ x, y, clear } = d);
    } else {
      const d = decideSit(entries, probe, isStale);
      if (!d.ok) return { ok: false, status: 409, code: "spot_taken" };
      clear = d.clear;
    }
    for (const id of clear) deps.store.clear(scope.orgId, roomId, id);
  }
  // The held time runs per place: it restarts with another tile or another check-in, not with a repeated write.
  const prev = deps.store.get(scope.orgId, roomId, memberId);
  const kept =
    prev !== null &&
    prev.x === x &&
    prev.y === y &&
    prev.sit === sit &&
    samePresence(prev.presence, presence);
  deps.store.set(scope.orgId, roomId, {
    memberId,
    x,
    y,
    sit,
    workDate: workDateUtc7(now),
    layoutVersion: g.version,
    gridKey: g.key,
    presence,
    updatedAt: now.getTime(),
    heldSince: kept ? prev.heldSince : now.getTime(),
    ...(claim ? { chair: claim } : {}),
  });
  signalRoomLocal(scope.orgId, roomId, "positions");
  return {
    ok: true,
    value: { position: { x, y, sit }, layoutVersion: g.version },
  };
}

/**
 * PRE-09: the room's positions for any org member. An entry is dropped when its member is no longer actively
 * checked in here with the same check-in (check-out, reopen, move seat, D82, deactivation, day change), and, after a
 * layout save, when the new layout makes it invalid (spec LAY-01 clearing).
 */
export async function listRoomPositions(
  db: Db,
  scope: OrgScope,
  sub: string,
  tier: Tier,
  roomId: string,
  now: Date,
  deps: Positions = getPositions(),
): Promise<ListPositionsResult> {
  const stamp = await roomVersion(db, scope, tier, roomId);
  if (stamp === null) return { ok: false, status: 404, code: "not_found" };
  const version = stamp.version;
  const today = workDateUtc7(now);
  const entries = deps.store.list(scope.orgId, roomId);
  const empty = (): ListPositionsResult => ({
    ok: true,
    value: { roomId, workDate: today, layoutVersion: version, positions: [] },
  });
  if (entries.length === 0) return empty();

  const active = await activeInRoom(db, scope, roomId, today);
  let live: PositionEntry[] = [];
  for (const e of entries) {
    const a = active.get(e.memberId);
    if (a && samePresence(a, e.presence)) live.push(e);
    else deps.store.clear(scope.orgId, roomId, e.memberId);
  }

  let current = version;
  if (live.some((e) => e.gridKey !== stamp.key)) {
    const g = await gridFor(db, scope, sub, tier, roomId, stamp, deps);
    if (g) {
      current = g.version;
      // No await below: re-check each stale entry against the new grid. A write during the await above replaced the
      // entry; keep the replacement as is and never overwrite or clear it with this stale decision.
      const kept: PositionEntry[] = [];
      for (const e of live) {
        if (e.gridKey === g.key) {
          kept.push(e);
          continue;
        }
        const cur = deps.store.get(scope.orgId, roomId, e.memberId);
        if (cur !== e) {
          if (cur) kept.push(cur);
          continue;
        }
        if (stillValid(g.grid, e, active.get(e.memberId)!.seatId)) {
          const bumped = { ...e, layoutVersion: g.version, gridKey: g.key };
          deps.store.set(scope.orgId, roomId, bumped);
          kept.push(bumped);
        } else deps.store.clear(scope.orgId, roomId, e.memberId);
      }
      live = kept;
    }
  }
  return {
    ok: true,
    value: {
      roomId,
      workDate: today,
      layoutVersion: current,
      positions: live
        .map((e) => ({ memberId: e.memberId, x: e.x, y: e.y, sit: e.sit }))
        .sort((a, b) => (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0)),
    },
  };
}
