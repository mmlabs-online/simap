/** Who is in the picture of a scene (PRE-17) and which place the member holds. Pure code. */
import type { Motion } from "../sprites/move";
import { sceneSpotOf, type Scene } from "../sprites/scene-spots";
import { walkProgress } from "../sprites/walk";
import type { WalkGrid } from "../sprites/walk-path";

/**
 * Arrived: no walk, or the owner's own walk is over and only the pet is still coming (`petTail`), or the walk has ended
 * and is not settled yet (a hidden tab).
 */
function arrived(m: Motion, now: number): boolean {
  if (m.walk === null) return true;
  if (m.walk.kind !== "walk") return false;
  const { phase } = walkProgress(m.walk, now);
  return phase === "petTail" || phase === "done";
}

/**
 * The characters standing or sitting on the scene's places at `now`, left to right, each as at rest (so its pet is in
 * place). One per place: two can share one for a moment during a takeover, and the own character (first) wins.
 */
export function sceneCast(
  own: Motion | null,
  others: Iterable<Motion>,
  grid: WalkGrid,
  now: number,
): Motion[] {
  const byPlace = new Map<string, Motion>();
  for (const m of own ? [own, ...others] : others) {
    const t = sceneSpotOf(m, grid);
    if (!t || !arrived(m, now)) continue;
    const key = `${t.x},${t.y}`;
    if (!byPlace.has(key)) byPlace.set(key, m.walk ? { ...m, walk: null, held: null } : m);
  }
  const tile = (m: Motion) => sceneSpotOf(m, grid)!;
  return [...byPlace.values()].sort((a, b) => tile(a).x - tile(b).x || tile(a).y - tile(b).y);
}

/**
 * The key of the place the own character has reached; null while it walks or is elsewhere. It changes with the room,
 * the scene (its kind or position) and the place, so a countdown knows its place is gone.
 */
export function ownPlaceKey(
  roomId: string,
  scene: Scene | null,
  own: Motion | null,
  grid: WalkGrid | null,
): string | null {
  if (!scene || !grid || !own || own.walk !== null) return null;
  const t = sceneSpotOf(own, grid);
  return t ? `${roomId}|${scene.key}|${scene.x},${scene.y}|${t.x},${t.y}` : null;
}
