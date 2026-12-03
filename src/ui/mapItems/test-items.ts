import { libraryItem } from "@/lib/map-items/library";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";

const NO_ART = { sprite: null, hasImage: false, imageVersion: 0 };

/** A library item as the API returns it, with optional overrides (tests only). */
export function dto(key: string, over: Partial<MapItemDto> = {}): MapItemDto {
  const lib = libraryItem(key)!;
  return {
    ...lib,
    hidden: false,
    art: { n: NO_ART, e: NO_ART, s: NO_ART, w: NO_ART },
    ...over,
  };
}

/** A seat set as the API returns it, with optional overrides (tests only). */
export function seatSet(over: Partial<SeatSetDto> = {}): SeatSetDto {
  return {
    id: "set-1",
    name: "Standard",
    mode: "desk_chair",
    deskKey: "desk.single",
    chairKey: "chair.office",
    hidden: false,
    isDefault: true,
    ...over,
  };
}
