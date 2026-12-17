/** GAM-03 *Where* (OQ-275): the member must be within 2 tiles of the kiosk, both axes (a 5 x 5 area). Pure. */
import { samePresence, type PresenceStamp } from "@/lib/presence/stamp";

export const KIOSK_REACH = 2;

type Tile = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Chebyshev distance from a tile to the nearest tile of the rect; 0 inside it. */
export function chebyshevToRect(t: Tile, r: Rect): number {
  const dx = Math.max(r.x - t.x, 0, t.x - (r.x + r.w - 1));
  const dy = Math.max(r.y - t.y, 0, t.y - (r.y + r.h - 1));
  return Math.max(dx, dy);
}

export function isNearKiosk(t: Tile, kiosk: Rect, reach = KIOSK_REACH): boolean {
  return chebyshevToRect(t, kiosk) <= reach;
}

/**
 * The member's tile as the server sees it: the in-memory position when it belongs to the active check-in and the room's
 * current layout version, else the checked-in seat spot, else null.
 */
export function memberTile(i: {
  entry: { x: number; y: number; layoutVersion: number; presence: PresenceStamp } | null;
  active: PresenceStamp;
  layoutVersion: number;
  seatSpot: Tile | null;
}): Tile | null {
  const e = i.entry;
  if (e && e.layoutVersion === i.layoutVersion && samePresence(e.presence, i.active)) {
    return { x: e.x, y: e.y };
  }
  return i.seatSpot;
}
