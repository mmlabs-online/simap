import type { ApiErrorCode } from "@/lib/api/error";
import { SEAT_LIMITS } from "@/lib/seats/types";
import type {
  FloorZone,
  LayoutSaveValue,
  Placement,
  Rotation,
  SeatPlacement,
} from "@/lib/sprites/layout";
import { STANDARD_SEAT_SHAPE, anchorKey, type SeatShape } from "@/lib/seat-sets/shape";
import { ROTATION_TO_DIR, resolveFrameKey } from "@/lib/sprites/frame-key";
import { seatParts, type SeatParts } from "@/lib/sprites/seat-parts";
import { PLACEABLE_ENTRIES, REGISTRY } from "@/lib/sprites/registry";
import { rotationAllowed } from "@/lib/sprites/rotations";
import { isCanonicalUuid } from "./uuid";

export const LAYOUT_LIMITS = {
  grid: 64,
  seats: SEAT_LIMITS.list,
  fixtures: 2000,
  devicesPerSeat: 8,
  floors: 64,
  floorCells: 2,
  bodyBytes: 262_144,
  maxVersion: 2_147_483_647,
} as const;

export type LayoutRuleCode = Extract<
  ApiErrorCode,
  | "layout_out_of_bounds"
  | "layout_overlap"
  | "layout_bad_rotation"
  | "layout_unknown_sprite"
  | "layout_fixture_on_desk"
>;

/** 400 `invalid_request` carries the offending field; the 422 codes carry none. */
export type LayoutFailure =
  | { ok: false; code: "invalid_request"; field: string }
  | { ok: false; code: LayoutRuleCode };

type RulesItem = { sprite: string; x: number; y: number; rotation: number };

/** What the rules need: no ids and no codes, so a `RoomLayout` and a `LayoutSaveValue` both fit. */
export type LayoutRulesInput = {
  w: number;
  h: number;
  floors: readonly FloorZone[];
  /** A seat without a `shape` is Standard (desk and chair). */
  seats: readonly (RulesItem & { shape?: SeatShape })[];
  fixtures: readonly RulesItem[];
};

const ROTATIONS: readonly number[] = [0, 90, 180, 270];
export const FIXTURE_GROUPS: readonly string[] = [
  "bin",
  "cabinet",
  "chart",
  "circulation",
  "clock",
  "cooler",
  "door",
  "label",
  "lamp",
  "marker",
  "partition",
  "plant",
  "prop",
  "rack",
  "screen",
  "shelf",
  "sofa",
  "table",
  "wall",
  "whiteboard",
  "window",
];

type SpriteInfo = { group: string; directional: boolean };

/** Base keys only: a directional sprite is stored without its `.n/.e/.s/.w` suffix (A3). */
const SPRITES: ReadonlyMap<string, SpriteInfo> = (() => {
  const map = new Map<string, SpriteInfo>();
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    if (entry.dir === null) map.set(key, { group: entry.group, directional: false });
  }
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    if (entry.dir !== null) map.set(key.slice(0, -2), { group: entry.group, directional: true });
  }
  return map;
})();

/** Group and directional flag of a base sprite key, or null when the registry has none. */
export function spriteInfo(sprite: string): SpriteInfo | null {
  return SPRITES.get(sprite) ?? null;
}

/** Footprint in tiles for a base key at a rotation, read from the registry (never swapped here). */
export function footprintOf(sprite: string, rotation: Rotation): [number, number] | null {
  const key = resolveFrameKey(sprite, rotation);
  if (key === null) return null;
  return REGISTRY[key].tiles ?? [1, 1];
}

/**
 * Size of a base key at rotation 0 in tiles, or null when unknown. Lives here, not in `map-items`,
 * because `map-items/library.ts` imports this module (a back-import would be a load-order cycle).
 */
export type FootprintLookup = (baseKey: string) => readonly [number, number] | null;

/** The registry's sizes (a partial wall without a rotation-0 frame counts as 1x1, like the library seed). */
export const registryFootprints: FootprintLookup = (k) =>
  spriteInfo(k) ? (footprintOf(k, 0) ?? [1, 1]) : null;

