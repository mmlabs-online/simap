import {
  STANDARD_SEAT_SHAPE,
  toSeatShape,
  type SeatShape,
  type SeatShapeRef,
} from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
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
 * Names of hidden sets used by seats that would be placed anew: a new seat, or one taken from the stored
 * tray. A placed seat of a hidden set keeps working. Sorted, unique.
 */
export function hiddenNewSeatSets(
  draft: Draft,
  baseline: Draft,
  sets: readonly SeatSetDto[],
): string[] {
  const hidden = new Map(sets.filter((s) => s.hidden).map((s) => [s.id, s.name]));
  const stored = new Set(baseline.tray.map((t) => t.id));
  const names = new Set<string>();
  for (const i of draft.items) {
    if (i.kind !== "seat" || !i.set?.setId) continue;
    if (i.seatId !== null && !stored.has(i.seatId)) continue;
    const name = hidden.get(i.set.setId);
    if (name !== undefined) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en"));
}
