import { LAYOUT_LIMITS, checkLayoutRulesSpec, floorCellsWithinCap } from "@/lib/validate/layout";
import { STANDARD_SEAT_SHAPE, anchorKey, type SeatShape } from "@/lib/seat-sets/shape";
import { defaultLayout } from "./default-layout";
import type { FloorZone, LayoutResponse, Placement, Rotation } from "./layout";
import { ROTATION_TO_DIR } from "./frame-key";
import { footprintOfSpec, registrySpecs, type ItemSpecLookup } from "./item-spec";
import { seatParts } from "./seat-parts";
import { coversXidachSet } from "./xidach";

export type StoredPlacement = { sprite: string; x: number; y: number; rotation: number };
export type StoredSeat = {
  id: string;
  code: string;
  placement: StoredPlacement | null;
  /** Desk and chair of the seat's set; missing = Standard. */
  shape?: SeatShape;
};
export type StoredFixture = StoredPlacement & { id: string };
export type StoredRoom = { gridW: number | null; gridH: number | null; floorZones: unknown };

const ZONE_KEYS = ["sprite", "x", "y", "w", "h"];

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** Stored floors are untrusted: all-or-nothing, any problem gives the single default floor. */
export function parseStoredFloors(
  raw: unknown,
  w: number,
  h: number,
  specs: ItemSpecLookup = registrySpecs,
): FloorZone[] {
  const fallback: FloorZone[] = [{ sprite: "floor.wood", x: 0, y: 0, w, h }];
  if (!Array.isArray(raw) || raw.length > LAYOUT_LIMITS.floors) return fallback;
  const out: FloorZone[] = [];
  for (const z of raw as unknown[]) {
    if (typeof z !== "object" || z === null || Array.isArray(z)) return fallback;
    const o = z as Record<string, unknown>;
    if (
      Object.keys(o).length !== ZONE_KEYS.length ||
      !ZONE_KEYS.every((k) => Object.hasOwn(o, k))
    ) {
      return fallback;
    }
    if (typeof o.sprite !== "string" || !isInt(o.x) || !isInt(o.y) || !isInt(o.w) || !isInt(o.h)) {
      return fallback;
    }
    const zone: FloorZone = { sprite: o.sprite, x: o.x, y: o.y, w: o.w, h: o.h };
    if (!checkLayoutRulesSpec({ w, h, floors: [zone], seats: [], fixtures: [] }, specs).ok) {
      return fallback;
    }
    out.push(zone);
  }
  return floorCellsWithinCap(out, w, h) ? out : fallback;
}

/**
 * A room's layout from stored rows, which are untrusted. Never throws and never yields a layout that
 * `checkLayoutRules` refuses. Seats stay reachable: a seat that cannot keep its place takes the first
 * free pitch slot, else it is listed in `unplaced`.
 */
