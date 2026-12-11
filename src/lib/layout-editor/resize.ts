import { STANDARD_SEAT_SHAPE, type SeatShapeRef } from "@/lib/seat-sets/shape";
import { footprintOfSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { FloorZone, RoomLayout, Rotation } from "@/lib/sprites/layout";
import { seatPartsOfSpec, type LayoutRulesInput } from "@/lib/validate/layout";

type Size = { w: number; h: number };

/**
 * The smallest grid that still holds every item (D116): seat boxes and chair spots, fixture footprints. At least
 * 1 x 1; floors are ignored (they follow `resizeFloors`).
 */
export function minimumGridSize(layout: LayoutRulesInput, specs: ItemSpecLookup): Size {
  let w = 1;
  let h = 1;
  const grow = (x: number, y: number, bw: number, bh: number) => {
    w = Math.max(w, x + bw);
    h = Math.max(h, y + bh);
  };
  for (const s of layout.seats) {
    const parts = seatPartsOfSpec(s, s.shape ?? STANDARD_SEAT_SHAPE, specs);
    if (!parts) continue;
    grow(parts.box.x, parts.box.y, parts.box.w, parts.box.d);
    grow(parts.spot.x, parts.spot.y, 1, 1);
  }
  for (const f of layout.fixtures) {
    const spec = specs(f.sprite);
    if (!spec) continue;
    const [fw, fd] = footprintOfSpec(spec, f.rotation as Rotation);
    grow(f.x, f.y, fw, fd);
  }
  return { w, h };
}

/** Full-room floors stretch, other zones are clipped, empty zones are dropped. Never mutates its input. */
export function resizeFloors(floors: readonly FloorZone[], from: Size, to: Size): FloorZone[] {
  return floors.flatMap((z) => {
    if (z.x === 0 && z.y === 0 && z.w === from.w && z.h === from.h)
      return [{ ...z, w: to.w, h: to.h }];
    const cw = Math.min(z.x + z.w, to.w) - z.x;
    const ch = Math.min(z.y + z.h, to.h) - z.y;
    return cw > 0 && ch > 0 ? [{ ...z, w: cw, h: ch }] : [];
  });
}

/** `minimumGridSize` of a read layout with its seat shapes; 1 x 1 for an unsaved room. */
export function savedLayoutMinimum(
  read: { saved: boolean; layout: RoomLayout; seatShapes: Record<string, SeatShapeRef> },
  specs: ItemSpecLookup,
): Size {
  if (!read.saved) return { w: 1, h: 1 };
  return minimumGridSize(
    {
      ...read.layout,
      seats: read.layout.seats.map((s) => ({ ...s, shape: read.seatShapes[s.id] })),
    },
    specs,
  );
}
