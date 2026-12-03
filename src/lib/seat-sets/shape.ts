import { SEAT_SET_MODES, type SeatSetMode } from "./types";

/** What one seat is made of (LAY-07 phase 2): desk and chair, desk only, or chair only. */
export type SeatShape =
  | { mode: "desk_chair"; deskKey: string; chairKey: string }
  | { mode: "desk"; deskKey: string; chairKey: null }
  | { mode: "chair"; deskKey: null; chairKey: string };

/** A seat's shape and the set it came from; `setId` is null when neither the seat nor the org has a set. */
export type SeatShapeRef = SeatShape & { setId: string | null };

/** Mirrors the default set seed of `20261203120000_seat_sets.sql`: the shape of a seat with no set. */
export const STANDARD_SEAT_SHAPE: Extract<SeatShape, { mode: "desk_chair" }> = {
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
};

/** The key a seat's placement stores as its sprite: the desk, or the chair of a chair-only seat. */
export const anchorKey = (shape: SeatShape): string =>
  shape.mode === "chair" ? shape.chairKey : shape.deskKey;

/** A shape from a mode and keys, or null when they disagree (like `seat_sets_keys_check`). */
export function toSeatShape(mode: unknown, deskKey: unknown, chairKey: unknown): SeatShape | null {
  if (!(SEAT_SET_MODES as readonly unknown[]).includes(mode)) return null;
  const m = mode as SeatSetMode;
  const desk = typeof deskKey === "string" && deskKey !== "";
  const chair = typeof chairKey === "string" && chairKey !== "";
  if (m === "desk_chair" && desk && chair) {
    return { mode: m, deskKey: deskKey as string, chairKey: chairKey as string };
  }
  if (m === "desk" && desk && chairKey === null) {
    return { mode: m, deskKey: deskKey as string, chairKey: null };
  }
  if (m === "chair" && chair && deskKey === null) {
    return { mode: m, deskKey: null, chairKey: chairKey as string };
  }
  return null;
}
