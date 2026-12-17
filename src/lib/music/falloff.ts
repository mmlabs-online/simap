import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import type { Placement } from "@/lib/sprites/layout";
import { footprintAtSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { Motion } from "@/lib/sprites/move";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";

/** Full volume up to this many tiles from the jukebox (PRE-14, OQ-161). */
export const FULL_RADIUS = 2;
/** Silent from this many tiles; linear in between. */
export const SILENT_RADIUS = 12;
/** A viewer with no character in the room hears the jukebox at this fixed volume. */
export const NO_CHARACTER_GAIN = 0.3;

/** A footprint in tiles: top-left tile index and size. */
export type FootRect = { x: number; y: number; w: number; d: number };

/** Where the listener is: a tile, `null` (no character in the room) or "unknown" (a character, not reported yet). */
export type Listener = Tile | null | "unknown";

/** The first jukebox fixture's footprint (same size rule as the walk grid), or null. */
export function jukeboxRect(
  fixtures: readonly Placement[],
  specs: ItemSpecLookup,
): FootRect | null {
  const f = fixtures.find((x) => x.sprite === JUKEBOX_KEY);
  if (!f) return null;
  const fp = footprintAtSpec(f.sprite, f.rotation, specs);
  return fp ? { x: f.x, y: f.y, w: fp[0], d: fp[1] } : null;
}

/** Euclidean distance in tiles from a point to the nearest tile of the footprint (0 inside). */
export function distanceToFootprint(p: Tile, r: FootRect): number {
  const cx = Math.min(Math.max(p.x, r.x), r.x + r.w - 1);
  const cy = Math.min(Math.max(p.y, r.y), r.y + r.d - 1);
  return Math.hypot(p.x - cx, p.y - cy);
}

/** 1 within FULL_RADIUS, linear down to 0 at SILENT_RADIUS. */
export function falloffGain(d: number): number {
  if (Number.isNaN(d)) return 0;
  if (d <= FULL_RADIUS) return 1;
  if (d >= SILENT_RADIUS) return 0;
  return Math.min(1, Math.max(0, (SILENT_RADIUS - d) / (SILENT_RADIUS - FULL_RADIUS)));
}

/** The listener's own volume (0..1) times the source's level, clamped to 0..1; NaN gives 0 (PRE-13, D175). */
export function finalGain(volume01: number, base: number): number {
  const g = volume01 * base;
  return Number.isNaN(g) ? 0 : Math.min(1, Math.max(0, g));
}

/** The source's level for a listener. A lounge (`spatial` false) returns 1: no falloff, so the heard level is the listener's own volume (PRE-15, D175). */
export function listenGain(i: {
  spatial: boolean;
  rect: FootRect | null;
  listener: Listener;
}): number {
  if (!i.spatial) return 1;
  if (i.listener === null) return NO_CHARACTER_GAIN;
  if (i.listener === "unknown" || i.rect === null) return 0;
  return falloffGain(distanceToFootprint(i.listener, i.rect));
}

/** The own character's tile when it is not walking: its rest tile, or the seat spot at the seat. */
export function listenerRestTile(
  motion: Motion | null,
  spots: WalkGrid["spots"],
  ownSeatId: string | null,
): Tile | null {
  if (motion && motion.rest.kind !== "seat") return motion.rest.tile;
  if (motion && motion.seatId === null) return motion.spawn ?? null;
  const id = motion?.seatId ?? ownSeatId;
  const s = id === null ? undefined : spots[id];
  return s ? { x: s.x, y: s.y } : null;
}

/** Who listens: null when the viewer cannot steer, else the last reported tile of this room, else "unknown". */
export function listenerOf(i: {
  steer: boolean;
  roomId: string | null;
  report: { roomId: string | null; tile: Tile | null } | null;
}): Listener {
  if (!i.steer) return null;
  return i.report && i.report.roomId === i.roomId ? i.report.tile : "unknown";
}
