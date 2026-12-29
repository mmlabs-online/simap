import { footprintAtSpec, type ItemSpecLookup } from "./item-spec";
import type { Placement } from "./layout";

/** The library key of the xì dách table fixture (LAY-07, GAM-13). */
export const XIDACH_TABLE_KEY = "table.xidach";

/** The table art has 16 px of headroom above its 3 x 2 footprint (style guide §8). */
export const XIDACH_HEADROOM = 16;

/** The placed table's footprint in tiles (same size rule as the walk grid), or null. */
export function xidachTableRect(
  fixtures: readonly Placement[],
  specs: ItemSpecLookup,
): { tileX: number; tileY: number; w: number; h: number } | null {
  const f = fixtures.find((x) => x.sprite === XIDACH_TABLE_KEY);
  if (!f) return null;
  const fp = footprintAtSpec(f.sprite, f.rotation, specs);
  return fp ? { tileX: f.x, tileY: f.y, w: fp[0], h: fp[1] } : null;
}
