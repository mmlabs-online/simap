import { MAP_ITEM_LIMITS } from "@/lib/map-items/types";
import type { SeatSetArtDto, SeatSetArtRole } from "@/lib/seat-sets/types";
import { STANDARD_SEAT_SHAPE, type SeatShape, type SeatShapeRef } from "@/lib/seat-sets/shape";
import type { LayoutItem, RoomLayout, Rotation } from "./layout";
import type { Direction, SpriteFrame } from "./types";

// Import rule: this file must never import `@/lib/map-items/art` or `library` or `./placement`
// (cycle: library -> validate/layout -> placement -> item-art).

/** Same table as `ROTATION_TO_DIR` in `placement.ts` (a test asserts equality; no import to avoid a cycle). */
const ROTATION_DIR: Record<Rotation, Direction> = { 0: "s", 90: "e", 180: "n", 270: "w" };
const OPPOSITE: Record<Direction, Direction> = { s: "n", n: "s", e: "w", w: "e" };

/** The natural size of a decoded custom image, in pixels. */
export type ItemImageSize = { w: number; h: number };

/** One custom image a layout needs: a placed `{key, dir}` whose art has an image. */
export type ItemArtEntry = {
  id: string;
  key: string;
  dir: Direction;
  hasImage: true;
  imageVersion: number;
};

/** One custom image of a seat set a layout needs (SIM-111.3): the `role` of set `setId` at `dir`. */
export type SetArtEntry = {
  id: string;
  setId: string;
  role: SeatSetArtRole;
  dir: Direction;
  hasImage: true;
  imageVersion: number;
};

/** Anything the catalog image cache loads for a layout: an item image or a seat set image. */
export type ArtImageEntry = ItemArtEntry | SetArtEntry;

/** The art of the set a seat uses, by seat id (kept apart from the shapes, which the editor draft strips of `setId`). */
export type SeatArtRef = { setId: string; art: SeatSetArtDto };

export type ItemArt =
  | { type: "image"; src: string; version: number; w: number; h: number }
  | { type: "frame"; key: string; library: boolean }
  | { type: "placeholder" };

export const itemImageId = (key: string, dir: Direction): string => `item:${key}|${dir}`;

/** The `{key, dir}` of an item image id; null for anything else (device type ids are uuids). */
export function parseItemImageId(id: string): { key: string; dir: Direction } | null {
  if (!id.startsWith("item:")) return null;
  const at = id.lastIndexOf("|");
  const dir = id.slice(at + 1);
  if (at < 0 || !(dir === "n" || dir === "e" || dir === "s" || dir === "w")) return null;
  return { key: id.slice(5, at), dir };
}

/** A seat set's custom image id (SIM-111.2): `set:<setId>|<role>|<dir>`. Role check is inline (no runtime import). */
export const setImageId = (setId: string, role: SeatSetArtRole, dir: Direction): string =>
  `set:${setId}|${role}|${dir}`;

export function parseSetImageId(
  id: string,
): { setId: string; role: SeatSetArtRole; dir: Direction } | null {
  if (!id.startsWith("set:")) return null;
  const parts = id.slice(4).split("|");
  if (parts.length !== 3) return null;
  const [setId, role, dir] = parts as [string, string, string];
  if (!setId || !(role === "desk" || role === "chair")) return null;
  if (!(dir === "n" || dir === "e" || dir === "s" || dir === "w")) return null;
  return { setId, role, dir };
}

/** The set image of a role and direction, or null when the seat has no set art or that direction has no image. */
export function setArtImage(
  ref: SeatArtRef | undefined,
  role: SeatSetArtRole,
  dir: Direction,
): { id: string; version: number } | null {
  const img = ref?.art[role]?.[dir];
  return ref && img?.hasImage
    ? { id: setImageId(ref.setId, role, dir), version: img.imageVersion }
    : null;
}

/** The direction a seat's chair is drawn at (and preloaded at): opposite of the desk's direction. */
export const seatChairArtDir = (rotation: Rotation): Direction => OPPOSITE[ROTATION_DIR[rotation]];

/** The set art of each seat whose set has art; seats without a set or whose set is missing from `setArt` are absent. */
export function seatArtBySeat(
  shapes: Readonly<Record<string, Pick<SeatShapeRef, "setId">>>,
  setArt: Readonly<Record<string, SeatSetArtDto>> | undefined,
): Record<string, SeatArtRef> {
  const out: Record<string, SeatArtRef> = {};
  if (!setArt) return out;
  for (const [seatId, shape] of Object.entries(shapes)) {
    const art = shape.setId ? setArt[shape.setId] : undefined;
    if (shape.setId && art) out[seatId] = { setId: shape.setId, art };
  }
  return out;
}

type ArtItem = Pick<LayoutItem, "kind" | "directional" | "w" | "h" | "art" | "builtinKey">;

