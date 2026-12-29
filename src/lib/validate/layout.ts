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
import { ARENA_KEY } from "@/lib/sprites/arena";
import { ROTATION_TO_DIR } from "@/lib/sprites/frame-key";
import { XIDACH_TABLE_KEYS, coversXidachSet } from "@/lib/sprites/xidach";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { TUG_MACHINES_PER_ROOM } from "@/lib/tug/settings";
import {
  footprintOfSpec,
  registryFootprints,
  registrySpecs,
  specsWithSizes,
  type FootprintLookup,
  type ItemSpec,
  type ItemSpecLookup,
} from "@/lib/sprites/item-spec";
import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import { KIOSK_KEY } from "@/lib/sprites/kiosk";
import { isSceneKey } from "@/lib/sprites/scene";
import { seatParts, type SeatParts } from "@/lib/sprites/seat-parts";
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
  | "jukebox_limit"
  | "kiosk_limit"
  | "arena_limit"
  | "xidach_table_limit"
  | "tug_machine_limit"
  | "scene_limit"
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
export {
  FIXTURE_GROUPS,
  footprintAt,
  footprintOf,
  registryFootprints,
  spriteInfo,
  type FootprintLookup,
} from "@/lib/sprites/item-spec";

const fail = (code: LayoutRuleCode): LayoutFailure => ({ ok: false, code });
const bad = (field: string): LayoutFailure => ({ ok: false, code: "invalid_request", field });

type Kind = "seat" | "fixture" | "floor";

/** Seat sprites by rule: the shape's anchor, or (no shapes known) any desk or chair. */
type SeatRule = (item: { sprite: string; shape?: SeatShape }, spec: ItemSpec) => boolean;
const anyDeskOrChair: SeatRule = (_item, spec) => spec.kind === "seat" || spec.kind === "chair";
const shapeAnchor: SeatRule = (item) =>
  item.sprite === anchorKey(item.shape ?? STANDARD_SEAT_SHAPE);

function spriteOk(
  kind: Kind,
  sprite: string,
  seatRule: SeatRule,
  specs: ItemSpecLookup,
  item?: object,
): boolean {
  const spec = specs(sprite);
  if (!spec) return false;
  if (kind === "seat") return seatRule({ sprite, ...item }, spec);
  if (kind === "floor") return spec.kind === "floor";
  return spec.kind === "fixture";
}

const inGrid = (x: number, y: number, w: number, h: number, gw: number, gh: number) =>
  x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= gw && y + h <= gh;