/** Footprint at a rotation from a lookup: null without a frame for the rotation or a size; 90/270 swap w and h. */
export function footprintAt(
  sprite: string,
  rotation: Rotation,
  lookup: FootprintLookup,
): [number, number] | null {
  if (resolveFrameKey(sprite, rotation) === null) return null;
  const size = lookup(sprite);
  if (size === null) return null;
  return rotation === 90 || rotation === 270 ? [size[1], size[0]] : [size[0], size[1]];
}

const fail = (code: LayoutRuleCode): LayoutFailure => ({ ok: false, code });
const bad = (field: string): LayoutFailure => ({ ok: false, code: "invalid_request", field });

type Kind = "seat" | "fixture" | "floor";

/** Seat sprites by rule: the shape's anchor, or (no shapes known) any desk or chair. */
type SeatRule = (item: { sprite: string; shape?: SeatShape }, info: SpriteInfo) => boolean;
const anyDeskOrChair: SeatRule = (_item, info) => info.group === "desk" || info.group === "chair";
const shapeAnchor: SeatRule = (item) =>
  item.sprite === anchorKey(item.shape ?? STANDARD_SEAT_SHAPE);

function spriteOk(kind: Kind, sprite: string, seatRule: SeatRule, item?: object): boolean {
  const info = SPRITES.get(sprite);
  if (!info) return false;
  if (kind === "seat") return seatRule({ sprite, ...item }, info);
  if (kind === "floor") return info.group === "floor" && !info.directional;
  return FIXTURE_GROUPS.includes(info.group);
}

const inGrid = (x: number, y: number, w: number, h: number, gw: number, gh: number) =>
  x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= gw && y + h <= gh;

/** Indices of fixtures whose footprint touches a desk tile (D61). Items that fail the sprite lookup are skipped. */
export function fixturesOnDesks(
  layout: LayoutRulesInput,
  lookup: FootprintLookup = registryFootprints,
): number[] {
  const cells = (item: RulesItem & { shape?: SeatShape }): number[] => {
    if (item.shape?.mode === "chair") return [];
    const fp = footprintAt(item.sprite, item.rotation as Rotation, lookup);
    if (fp === null) return [];
    const out: number[] = [];
    for (let dy = 0; dy < fp[1]; dy++) {
      for (let dx = 0; dx < fp[0]; dx++) out.push((item.y + dy) * 1000 + item.x + dx);
    }
    return out;
  };
  const desk = new Set(layout.seats.flatMap(cells));
  const hits: number[] = [];
  layout.fixtures.forEach((f, i) => {
    if (cells(f).some((c) => desk.has(c))) hits.push(i);
  });
  return hits;
}

/** Grid size, sprite names and rotations: the rules that do not depend on item sizes. */
function checkGridSpritesRotations(
  layout: LayoutRulesInput,
  seatRule: SeatRule,
): LayoutFailure | null {
  const { grid } = LAYOUT_LIMITS;
  if (!Number.isSafeInteger(layout.w) || layout.w < 1 || layout.w > grid) {
    return fail("layout_out_of_bounds");
  }
  if (!Number.isSafeInteger(layout.h) || layout.h < 1 || layout.h > grid) {
    return fail("layout_out_of_bounds");
  }

  const groups: [Kind, readonly { sprite: string; shape?: SeatShape }[]][] = [
    ["floor", layout.floors],
    ["seat", layout.seats],
    ["fixture", layout.fixtures],
  ];
  for (const [kind, list] of groups) {
    for (const item of list) {
      if (!spriteOk(kind, item.sprite, seatRule, item)) return fail("layout_unknown_sprite");
    }
  }

  for (const item of [...layout.seats, ...layout.fixtures]) {
    if (!ROTATIONS.includes(item.rotation)) return fail("layout_bad_rotation");
    if (item.rotation !== 0 && !SPRITES.get(item.sprite)?.directional) {
      return fail("layout_bad_rotation");
    }
    if (!rotationAllowed(item.sprite, item.rotation)) return fail("layout_bad_rotation");
  }
  return null;
}

/** The size-independent rules: grid, sprites, rotations, a frame per placed item, zones in bounds. */
export function checkLayoutBasics(layout: LayoutRulesInput): { ok: true } | LayoutFailure {
  const early = checkGridSpritesRotations(layout, anyDeskOrChair);
  if (early) return early;
  for (const item of [...layout.seats, ...layout.fixtures]) {
    if (resolveFrameKey(item.sprite, item.rotation as Rotation) === null) {
      return fail("layout_unknown_sprite");
    }
  }
  for (const z of layout.floors) {
    if (!inGrid(z.x, z.y, z.w, z.h, layout.w, layout.h)) return fail("layout_out_of_bounds");
  }
  return { ok: true };
}

