/** Which place of a scene a member gets when any will do (PRE-17 *Holding a spot*). Pure code. */
import type { SitHolderEntry } from "./sit-spots";

/** A place held for more than this may go to the next member when the scene is full. */
export const HOLD_LIMIT_MS = 600_000;

export type SceneHolderEntry = SitHolderEntry & { heldSince: number };

export type SceneDecision = { ok: true; x: number; y: number; clear: string[] } | { ok: false };

/**
 * In order: the asked place if free, else the leftmost free one, else the one held longest over `HOLD_LIMIT_MS` (ties:
 * the leftmost), whose holder is in `clear`. `places` are the scene's tiles; stale holders (`isStale`) count as gone and are cleared too.
 */
export function decideSceneSpot<E extends SceneHolderEntry>(
  entries: readonly E[],
  probe: { x: number; y: number; memberId: string },
  places: readonly { x: number; y: number }[],
  now: number,
  isStale: (e: E) => boolean,
): SceneDecision {
  const ordered = [...places].sort((a, b) => a.x - b.x || a.y - b.y);
  const at = (e: E, p: { x: number; y: number }) => e.sit && e.x === p.x && e.y === p.y;
  // The member's own entry is left out, so their place counts as free for them and they never take over anybody.
  const others = entries.filter(
    (e) => e.memberId !== probe.memberId && ordered.some((p) => at(e, p)),
  );
  const clear = others.filter(isStale).map((e) => e.memberId);
  const holders = others.filter((e) => !clear.includes(e.memberId));
  const free = (p: { x: number; y: number }) => !holders.some((e) => at(e, p));
  const open =
    ordered.find((p) => p.x === probe.x && p.y === probe.y && free(p)) ?? ordered.find(free);
  if (open) return { ok: true, x: open.x, y: open.y, clear };
  const oldest = holders
    .filter((e) => now - e.heldSince > HOLD_LIMIT_MS)
    .sort((a, b) => a.heldSince - b.heldSince || a.x - b.x || a.y - b.y)[0];
  return oldest
    ? { ok: true, x: oldest.x, y: oldest.y, clear: [...clear, oldest.memberId] }
    : { ok: false };
}
