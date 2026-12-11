import { STANDARD_SEAT_SHAPE } from "@/lib/seat-sets/shape";
import { footprintOfSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { Rotation } from "@/lib/sprites/layout";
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