export function resolveLayout(
  room: StoredRoom,
  seatRows: readonly StoredSeat[],
  fixtureRows: readonly StoredFixture[],
  specs: ItemSpecLookup = registrySpecs,
): Pick<LayoutResponse, "saved" | "layout" | "unplaced"> {
  const seats = seatRows.slice(0, LAYOUT_LIMITS.seats);
  const fixtures = fixtureRows.slice(0, LAYOUT_LIMITS.fixtures);
  const { gridW: w, gridH: h } = room;
  if (
    w === null ||
    h === null ||
    !checkLayoutRulesSpec({ w, h, floors: [], seats: [], fixtures: [] }, specs).ok
  ) {
    return { saved: false, layout: defaultLayout(seats), unplaced: [] };
  }

  // Cells held by blocking footprints and chair tiles; a non-blocking item conflicts with nothing.
  const occupied = new Set<number>();
  const take = (
    kind: "seat" | "fixture",
    p: StoredPlacement,
    shape: SeatShape = STANDARD_SEAT_SHAPE,
  ): boolean => {
    if (
      typeof p !== "object" ||
      p === null ||
      typeof p.sprite !== "string" ||
      !isInt(p.x) ||
      !isInt(p.y) ||
      !isInt(p.rotation)
    ) {
      return false;
    }
    const one = [{ sprite: p.sprite, x: p.x, y: p.y, rotation: p.rotation }];
    const rules =
      kind === "seat"
        ? { seats: [{ ...one[0], shape }], fixtures: [] }
        : { seats: [], fixtures: one };
    if (!checkLayoutRulesSpec({ w, h, floors: [], ...rules }, specs).ok) return false;
    const rot = p.rotation as Rotation;
    const spec = specs(p.sprite);
    if (spec === null || !spec.rotations.includes(rot)) return false;
    const fp = footprintOfSpec(spec, rot);
    const cells: number[] = [];
    const parts =
      kind === "seat"
        ? seatParts(p as StoredPlacement & { rotation: Rotation }, shape, fp, ROTATION_TO_DIR[rot])
        : null;
    if (spec.blocks && (!parts || parts.desk)) {
      for (let dy = 0; dy < fp[1]; dy++) {
        for (let dx = 0; dx < fp[0]; dx++) cells.push((p.y + dy) * w + p.x + dx);
      }
    }
    if (parts) cells.push(parts.spot.y * w + parts.spot.x);
    if (cells.some((c) => occupied.has(c))) return false;
    for (const c of cells) occupied.add(c);
    return true;
  };

  const placed = new Map<string, Placement & { code: string }>();
  const waiting: StoredSeat[] = [];
  for (const s of seats) {
    // A chair-only seat's sprite is its set's chair, whatever an older save stored (a chair swap).
    const stored =
      s.placement != null && s.shape?.mode === "chair"
        ? { ...s.placement, sprite: s.shape.chairKey }
        : s.placement;
    if (stored != null && take("seat", stored, s.shape)) {
      const { sprite, x, y, rotation } = stored;
      placed.set(s.id, { id: s.id, code: s.code, sprite, x, y, rotation: rotation as Rotation });
    } else {
      waiting.push(s);
    }
  }

  const outFixtures: Placement[] = [];
  for (const f of fixtures) {
    if (take("fixture", f)) {
      outFixtures.push({
        id: f.id,
        sprite: f.sprite,
        x: f.x,
        y: f.y,
        rotation: f.rotation as Rotation,
      });
    }
  }

  // A rug or wall item stored under the large xì dách set is left out, whatever the stored order (GAM-13).
  const shownFixtures = outFixtures.filter((f) => {
    const spec = specs(f.sprite)!;
    if (spec.blocks) return true;
    const [fw, fd] = footprintOfSpec(spec, f.rotation);
    return !coversXidachSet(outFixtures, { x: f.x, y: f.y, w: fw, d: fd });
  });

  // One cursor: a rejected slot stays rejected because `occupied` only grows.
  let sx = 0;
  let sy = 0;
  const unplaced: { id: string; code: string }[] = [];
  for (const s of waiting) {
    let found = false;
    while (!found && sy + 2 <= h) {
      if (sx + 2 > w) {
        sx = 0;
        sy += 2;
        continue;
      }
      const slot = {
        sprite: anchorKey(s.shape ?? STANDARD_SEAT_SHAPE),
        x: sx,
        y: sy,
        rotation: s.shape?.mode === "chair" ? 180 : 0,
      };
      if (take("seat", slot, s.shape)) {
        placed.set(s.id, { id: s.id, code: s.code, ...slot, rotation: slot.rotation as Rotation });
        found = true;
      }
      sx += 3;
    }
    if (!found) unplaced.push({ id: s.id, code: s.code });
  }

  return {
    saved: true,
    layout: {
      w,
      h,
      floors: parseStoredFloors(room.floorZones, w, h, specs),
      seats: seats.flatMap((s) => placed.get(s.id) ?? []),
      fixtures: shownFixtures,
    },
    unplaced,
  };
}
