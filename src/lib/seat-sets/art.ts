import { artDirAllowed, mapItemImageFits } from "@/lib/map-items/art";
import { libraryItem, type LibraryItem } from "@/lib/map-items/library";
import { MAP_ITEM_DIRS } from "@/lib/map-items/types";
import type { Direction } from "@/lib/sprites/types";
import {
  SEAT_SET_ART_ROLES,
  type SeatSetArtDto,
  type SeatSetArtRole,
  type SeatSetMode,
} from "./types";

/** A path segment as a role, or null. */
export const seatSetArtRole = (s: string): SeatSetArtRole | null =>
  (SEAT_SET_ART_ROLES as readonly string[]).includes(s) ? (s as SeatSetArtRole) : null;

/**
 * A set's desk is always a 2 x 1 `seat` item and its chair a 1 x 1 `chair` item (`seatSetItemOk`, both kinds are
 * fixed size), so the image size depends only on role and direction, never on data.
 */
export const SET_ART_ITEM: Record<
  SeatSetArtRole,
  Pick<LibraryItem, "kind"> & { w: number; h: number }
> = {
  desk: { kind: "seat", w: 2, h: 1 },
  chair: { kind: "chair", w: 1, h: 1 },
};

/** The map item image rule (D66 7) for a set's desk or chair. */
export function seatSetImageFits(
  role: SeatSetArtRole,
  dir: Direction,
  px: { width: number; height: number },
): boolean {
  const it = SET_ART_ITEM[role];
  return mapItemImageFits(it, dir, it.w, it.h, px);
}

/** The mode uses the role's item (a desk-only set has no chair). */
export const setArtRoleUsed = (mode: SeatSetMode, role: SeatSetArtRole): boolean =>
  role === "desk" ? mode !== "chair" : mode !== "desk";

/** The direction is one the role's item allows (the map item rule). An unknown or missing key allows nothing. */
export function setArtDirAllowed(itemKey: string | null, dir: Direction): boolean {
  const it = itemKey ? libraryItem(itemKey) : undefined;
  return it ? artDirAllowed(it, dir) : false;
}

export function emptySetArt(): SeatSetArtDto {
  const dirs = () =>
    Object.fromEntries(MAP_ITEM_DIRS.map((d) => [d, { hasImage: false, imageVersion: 0 }]));
  return { desk: dirs(), chair: dirs() } as SeatSetArtDto;
}

export type SetArtRow = { role: string; dir: string; file: string | null; version: number };

/** Rows of one set to the DTO. A removed image keeps its version; unknown role or dir rows are ignored. */
export function setArtFromRows(rows: readonly SetArtRow[]): SeatSetArtDto {
  const art = emptySetArt();
  for (const r of rows) {
    const role = seatSetArtRole(r.role);
    if (!role || !(MAP_ITEM_DIRS as readonly string[]).includes(r.dir)) continue;
    art[role][r.dir as Direction] = { hasImage: r.file !== null, imageVersion: r.version };
  }
  return art;
}
