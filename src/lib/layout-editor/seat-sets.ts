import {
  STANDARD_SEAT_SHAPE,
  toSeatShape,
  type SeatShape,
  type SeatShapeRef,
} from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { SeatArtRef } from "@/lib/sprites/item-art";
import type { Draft } from "./types";

/** The shape of a seat with no set: desk and chair, setId null. */
export const STANDARD_REF: SeatShapeRef = { ...STANDARD_SEAT_SHAPE, setId: null };

export const seatSetOf = (x: { set?: SeatShapeRef }): SeatShapeRef => x.set ?? STANDARD_REF;

/** A set's shape with its id, or null when the DTO's mode and keys disagree. */
export function toShapeRef(dto: SeatSetDto): SeatShapeRef | null {
  const shape = toSeatShape(dto.mode, dto.deskKey, dto.chairKey);
  return shape ? { ...shape, setId: dto.id } : null;
}

/** Shapes of the draft's seats by id (`seatId`, else the local key, as in `draftToRoomLayout`). */
export function draftShapes(draft: Draft): Record<string, SeatShape> {
  const out: Record<string, SeatShape> = {};
  for (const i of draft.items) {
    if (i.kind !== "seat") continue;
    const { setId: _setId, ...shape } = seatSetOf(i);
    out[i.seatId ?? i.key] = shape;
  }
  return out;
}

/**
 * Set art of the draft's seats by id (as `draftShapes`), read from each seat's set in `sets` (a seat with no set uses
 * the default set, as the server does). A seat whose set has no art or no image is left out.
 */
export function draftSeatArt(
  draft: Draft,
  sets: readonly SeatSetDto[],
): Record<string, SeatArtRef> {
  const byId = new Map(sets.map((s) => [s.id, s]));
  const fallback = sets.find((s) => s.isDefault);
  const out: Record<string, SeatArtRef> = {};
  for (const i of draft.items) {
    if (i.kind !== "seat") continue;
    const set = byId.get(seatSetOf(i).setId ?? "") ?? (seatSetOf(i).setId ? undefined : fallback);
    const art = set?.art;
    if (!set || !art) continue;
    const any = [art.desk, art.chair].some((r) => Object.values(r).some((a) => a.hasImage));
    if (any) out[i.seatId ?? i.key] = { setId: set.id, art };
  }
  return out;
}

/**
 * Names of hidden sets used by seats that would be placed anew: a new seat, one taken from the stored
 * tray, or a placed seat switched to the set. A placed seat that stays in a hidden set keeps working. Sorted, unique.
 */
export function hiddenNewSeatSets(
  draft: Draft,
  baseline: Draft,
  sets: readonly SeatSetDto[],
): string[] {
  const hidden = new Map(sets.filter((s) => s.hidden).map((s) => [s.id, s.name]));
  const stored = new Set(baseline.tray.map((t) => t.id));
  const was = new Map(
    baseline.items.flatMap((b) =>
      b.kind === "seat" && b.seatId ? [[b.seatId, b.set?.setId]] : [],
    ),
  );
  const names = new Set<string>();
  for (const i of draft.items) {
    if (i.kind !== "seat" || !i.set?.setId) continue;
    // A placed seat is new here only when it was switched to this set (SIM-112).
    const switched = i.seatId !== null && was.has(i.seatId) && was.get(i.seatId) !== i.set.setId;
    if (i.seatId !== null && !stored.has(i.seatId) && !switched) continue;
    const name = hidden.get(i.set.setId);
    if (name !== undefined) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en"));
}
