import type { MapItemDto } from "@/lib/map-items/types";
import type { LayoutItem } from "@/lib/sprites/layout";

/**
 * The floors the picker offers: catalog floors that are not hidden, plus the room's current floor
 * (a hidden or missing catalog row still shows, from the layout rows, which win).
 */
export function floorOptions(
  catalog: readonly MapItemDto[],
  layoutItems: readonly LayoutItem[],
  currentSprite: string | null,
): LayoutItem[] {
  const layoutRows = new Map(layoutItems.map((i) => [i.builtinKey, i]));
  const out: LayoutItem[] = catalog
    .filter((i) => i.kind === "floor" && !i.hidden)
    .map((i) => layoutRows.get(i.builtinKey) ?? i);
  if (currentSprite !== null && !out.some((i) => i.builtinKey === currentSprite)) {
    const row =
      layoutRows.get(currentSprite) ?? catalog.find((i) => i.builtinKey === currentSprite);
    if (row && row.kind === "floor") out.push(row);
  }
  return out;
}