/** The art direction a placed item shows: floors and non-directional items use `s`. */
export const itemArtDir = (item: Pick<ArtItem, "kind" | "directional">, rotation: Rotation) =>
  item.kind === "floor" || !item.directional ? "s" : ROTATION_DIR[rotation];

/** The item's footprint in tiles at a rotation (90/270 swap, LAY-01). */
export const itemBox = (item: Pick<ArtItem, "w" | "h">, rotation: Rotation): [number, number] =>
  rotation === 90 || rotation === 270 ? [item.h, item.w] : [item.w, item.h];

/** D66 7: 32 px per tile in width, per tile up to 32 px taller in height; floors exactly 32 x 32. */
export function imageFits(
  item: Pick<ArtItem, "kind">,
  box: readonly [number, number],
  size: ItemImageSize,
): boolean {
  const { tilePx, overhangPx } = MAP_ITEM_LIMITS;
  if (item.kind === "floor") return size.w === tilePx && size.h === tilePx;
  return (
    size.w === tilePx * box[0] &&
    size.h >= tilePx * box[1] &&
    size.h <= tilePx * box[1] + overhangPx
  );
}

/**
 * Seat set image, then custom image, then chosen package sprite, then the library frame, then the placeholder (spec "Art per item").
 * A custom catalog item has no library frame (`libraryKey` null): it goes straight to the placeholder.
 */
export function resolveItemArt(p: {
  item: ArtItem;
  dir: Direction;
  box: readonly [number, number];
  libraryKey: string | null;
  frames: Readonly<Record<string, SpriteFrame>>;
  image: (key: string, dir: Direction, version: number) => ItemImageSize | null;
  unknown: string[];
  /** The seat set's own image for this slot (SIM-111.3), tried first; `size` is null until decoded. */
  set?: { id: string; version: number; size: ItemImageSize | null };
}): ItemArt {
  if (p.set?.size && imageFits(p.item, p.box, p.set.size)) {
    return {
      type: "image",
      src: p.set.id,
      version: p.set.version,
      w: p.set.size.w,
      h: p.set.size.h,
    };
  }
  const art = p.item.art[p.dir];
  if (art.hasImage) {
    const size = p.image(p.item.builtinKey, p.dir, art.imageVersion);
    if (size && imageFits(p.item, p.box, size)) {
      return {
        type: "image",
        src: itemImageId(p.item.builtinKey, p.dir),
        version: art.imageVersion,
        w: size.w,
        h: size.h,
      };
    }
  }
  if (art.sprite) {
    if (p.frames[art.sprite]) return { type: "frame", key: art.sprite, library: false };
    p.unknown.push(art.sprite);
  }
  if (p.libraryKey !== null) {
    if (p.frames[p.libraryKey]) return { type: "frame", key: p.libraryKey, library: true };
    p.unknown.push(p.libraryKey);
  }
  return { type: "placeholder" };
}

/** The images a layout needs: only placed directions with an image, deduplicated. */
export function placedArtEntries(
  layout: RoomLayout,
  items: readonly LayoutItem[],
  shapes: Readonly<Record<string, SeatShape>> = {},
  seatArt: Readonly<Record<string, SeatArtRef>> = {},
): ArtImageEntry[] {
  const byKey = new Map(items.map((i) => [i.builtinKey, i]));
  const out = new Map<string, ArtImageEntry>();
  const addSet = (ref: SeatArtRef | undefined, role: SeatSetArtRole, dir: Direction) => {
    const img = setArtImage(ref, role, dir);
    if (!ref || !img) return;
    out.set(img.id, {
      id: img.id,
      setId: ref.setId,
      role,
      dir,
      hasImage: true,
      imageVersion: img.version,
    });
  };
  const add = (key: string, dir: Direction) => {
    const art = byKey.get(key)?.art[dir];
    if (!art?.hasImage) return;
    const id = itemImageId(key, dir);
    out.set(id, { id, key, dir, hasImage: true, imageVersion: art.imageVersion });
  };
  for (const zone of layout.floors) add(zone.sprite, "s");
  for (const fx of layout.fixtures) {
    const row = byKey.get(fx.sprite);
    if (row) add(fx.sprite, itemArtDir(row, fx.rotation));
  }
  for (const seat of layout.seats) {
    const shape = shapes[seat.id] ?? STANDARD_SEAT_SHAPE;
    const row = byKey.get(seat.sprite);
    // The anchor is the desk, or the chair of a chair-only seat.
    if (row) {
      add(seat.sprite, itemArtDir(row, seat.rotation));
      addSet(
        seatArt[seat.id],
        shape.mode === "chair" ? "chair" : "desk",
        itemArtDir(row, seat.rotation),
      );
    }
    if (shape.mode === "desk_chair") {
      add(shape.chairKey, seatChairArtDir(seat.rotation));
      if (byKey.has(shape.chairKey))
        addSet(seatArt[seat.id], "chair", seatChairArtDir(seat.rotation));
    }
  }
  return [...out.values()];
}