/** Desk, chair, spot and box of a seat at its stored place; null without a frame or a size for the sprite and rotation. */
export function seatPartsOf(
  item: RulesItem,
  shape: SeatShape,
  lookup: FootprintLookup,
): SeatParts | null {
  const key = resolveFrameKey(item.sprite, item.rotation as Rotation);
  const fp = footprintAt(item.sprite, item.rotation as Rotation, lookup);
  if (key === null || fp === null) return null;
  return seatParts(
    { x: item.x, y: item.y, rotation: item.rotation as Rotation },
    shape,
    fp,
    REGISTRY[key].dir ?? ROTATION_TO_DIR[item.rotation as Rotation],
  );
}

/**
 * First failure in a fixed order: grid, sprite, rotation, bounds (items, zones, chairs), overlap, fixture on a desk.
 * Item sizes come from `lookup` (registry by default); blocking, direction and chairs stay on the registry.
 */
export function checkLayoutRules(
  layout: LayoutRulesInput,
  lookup: FootprintLookup = registryFootprints,
): { ok: true } | LayoutFailure {
  const early = checkGridSpritesRotations(layout, shapeAnchor);
  if (early) return early;

  type Placed = { x: number; y: number; w: number; d: number; blocks: boolean };
  const placed: Placed[] = [];
  const chairs: { x: number; y: number }[] = [];
  for (const [kind, list] of [
    ["seat", layout.seats],
    ["fixture", layout.fixtures],
  ] as const) {
    for (const item of list) {
      const key = resolveFrameKey(item.sprite, item.rotation as Rotation);
      const fp = footprintAt(item.sprite, item.rotation as Rotation, lookup);
      if (key === null || fp === null) return fail("layout_unknown_sprite");
      const parts =
        kind === "seat"
          ? seatPartsOf(item, (item as { shape?: SeatShape }).shape ?? STANDARD_SEAT_SHAPE, lookup)
          : null;
      const box = parts?.box ?? { w: fp[0], d: fp[1] };
      if (!inGrid(item.x, item.y, box.w, box.d, layout.w, layout.h)) {
        return fail("layout_out_of_bounds");
      }
      // A chair-only seat's tile is its spot below; it never claims the tile as a desk.
      if (!parts || parts.desk) {
        placed.push({ x: item.x, y: item.y, w: fp[0], d: fp[1], blocks: REGISTRY[key].blocks });
      }
      if (parts) chairs.push(parts.spot);
    }
  }
  for (const z of layout.floors) {
    if (!inGrid(z.x, z.y, z.w, z.h, layout.w, layout.h)) return fail("layout_out_of_bounds");
  }
  for (const c of chairs) {
    if (!inGrid(c.x, c.y, 1, 1, layout.w, layout.h)) return fail("layout_out_of_bounds");
  }

  const taken = new Set<number>();
  for (const p of placed) {
    if (!p.blocks) continue;
    for (let dy = 0; dy < p.d; dy++) {
      for (let dx = 0; dx < p.w; dx++) {
        const cell = (p.y + dy) * layout.w + p.x + dx;
        if (taken.has(cell)) return fail("layout_overlap");
        taken.add(cell);
      }
    }
  }
  const chairCells = new Set<number>();
  for (const c of chairs) {
    const cell = c.y * layout.w + c.x;
    if (taken.has(cell) || chairCells.has(cell)) return fail("layout_overlap");
    chairCells.add(cell);
  }
  if (fixturesOnDesks(layout, lookup).length > 0) return fail("layout_fixture_on_desk");
  return { ok: true };
}

