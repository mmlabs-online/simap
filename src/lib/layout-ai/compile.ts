import { toShapeRef } from "@/lib/layout-editor/seat-sets";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { catalogSpecs } from "@/lib/sprites/item-spec";
import { checkLayoutRulesSpec } from "@/lib/validate/layout";
import { buildBrief } from "./brief";
import { assemble, blockTiles, layoutOf, overLimit, ruleCode, type Entry } from "./compile-gate";
import { ROTATION_OF, expandDeskGroup } from "./desks";
import type {
  AiWarning,
  Box,
  CompileContext,
  CompileErrorCode,
  CompileResult,
  ExistingSeat,
  LayoutPlanV1,
  ModelError,
  PlanItem,
  RoomFrame,
} from "./types";
import { placeOpening, visibleWallKeys, wallRing, type Fixture, type Tile } from "./walls";

export type {
  AiLayoutResult,
  AiLayoutSeat,
  AiWarning,
  CompileContext,
  CompileErrorCode,
  CompileResult,
  ModelError,
} from "./types";

/** One builder, so callers cannot drift from the save path: `specs` has every row (hidden included), no fallback. */
export function buildCompileContext(input: {
  frame: RoomFrame;
  items: readonly MapItemDto[];
  seatSets: readonly SeatSetDto[];
  seats: readonly ExistingSeat[];
}): CompileContext {
  return {
    frame: input.frame,
    brief: buildBrief({ items: input.items, seatSets: input.seatSets }),
    specs: catalogSpecs(input.items),
    seatSets: input.seatSets,
    seats: input.seats,
    visibleWalls: visibleWallKeys(input.items),
  };
}

const HINTS: Partial<Record<CompileErrorCode, string>> = {
  overlap: "overlaps another item",
  fixture_on_desk: "items may not stand on a desk",
  outside_room: "must lie inside the room interior",
  bad_facing: "facing is not allowed for this item",
  not_in_palette: "item is not usable here",
  limit: "too many items for one room",
  blocks_aisle: "blocks a desk aisle",
  blocks_door: "blocks the door entry",
  opening_too_deep: "opening is deeper than the wall",
  unknown_seat_set: "seatSet is not a shown seat set",
  no_perimeter: "the room has no perimeter wall",
};

/** Exported for `repair.ts`, which reads the counts back from the hint. */
export const tooFewHint = (desk: number, chair: number) =>
  `desk:${desk} chair:${chair} more needed for seats with devices or requests`;

const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** The visible set by name (exact, then normalized; "" = the default set), as `parsePlan` matches it. */
function resolveSeatSet(ctx: CompileContext, name: string): SeatShapeRef | null {
  const sets = ctx.brief.seatSets;
  const hit =
    name === ""
      ? sets.find((s) => s.isDefault)
      : (sets.find((s) => s.name === name) ?? sets.find((s) => norm(s.name) === norm(name)));
  const dto = hit && ctx.seatSets.find((s) => s.id === hit.setId);
  return dto ? toShapeRef(dto) : null;
}

const inBox = (b: Box, c: Box) =>
  c.x >= b.x && c.y >= b.y && c.x + c.w <= b.x + b.w && c.y + c.h <= b.y + b.h;

/**
 * LAY-08 step 2, a pure compiler: walls, doors, windows, floor zones, desk groups, furniture, decor, in that order.
 * Each entry is added to the accumulated layout and checked by `checkLayoutRulesSpec`, so a failure belongs to that
 * entry; a failing entry is left out and reported. The frame (not `plan.walls.perimeter`) decides whether the room
 * has a ring.
 */