/** Indices of fixtures whose footprint touches a desk tile (D61). Items that fail the sprite lookup are skipped. */
export function fixturesOnDesksSpec(layout: LayoutRulesInput, specs: ItemSpecLookup): number[] {
  const cells = (item: RulesItem & { shape?: SeatShape }): number[] => {
    if (item.shape?.mode === "chair") return [];
    const spec = specs(item.sprite);
    if (spec === null || !spec.rotations.includes(item.rotation as Rotation)) return [];
    const fp = footprintOfSpec(spec, item.rotation as Rotation);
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

/** `fixturesOnDesksSpec` over a size lookup (the registry's by default). */
export function fixturesOnDesks(
  layout: LayoutRulesInput,
  lookup: FootprintLookup = registryFootprints,
): number[] {
  return fixturesOnDesksSpec(layout, specsWithSizes(lookup));
}

/** Grid size, sprite names and rotations: the rules that do not depend on item sizes. */
function checkGridSpritesRotations(
  layout: LayoutRulesInput,
  seatRule: SeatRule,
  specs: ItemSpecLookup,
  defer?: (sprite: string) => boolean,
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
      if (kind !== "seat" && defer?.(item.sprite)) continue;
      if (!spriteOk(kind, item.sprite, seatRule, specs, item)) {
        return fail("layout_unknown_sprite");
      }
    }
  }

  const placed = [
    ...layout.seats.map((i) => [i, false] as const),
    ...layout.fixtures.map((i) => [i, true] as const),
  ];
  for (const [item, isFixture] of placed) {
    if (!ROTATIONS.includes(item.rotation)) return fail("layout_bad_rotation");
    if (isFixture && defer?.(item.sprite)) continue;
    const spec = specs(item.sprite);
    if (item.rotation !== 0 && !spec?.directional) return fail("layout_bad_rotation");
    if (!spec?.rotations.includes(item.rotation as Rotation)) return fail("layout_bad_rotation");
  }
  if (layout.fixtures.filter((f) => f.sprite === JUKEBOX_KEY).length > 1)
    return fail("jukebox_limit");
  if (layout.fixtures.filter((f) => f.sprite === KIOSK_KEY).length > 1) return fail("kiosk_limit");
  if (layout.fixtures.filter((f) => f.sprite === ARENA_KEY).length > 1) return fail("arena_limit");
  if (layout.fixtures.filter((f) => XIDACH_TABLE_KEYS.includes(f.sprite)).length > 1)
    return fail("xidach_table_limit");
  if (layout.fixtures.filter((f) => f.sprite === TUG_MACHINE_KEY).length > TUG_MACHINES_PER_ROOM)
    return fail("tug_machine_limit");
  if (layout.fixtures.filter((f) => isSceneKey(f.sprite)).length > 1) return fail("scene_limit");
  return null;
}

/**
 * The size-independent rules: grid, sprites, rotations, a frame per placed item, zones in bounds. `opts.defer`
 * names sprites (Admin-created `custom.<n>` keys) whose spec-dependent checks are left to the save under lock,
 * which reads the catalog; it covers floors and fixtures only, never seats.
 */
export function checkLayoutBasics(
  layout: LayoutRulesInput,
  specs: ItemSpecLookup = registrySpecs,
  opts?: { defer?: (sprite: string) => boolean },
): { ok: true } | LayoutFailure {
  const defer = opts?.defer;
  const early = checkGridSpritesRotations(layout, anyDeskOrChair, specs, defer);
  if (early) return early;
  for (const item of [...layout.seats, ...layout.fixtures.filter((f) => !defer?.(f.sprite))]) {
    const spec = specs(item.sprite);
    if (spec === null || !spec.rotations.includes(item.rotation as Rotation)) {
      return fail("layout_unknown_sprite");
    }
  }
  for (const z of layout.floors) {
    if (!inGrid(z.x, z.y, z.w, z.h, layout.w, layout.h)) return fail("layout_out_of_bounds");
  }
  return { ok: true };
}

/** Desk, chair, spot and box of a seat at its stored place; null without a spec for the sprite or one that refuses the rotation. */
export function seatPartsOfSpec(
  item: RulesItem,
  shape: SeatShape,
  specs: ItemSpecLookup,
): SeatParts | null {
  const spec = specs(item.sprite);
  if (spec === null || !spec.rotations.includes(item.rotation as Rotation)) return null;
  return seatParts(
    { x: item.x, y: item.y, rotation: item.rotation as Rotation },
    shape,
    footprintOfSpec(spec, item.rotation as Rotation),
    ROTATION_TO_DIR[item.rotation as Rotation],
  );
}

/** `seatPartsOfSpec` over a size lookup. */
export function seatPartsOf(
  item: RulesItem,
  shape: SeatShape,
  lookup: FootprintLookup,
): SeatParts | null {
  return seatPartsOfSpec(item, shape, specsWithSizes(lookup));
}

/**
 * First failure in a fixed order: grid, sprite, rotation, bounds (items, zones, chairs), overlap, fixture on a desk.
 * Size, blocking, rotations and kind of every item come from `specs`.
 */
