import { anchorKey, type SeatShapeRef } from "@/lib/seat-sets/shape";
import { ROTATION_TO_DIR } from "@/lib/sprites/frame-key";
import { footprintOfSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { Rotation } from "@/lib/sprites/layout";
import { seatParts } from "@/lib/sprites/seat-parts";
import type { Direction } from "@/lib/sprites/types";
import { seatClassOf } from "./seat-map";
import type { Tile } from "./walls";
import type { Box, DeskSlot, Facing, PlanDeskGroup, SeatClass } from "./types";

// Copied from seat-parts.ts (private there): the desk's direction is the opposite of the way the person faces.
export const ROTATION_OF: Record<Direction, Rotation> = { s: 0, e: 90, n: 180, w: 270 };
const OPPOSITE: Record<Direction, Direction> = { s: "n", n: "s", e: "w", w: "e" };

/** One desk (or chair) with its spot, as a box of `w` x `d` tiles; `desk` and `spot` are relative to the box. */
export type DeskUnit = {
  sprite: string;
  rotation: Rotation;
  w: number;
  d: number;
  /** Where the seat's anchor sits inside the box. */
  anchor: Tile;
  desk: Tile[];
  spot: Tile;
  blocks: boolean;
};

export type UnitFit =
  | { ok: true; unit: DeskUnit }
  | { ok: false; code: "bad_facing" | "not_in_palette" };

/** Person facing `f`: desk rotation of `opposite(f)`; a chair-only seat turns to `f` itself (spot dir = rotation dir). */
export function deskGeometry(shape: SeatShapeRef, facing: Facing, specs: ItemSpecLookup): UnitFit {
  const sprite = anchorKey(shape);
  const spec = specs(sprite);
  if (!spec) return { ok: false, code: "not_in_palette" };
  const rotation = ROTATION_OF[shape.mode === "chair" ? facing : OPPOSITE[facing]];
  if (!spec.rotations.includes(rotation)) return { ok: false, code: "bad_facing" };
  const fp = footprintOfSpec(spec, rotation);
  const parts = seatParts({ x: 0, y: 0, rotation }, shape, fp, ROTATION_TO_DIR[rotation]);
  const [dw, dd] = parts.desk ? [parts.desk.w, parts.desk.d] : [1, 1];
  const minX = Math.min(0, parts.spot.x);
  const minY = Math.min(0, parts.spot.y);
  const maxX = Math.max(dw - 1, parts.spot.x);
  const maxY = Math.max(dd - 1, parts.spot.y);
  const desk: Tile[] = [];
  if (parts.desk) {
    for (let dy = 0; dy < dd; dy++) {
      for (let dx = 0; dx < dw; dx++) desk.push({ x: dx - minX, y: dy - minY });
    }
  }
  return {
    ok: true,
    unit: {
      sprite,
      rotation,
      w: maxX - minX + 1,
      d: maxY - minY + 1,
      anchor: { x: 0 - minX, y: 0 - minY },
      desk,
      spot: { x: parts.spot.x - minX, y: parts.spot.y - minY },
      blocks: spec.blocks,
    },
  };
}

export type SlotPlacement = {
  slotKey: string;
  seatClass: SeatClass;
  sprite: string;
  x: number;
  y: number;
  rotation: Rotation;
  desk: Tile[];
  spot: Tile;
  blocks: boolean;
};

export type GroupExpansion = {
  /** The whole group: rows, aisles and spots. */
  box: Box;
  aisle: Tile[];
  slots: DeskSlot[];
  placements: SlotPlacement[];
};

/**
 * Rows run perpendicular to the facing (facing n/s: along x, rows stacked along y; e/w: along y, stacked along x),
 * `aisle` tiles between rows. Slot index = row * cols + col, from the group's top-left; key `${id}:${index}`.
 */
export function expandDeskGroup(
  group: PlanDeskGroup,
  shape: SeatShapeRef,
  specs: ItemSpecLookup,
): ({ ok: true } & GroupExpansion) | Extract<UnitFit, { ok: false }> {
  const fit = deskGeometry(shape, group.facing, specs);
  if (!fit.ok) return fit;
  const u = fit.unit;
  const { rows, cols, aisle, x, y } = group;
  const alongX = group.facing === "n" || group.facing === "s";
  const pitch = (alongX ? u.d : u.w) + aisle;
  const box: Box = alongX
    ? { x, y, w: cols * u.w, h: rows * u.d + (rows - 1) * aisle }
    : { x, y, w: rows * u.w + (rows - 1) * aisle, h: cols * u.d };
  const seatClass = seatClassOf(shape);
  const slots: DeskSlot[] = [];
  const placements: SlotPlacement[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const slotKey = `${group.id}:${row * cols + col}`;
      const ux = alongX ? x + col * u.w : x + row * pitch;
      const uy = alongX ? y + row * pitch : y + col * u.d;
      slots.push({ slotKey, seatClass, set: shape });
      placements.push({
        slotKey,
        seatClass,
        sprite: u.sprite,
        x: ux + u.anchor.x,
        y: uy + u.anchor.y,
        rotation: u.rotation,
        desk: u.desk.map((t) => ({ x: ux + t.x, y: uy + t.y })),
        spot: { x: ux + u.spot.x, y: uy + u.spot.y },
        blocks: u.blocks,
      });
    }
  }
  const aisleTiles: Tile[] = [];
  for (let r = 0; r < rows - 1; r++) {
    const start = (alongX ? y : x) + r * pitch + (alongX ? u.d : u.w);
    for (let a = 0; a < aisle; a++) {
      for (let k = 0; k < (alongX ? box.w : box.h); k++) {
        aisleTiles.push(alongX ? { x: x + k, y: start + a } : { x: start + a, y: y + k });
      }
    }
  }
  return { ok: true, box, aisle: aisleTiles, slots, placements };
}