/** Total floor cells (overlaps counted) within `floorCells` times the grid area. Zones must be in bounds already. */
export function floorCellsWithinCap(floors: readonly FloorZone[], w: number, h: number): boolean {
  let total = 0;
  for (const z of floors) total += z.w * z.h;
  return total <= w * h * LAYOUT_LIMITS.floorCells;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const hasExactKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** Shape only (400). */
function parseShape(body: unknown): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  if (
    !isPlainObject(body) ||
    !hasExactKeys(body, ["baseVersion", "w", "h", "floors", "seats", "fixtures"])
  ) {
    return bad("body");
  }
  if (
    !isInt(body.baseVersion) ||
    body.baseVersion < 0 ||
    body.baseVersion > LAYOUT_LIMITS.maxVersion
  ) {
    return bad("baseVersion");
  }
  if (!isInt(body.w)) return bad("w");
  if (!isInt(body.h)) return bad("h");
  const { floors, seats, fixtures } = body;
  if (!Array.isArray(floors) || floors.length > LAYOUT_LIMITS.floors) return bad("floors");
  if (!Array.isArray(seats) || seats.length > LAYOUT_LIMITS.seats) return bad("seats");
  if (!Array.isArray(fixtures) || fixtures.length > LAYOUT_LIMITS.fixtures) return bad("fixtures");

  const outFloors: FloorZone[] = [];
  for (const z of floors) {
    if (!isPlainObject(z) || !hasExactKeys(z, ["sprite", "x", "y", "w", "h"])) return bad("floors");
    if (typeof z.sprite !== "string" || !isInt(z.x) || !isInt(z.y) || !isInt(z.w) || !isInt(z.h)) {
      return bad("floors");
    }
    outFloors.push({ sprite: z.sprite, x: z.x, y: z.y, w: z.w, h: z.h });
  }

  const outSeats: SeatPlacement[] = [];
  const seen = new Set<string>();
  for (const s of seats) {
    const base = ["id", "sprite", "x", "y", "rotation"] as const;
    if (!isPlainObject(s) || !(hasExactKeys(s, base) || hasExactKeys(s, [...base, "seatSetId"]))) {
      return bad("seats");
    }
    const withSet = Object.hasOwn(s, "seatSetId");
    if (withSet && !isCanonicalUuid(s.seatSetId)) return bad("seats");
    if (!isCanonicalUuid(s.id) || seen.has(s.id)) return bad("seats");
    seen.add(s.id);
    if (typeof s.sprite !== "string" || !isInt(s.x) || !isInt(s.y) || !isInt(s.rotation)) {
      return bad("seats");
    }
    outSeats.push({
      id: s.id,
      sprite: s.sprite,
      x: s.x,
      y: s.y,
      rotation: s.rotation as Rotation,
      ...(withSet ? { seatSetId: s.seatSetId as string } : {}),
    });
  }

  const outFixtures: Omit<Placement, "id">[] = [];
  for (const f of fixtures) {
    if (!isPlainObject(f) || !hasExactKeys(f, ["sprite", "x", "y", "rotation"])) {
      return bad("fixtures");
    }
    if (typeof f.sprite !== "string" || !isInt(f.x) || !isInt(f.y) || !isInt(f.rotation)) {
      return bad("fixtures");
    }
    outFixtures.push({ sprite: f.sprite, x: f.x, y: f.y, rotation: f.rotation as Rotation });
  }

  const value: LayoutSaveValue = {
    baseVersion: body.baseVersion,
    w: body.w,
    h: body.h,
    floors: outFloors,
    seats: outSeats,
    fixtures: outFixtures,
  };
  return { ok: true, value };
}

/** Shape (400), then the layout rules (422); `shapes` (by seat id) is the editor's per-seat shape. Pure: the caller maps the failure to a response. */
export function validateLayoutSave(
  body: unknown,
  lookup: FootprintLookup = registryFootprints,
  shapes: Readonly<Record<string, SeatShape>> = {},
): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  const parsed = parseShape(body);
  if (!parsed.ok) return parsed;
  const rules = checkLayoutRules(
    {
      ...parsed.value,
      seats: parsed.value.seats.map((s) => (shapes[s.id] ? { ...s, shape: shapes[s.id] } : s)),
    },
    lookup,
  );
  if (!rules.ok) return rules;
  if (!floorCellsWithinCap(parsed.value.floors, parsed.value.w, parsed.value.h)) {
    return bad("floors");
  }
  return parsed;
}

/** Shape (400), then the size-independent rules (422) and the floor cap; sizes are checked in the save. */
export function parseLayoutSave(
  body: unknown,
): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  const parsed = parseShape(body);
  if (!parsed.ok) return parsed;
  const rules = checkLayoutBasics(parsed.value);
  if (!rules.ok) return rules;
  if (!floorCellsWithinCap(parsed.value.floors, parsed.value.w, parsed.value.h)) {
    return bad("floors");
  }
  return parsed;
}
