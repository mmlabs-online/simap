import { STANDARD_SEAT_SHAPE, type SeatShape } from "@/lib/seat-sets/shape";
import type { Rotation } from "./layout";
import { ROTATION_TO_DIR, resolveFrameKey } from "./frame-key";
import type { Direction } from "./types";

const ROTATION_OF: Record<Direction, Rotation> = { s: 0, e: 90, n: 180, w: 270 };
const OPPOSITE: Record<Direction, Direction> = { s: "n", n: "s", e: "w", w: "e" };

/** The chair a desk implies (nothing is stored): its tile and frame. The person sits on the near side. */
export function chairFor(
  desk: { x: number; y: number },
  footprint: [number, number],
  dir: Direction,
  chairKey: string = STANDARD_SEAT_SHAPE.chairKey,
): { x: number; y: number; key: string } {
  const [w, d] = footprint;
  const cx = desk.x + Math.floor((w - 1) / 2);
  const cy = desk.y + Math.floor((d - 1) / 2);
  const facing = OPPOSITE[dir];
  const key = resolveFrameKey(chairKey, ROTATION_OF[facing]) ?? `${chairKey}.${facing}`;
  switch (dir) {
    case "s":
      return { x: cx, y: desk.y + d, key };
    case "n":
      return { x: cx, y: desk.y - 1, key };
    case "e":
      return { x: desk.x + w, y: cy, key };
    case "w":
      return { x: desk.x - 1, y: cy, key };
  }
}

type Box = { x: number; y: number; w: number; d: number };

export type SeatParts = {
  anchorKey: string;
  /** The desk footprint; null for a chair-only seat. */
  desk: (Box & { key: string }) | null;
  /** The drawn chair frame; null for a desk-only seat. */
  chair: { key: string; x: number; y: number } | null;
  /** Where the person sits or stands; for a desk-only seat this tile stays reserved. */
  spot: { x: number; y: number; dir: Direction; pose: "sit" | "stand" };
  /** The seat's box: the desk, or the 1 x 1 chair tile. */
  box: Box;
};

/** Desk, chair, spot and box of one placed seat. `footprint` and `deskDir` describe the desk (ignored for chair-only). */
export function seatParts(
  p: { x: number; y: number; rotation: Rotation },
  shape: SeatShape,
  footprint: [number, number],
  deskDir: Direction,
): SeatParts {
  if (shape.mode === "chair") {
    const key = resolveFrameKey(shape.chairKey, p.rotation) ?? shape.chairKey;
    return {
      anchorKey: shape.chairKey,
      desk: null,
      chair: { key, x: p.x, y: p.y },
      spot: { x: p.x, y: p.y, dir: ROTATION_TO_DIR[p.rotation], pose: "sit" },
      box: { x: p.x, y: p.y, w: 1, d: 1 },
    };
  }
  const c = chairFor(p, footprint, deskDir, shape.chairKey ?? undefined);
  return {
    anchorKey: shape.deskKey,
    desk: { key: shape.deskKey, x: p.x, y: p.y, w: footprint[0], d: footprint[1] },
    chair: shape.mode === "desk_chair" ? c : null,
    spot: {
      x: c.x,
      y: c.y,
      dir: OPPOSITE[deskDir],
      pose: shape.mode === "desk_chair" ? "sit" : "stand",
    },
    box: { x: p.x, y: p.y, w: footprint[0], d: footprint[1] },
  };
}
