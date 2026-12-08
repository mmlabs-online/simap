import {
  SET_ART_ITEM,
  emptySetArt,
  seatSetImageFits,
  setArtDirAllowed,
  setArtRoleUsed,
} from "@/lib/seat-sets/art";
import {
  SEAT_SET_ART_ROLES,
  type SeatSetArtDto,
  type SeatSetArtRole,
  type SeatSetDto,
} from "@/lib/seat-sets/types";
import { MAP_ITEM_DIRS } from "@/lib/map-items/types";
import { setImageId } from "@/lib/sprites/item-art";
import type { Direction } from "@/lib/sprites/types";
import type { ImageEntry } from "../deviceTypes/image-url-cache";
import { expectedImageSize } from "./map-item-art";
import { artErrorMessage, artOutcome, checkArtPng, type ArtOutcome } from "./map-item-image";
import type { MapItemsResult } from "./map-items-api";

export type SetArtSection = { role: SeatSetArtRole; itemKey: string; dirs: readonly Direction[] };

/** A set from a previous-image server has no `art`: treat it as no set art. */
export const setArtOf = (set: Pick<SeatSetDto, "art">): SeatSetArtDto => set.art ?? emptySetArt();

/** The `ArtItem` shape the map item art helpers take, for a set's desk or chair (always directional). */
export const setArtItem = (role: SeatSetArtRole) => ({ ...SET_ART_ITEM[role], directional: true });

const keyOf = (set: Pick<SeatSetDto, "deskKey" | "chairKey">, role: SeatSetArtRole) =>
  role === "desk" ? set.deskKey : set.chairKey;

/** Roles the set's mode uses, with the directions each item allows; a role with none is dropped. */
export function setArtSections(
  set: Pick<SeatSetDto, "mode" | "deskKey" | "chairKey">,
): SetArtSection[] {
  const out: SetArtSection[] = [];
  for (const role of SEAT_SET_ART_ROLES) {
    const itemKey = keyOf(set, role);
    if (!setArtRoleUsed(set.mode, role) || !itemKey) continue;
    const dirs = MAP_ITEM_DIRS.filter((d) => setArtDirAllowed(itemKey, d));
    if (dirs.length) out.push({ role, itemKey, dirs });
  }
  return out;
}

/** Directions any section allows, in n/e/s/w order. */
export const setArtDirOptions = (sections: readonly SetArtSection[]): Direction[] =>
  MAP_ITEM_DIRS.filter((d) => sections.some((s) => s.dirs.includes(d)));

export const initialSetArtDir = (options: readonly Direction[]): Direction =>
  options.includes("s") ? "s" : (options[0] ?? "s");

/** Cache entries for the used roles and allowed directions of a set. */
export function setArtImageEntries(set: SeatSetDto): ImageEntry[] {
  const art = setArtOf(set);
  return setArtSections(set).flatMap((s) =>
    s.dirs.map((dir) => ({
      id: setImageId(set.id, s.role, dir),
      hasImage: art[s.role][dir].hasImage,
      imageVersion: art[s.role][dir].imageVersion,
    })),
  );
}

export const checkSeatSetImage = (
  file: { size: number; arrayBuffer(): Promise<ArrayBuffer> },
  role: SeatSetArtRole,
  dir: Direction,
) => checkArtPng(file, (px) => seatSetImageFits(role, dir, px));

export const setArtErrorMessage = (
  code: string,
  role: SeatSetArtRole,
  dir: Direction,
  px?: { width: number; height: number },
) => artErrorMessage(code, setArtItem(role), dir, px);

export const setArtOutcome = (
  result: MapItemsResult<unknown>,
  role: SeatSetArtRole,
  dir: Direction,
): ArtOutcome => artOutcome(result, setArtItem(role), dir);

export const setArtSize = (role: SeatSetArtRole, dir: Direction) =>
  expectedImageSize(setArtItem(role), dir);

/** An upload or delete call; `null` when the client check stopped it. */
export type SetArtAct = () => Promise<MapItemsResult<unknown> | null>;
export type SetArtReload = () => Promise<unknown> | void;
