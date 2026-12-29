import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { isNearKiosk, memberTile } from "@/lib/lottery/near";
import { spawnTile } from "@/lib/presence/spawn";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid } from "@/lib/sprites/walk-path";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readLayoutRows } from "@/server/layout/layout";
import { roomVersion } from "@/server/positions/positions";
import { activeWhere, CHECKED_IN_AT, PRESENCE_FROM } from "@/server/presence/sql";
import { getPositions, type Positions } from "@/server/realtime/positions";
import type { TxClient } from "@/server/db/tx";
import type { Kiosk } from "./kiosk";

export type ReachResult =
  | { ok: true }
  | { ok: false; status: 409; code: "not_checked_in" }
  | { ok: false; status: 422; code: "not_checked_in_here" | "too_far" };

/**
 * GAM-03 *Where*: an active check-in in the kiosk's room and the member's own tile within 2 tiles of the kiosk, from the
 * PRE-09 position (this process's memory) else the checked-in seat spot. Reads only; never logs a tile.
 */
export async function checkKioskReach(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  tier: Tier,
  memberId: string,
  kiosk: Kiosk,
  now: Date,
  deps: Positions = getPositions(),
  /** A polled read: the walk grid is kept per room and layout stamp in `deps.grids`. */
  cached = false,
): Promise<ReachResult> {
  const { rows } = await orgQuery<{
    id: string;
    seat_id: string | null;
    room_id: string;
    layout_version: number;
    checked_in_at: string;
  }>(
    c,
    scope,
    `select p.id, p.seat_id, p.room_id, r.layout_version, ${CHECKED_IN_AT} as checked_in_at
     from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}
     order by p.checked_in_at desc limit 1`,
    [memberId, workDateUtc7(now)],
  );
  const a = rows[0];
  if (!a) return { ok: false, status: 409, code: "not_checked_in" };
  if (a.room_id !== kiosk.roomId) return { ok: false, status: 422, code: "not_checked_in_here" };

  const active = { id: a.id, roomId: a.room_id, seatId: a.seat_id, checkedInAt: a.checked_in_at };
  const entry = deps.store.get(scope.orgId, kiosk.roomId, memberId);
  let tile = memberTile({ entry, active, layoutVersion: a.layout_version, seatSpot: null });
  if (!tile) {
    const stamp = cached ? await roomVersion(c, scope, tier, kiosk.roomId) : null;
    let grid = stamp ? deps.grids.get(scope.orgId, kiosk.roomId, stamp.key) : null;
    if (!grid) {
      const v = await readLayoutRows(c, scope, sub, kiosk.roomId, tier);
      grid = v && walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes);
      if (grid && stamp) deps.grids.set(scope.orgId, kiosk.roomId, stamp.key, grid);
    }
    if (grid) {
      // A seatless active row is a lobby member (PRE-16): the client draws them on the spawn tile.
      const spot = a.seat_id !== null ? grid.spots[a.seat_id] : spawnTile(grid, memberId);
      tile = spot ? { x: spot.x, y: spot.y } : null;
    }
  }
  if (!tile || !isNearKiosk(tile, { x: kiosk.tileX, y: kiosk.tileY, w: kiosk.w, h: kiosk.h }))
    return { ok: false, status: 422, code: "too_far" };
  return { ok: true };
}
