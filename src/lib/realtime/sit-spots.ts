/** The part of a stored position the sit-spot decision reads (PRE-09 *Sit spot occupancy*). */
export type SitHolderEntry = { memberId: string; x: number; y: number; sit: boolean };

export type SitDecision = { ok: true; clear: string[] } | { ok: false };

/** The tile key "x,y" used by the walk grid and the client. */
export const sitKey = (x: number, y: number): string => `${x},${y}`;

/**
 * Whether `memberId` may sit on the tile `(x, y)`. `entries` are the room's live entries at the current layout. A holder
 * is another member's entry with `sit` on that tile. A stale holder (`isStale`: no longer checked in with that
 * check-in) does not block and is listed in `clear`. The caller's own entry never blocks (a second tab re-sits).
 * Occupancy is derived from the entries, never stored (PRE-09).
 */
export function decideSit<E extends SitHolderEntry>(
  entries: readonly E[],
  probe: { x: number; y: number; memberId: string },
  isStale: (e: E) => boolean,
): SitDecision {
  const clear: string[] = [];
  for (const e of entries) {
    if (e.memberId === probe.memberId || !e.sit || e.x !== probe.x || e.y !== probe.y) continue;
    if (!isStale(e)) return { ok: false };
    clear.push(e.memberId);
  }
  return { ok: true, clear };
}

/** The tile keys "x,y" of the sit spots in `targets` (other members' positions): the spots the viewer sees as taken. */
export function takenSitKeys(
  targets: Iterable<{ x: number; y: number; sit: boolean }>,
): Set<string> {
  const out = new Set<string>();
  for (const t of targets) if (t.sit) out.add(sitKey(t.x, t.y));
  return out;
}