export function checkLayoutRulesSpec(
  layout: LayoutRulesInput,
  specs: ItemSpecLookup,
): { ok: true } | LayoutFailure {
  const early = checkGridSpritesRotations(layout, shapeAnchor, specs);
  if (early) return early;

  type Placed = { x: number; y: number; w: number; d: number; blocks: boolean };
  const placed: Placed[] = [];
  const chairs: { x: number; y: number }[] = [];
  let onXidachSet = false;
  for (const [kind, list] of [
    ["seat", layout.seats],
    ["fixture", layout.fixtures],
  ] as const) {
    for (const item of list) {
      const spec = specs(item.sprite);
      if (spec === null || !spec.rotations.includes(item.rotation as Rotation)) {
        return fail("layout_unknown_sprite");
      }
      const fp = footprintOfSpec(spec, item.rotation as Rotation);
      const parts =
        kind === "seat"
          ? seatPartsOfSpec(
              item,
              (item as { shape?: SeatShape }).shape ?? STANDARD_SEAT_SHAPE,
              specs,
            )
          : null;
      const box = parts?.box ?? { w: fp[0], d: fp[1] };
      if (!inGrid(item.x, item.y, box.w, box.d, layout.w, layout.h)) {
        return fail("layout_out_of_bounds");
      }
      // A chair-only seat's tile is its spot below; it never claims the tile as a desk.
      if (!parts || parts.desk) {
        const at = { x: item.x, y: item.y, w: fp[0], d: fp[1] };
        // A blocking item on the set is refused by the overlap below; rugs and wall decor are refused here (GAM-13).
        if (kind === "fixture" && !spec.blocks && coversXidachSet(layout.fixtures, at)) {
          onXidachSet = true;
        }
        placed.push({ ...at, blocks: spec.blocks });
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

  if (onXidachSet) return fail("layout_overlap");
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
  if (fixturesOnDesksSpec(layout, specs).length > 0) return fail("layout_fixture_on_desk");
  return { ok: true };
}

/** `checkLayoutRulesSpec` over a size lookup (the registry's by default). */
export function checkLayoutRules(
  layout: LayoutRulesInput,
  lookup: FootprintLookup = registryFootprints,
): { ok: true } | LayoutFailure {
  return checkLayoutRulesSpec(layout, specsWithSizes(lookup));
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
export function validateLayoutSaveSpec(
  body: unknown,
  specs: ItemSpecLookup,
  shapes: Readonly<Record<string, SeatShape>> = {},
): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  const parsed = parseShape(body);
  if (!parsed.ok) return parsed;
  const rules = checkLayoutRulesSpec(
    {
      ...parsed.value,
      seats: parsed.value.seats.map((s) => (shapes[s.id] ? { ...s, shape: shapes[s.id] } : s)),
    },
    specs,
  );
  if (!rules.ok) return rules;
  if (!floorCellsWithinCap(parsed.value.floors, parsed.value.w, parsed.value.h)) {
    return bad("floors");
  }
  return parsed;
}

/** `validateLayoutSaveSpec` over a size lookup (the registry's by default). */
export function validateLayoutSave(
  body: unknown,
  lookup: FootprintLookup = registryFootprints,
  shapes: Readonly<Record<string, SeatShape>> = {},
): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  return validateLayoutSaveSpec(body, specsWithSizes(lookup), shapes);
}

/** Shape (400), then the size-independent rules (422) and the floor cap; sizes are checked in the save. */
export function parseLayoutSave(
  body: unknown,
  specs: ItemSpecLookup = registrySpecs,
  opts?: { defer?: (sprite: string) => boolean },
): { ok: true; value: LayoutSaveValue } | LayoutFailure {
  const parsed = parseShape(body);
  if (!parsed.ok) return parsed;
  const rules = checkLayoutBasics(parsed.value, specs, opts);
  if (!rules.ok) return rules;
  if (!floorCellsWithinCap(parsed.value.floors, parsed.value.w, parsed.value.h)) {
    return bad("floors");
  }
  return parsed;
}