export function compilePlan(plan: LayoutPlanV1, ctx: CompileContext): CompileResult {
  const { frame, specs } = ctx;
  const entries: Entry[] = [];
  const errors: ModelError[] = [];
  const soft: AiWarning[] = [];
  const owner = new Map<number, string>(); // tile -> ref of the placed blocking tile or seat spot
  const reserved = new Map<number, { code: "blocks_door" | "blocks_aisle"; ref: string }>();
  const cell = (t: Tile) => t.y * frame.w + t.x;
  const fail = (ref: string, code: CompileErrorCode, hint = HINTS[code] ?? code) =>
    errors.push({ ref, code, hint: hint.slice(0, 80) });

  /** Adds the entry when it passes; `occupied` = its blocking tiles and seat spots. */
  const tryPlace = (entry: Entry, occupied: Tile[], at: "start" | "end" = "end"): boolean => {
    for (const t of occupied) {
      const r = reserved.get(cell(t));
      if (r) {
        fail(
          entry.ref,
          r.code,
          r.code === "blocks_door" ? undefined : `blocks the aisle of ${r.ref}`,
        );
        return false;
      }
    }
    const next = at === "start" ? [entry, ...entries] : [...entries, entry];
    const layout = layoutOf(next, frame.w, frame.h);
    const rules = checkLayoutRulesSpec(layout, specs);
    if (!rules.ok || overLimit(layout)) {
      const code = rules.ok ? "limit" : ruleCode(rules);
      const earlier = occupied.map((t) => owner.get(cell(t))).find((r) => r !== undefined);
      fail(entry.ref, code, code === "overlap" && earlier ? `overlaps ${earlier}` : undefined);
      return false;
    }
    entries.splice(at === "start" ? 0 : entries.length, 0, entry);
    for (const t of occupied) if (!owner.has(cell(t))) owner.set(cell(t), entry.ref);
    return true;
  };
  const placeFixture = (ref: string, fixture: Fixture) =>
    tryPlace({ ref, floors: [], fixtures: [fixture] }, blockTiles(fixture, specs));

  // 1. Openings first (they replace the wall tiles they cover), then the ring as one batch at the front.
  const ring = wallRing(frame, specs, ctx.visibleWalls);
  const covered = new Set<number>();
  const openings = [
    ...plan.doors.map((op) => ({ op, role: "door" as const })),
    ...plan.windows.map((op) => ({ op, role: "window" as const })),
  ];
  for (const { op, role } of openings) {
    if (!frame.perimeter) {
      fail(op.id, "no_perimeter");
      continue;
    }
    const fit = placeOpening(op, role, frame, specs);
    if (!fit.ok) {
      fail(op.id, fit.code);
      continue;
    }
    if (!placeFixture(op.id, fit.fixture)) continue;
    for (const t of fit.tiles) covered.add(cell(t));
    for (const t of fit.reserved) reserved.set(cell(t), { code: "blocks_door", ref: op.id });
  }
  const wallTiles = ring.tiles.filter((t) => !covered.has(cell(t)));
  if (wallTiles.length > 0) {
    tryPlace(
      { ref: "wall", floors: [], fixtures: wallTiles },
      wallTiles.flatMap((f) => blockTiles(f, specs)),
      "start",
    );
  }
  if (frame.perimeter && frame.interior && ring.missing.length > 0) {
    soft.push({ code: "walls_missing", detail: ring.missing.join(",") });
  }

  // 3. Floor zones.
  for (const z of plan.floorZones) {
    tryPlace(
      { ref: z.id, floors: [{ sprite: z.item, x: z.x, y: z.y, w: z.w, h: z.h }], fixtures: [] },
      [],
    );
  }

  // 4. Desk groups: atomic, the whole group is one entry.
  for (const g of plan.deskGroups) {
    const shape = resolveSeatSet(ctx, g.seatSet);
    if (!shape) {
      fail(g.id, "unknown_seat_set");
      continue;
    }
    const ex = expandDeskGroup(g, shape, specs);
    if (!ex.ok) {
      fail(g.id, ex.code);
      continue;
    }
    if (!frame.interior || !inBox(frame.interior, ex.box)) {
      fail(g.id, "outside_room");
      continue;
    }
    const crossed = ex.aisle.map((t) => owner.get(cell(t))).find((r) => r !== undefined);
    if (crossed) {
      fail(g.id, "blocks_aisle", `its aisle crosses ${crossed}`);
      continue;
    }
    const occupied = ex.placements.flatMap((p) => [...(p.blocks ? p.desk : []), p.spot]);
    const entry = {
      ref: g.id,
      floors: [],
      fixtures: [],
      group: { shape, placements: ex.placements },
    };
    if (!tryPlace(entry, occupied)) continue;
    for (const t of ex.aisle) reserved.set(cell(t), { code: "blocks_aisle", ref: g.id });
  }

  // 5-6. Furniture, then decor.
  const place = (p: PlanItem) => {
    const spec = specs(p.item);
    placeFixture(p.id, {
      sprite: p.item,
      x: p.x,
      y: p.y,
      rotation: spec?.directional ? ROTATION_OF[p.facing] : 0,
    });
  };
  plan.furniture.forEach(place);
  plan.decor.forEach(place);

  // Final gate: a failure here is a compiler bug; drop the last entry and try again.
  for (;;) {
    const out = assemble(entries, ctx);
    if (out.failure && entries.length > 0) {
      fail(entries.pop()!.ref, out.failure);
      continue;
    }
    if (out.shortBy) {
      fail("deskGroups", "too_few_desks", tooFewHint(out.shortBy.desk, out.shortBy.chair));
    }
    return { result: out.compiled.result, errors, soft: [...soft, ...out.compiled.soft] };
  }
}
