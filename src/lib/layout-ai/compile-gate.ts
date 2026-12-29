import { anchorKey, type SeatShape, type SeatShapeRef } from "@/lib/seat-sets/shape";
import { footprintOfSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { FloorZone, RoomLayout } from "@/lib/sprites/layout";
import { pathFromDoor, walkGrid } from "@/lib/sprites/walk-path";
import {
  LAYOUT_LIMITS,
  floorCellsWithinCap,
  validateLayoutSaveSpec,
  type LayoutFailure,
  type LayoutRulesInput,
} from "@/lib/validate/layout";
import type { SlotPlacement } from "./desks";
import { mapSeats } from "./seat-map";
import type {
  AiLayoutSeat,
  AiWarning,
  CompileContext,
  CompileErrorCode,
  CompileResult,
  DeskSlot,
  MinimumDesks,
} from "./types";
import type { Fixture, Tile } from "./walls";

/** One accepted plan entry: what it adds to the layout. The compiler keeps these in placement order. */
export type Entry = {
  ref: string;
  floors: FloorZone[];
  fixtures: Fixture[];
  group?: { shape: SeatShapeRef; placements: SlotPlacement[] };
};

/** Layout rules see group seats with the group's shape; the final gate swaps in the reused seats' own sets. */
export function layoutOf(entries: readonly Entry[], w: number, h: number): LayoutRulesInput {
  return {
    w,
    h,
    floors: entries.flatMap((e) => e.floors),
    fixtures: entries.flatMap((e) => e.fixtures),
    seats: entries.flatMap((e) =>
      (e.group?.placements ?? []).map((p) => ({
        sprite: p.sprite,
        x: p.x,
        y: p.y,
        rotation: p.rotation,
        shape: e.group!.shape as SeatShape,
      })),
    ),
  };
}

/** Blocking tiles of a fixture (none for a non-blocking item or an unknown sprite). */
export function blockTiles(f: Fixture, specs: ItemSpecLookup): Tile[] {
  const spec = specs(f.sprite);
  if (!spec || !spec.blocks || !spec.rotations.includes(f.rotation)) return [];
  const [fw, fh] = footprintOfSpec(spec, f.rotation);
  const out: Tile[] = [];
  for (let dy = 0; dy < fh; dy++)
    for (let dx = 0; dx < fw; dx++) out.push({ x: f.x + dx, y: f.y + dy });
  return out;
}

const RULE_CODE: Record<string, CompileErrorCode> = {
  layout_overlap: "overlap",
  layout_fixture_on_desk: "fixture_on_desk",
  layout_out_of_bounds: "outside_room",
  layout_bad_rotation: "bad_facing",
  layout_unknown_sprite: "not_in_palette",
  jukebox_limit: "limit",
  kiosk_limit: "limit",
  arena_limit: "limit",
  xidach_table_limit: "limit",
  tug_machine_limit: "limit",
  scene_limit: "limit",
  invalid_request: "limit",
};
export const ruleCode = (f: LayoutFailure): CompileErrorCode => RULE_CODE[f.code];

/** Limits the save enforces that `checkLayoutRulesSpec` does not (counts, floor cap). */
export function overLimit(l: LayoutRulesInput): boolean {
  return (
    l.fixtures.length > LAYOUT_LIMITS.fixtures ||
    l.seats.length > LAYOUT_LIMITS.seats ||
    l.floors.length > LAYOUT_LIMITS.floors ||
    !floorCellsWithinCap(l.floors, l.w, l.h)
  );
}

const placeholder = (i: number) => `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;

/**
 * D113 seat mapping over the placed groups, then the final gate (the save's `validateLayoutSaveSpec` over a body with
 * placeholder ids, plus "every key is visible") and the soft reachability warnings. `failure` is a compiler bug:
 * the caller drops the last entry and retries.
 */
export function assemble(
  entries: readonly Entry[],
  ctx: CompileContext,
): {
  compiled: Omit<CompileResult, "errors">;
  shortBy: MinimumDesks | null;
  failure: CompileErrorCode | null;
} {
  const { w, h } = ctx.frame;
  const layout = layoutOf(entries, w, h);
  const groups = entries.flatMap((e) => (e.group ? [e.group] : []));
  const slots: DeskSlot[] = groups.flatMap((g) =>
    g.placements.map((p) => ({ slotKey: p.slotKey, seatClass: p.seatClass, set: g.shape })),
  );
  const mapping = mapSeats(slots, ctx.seats);
  const reused = new Map(mapping.assigned.map((a) => [a.slotKey, a.seat]));
  const seats: AiLayoutSeat[] = [];
  const shapes: Record<string, SeatShape> = {};
  const keys: string[] = [];
  for (const g of groups) {
    for (const p of g.placements) {
      const own = reused.get(p.slotKey) ?? null;
      const set = own ? own.set : g.shape;
      shapes[placeholder(seats.length)] = set;
      keys.push(p.slotKey);
      seats.push({
        seatId: own ? own.id : null,
        code: own ? own.code : null,
        setId: set.setId,
        sprite: anchorKey(set),
        x: p.x,
        y: p.y,
        rotation: p.rotation,
      });
    }
  }
  const result = {
    w,
    h,
    floors: layout.floors.map((z) => ({ ...z })),
    fixtures: entries
      .flatMap((e) => e.fixtures)
      .map(({ sprite, x, y, rotation }) => ({ sprite, x, y, rotation })),
    seats,
    removedSeatIds: mapping.removed.map((s) => s.id),
    unplacedSeatIds: mapping.unplaced.map((s) => s.id),
  };
  const body = {
    baseVersion: 0,
    w,
    h,
    floors: result.floors,
    seats: seats.map((s, i) => ({
      id: placeholder(i),
      sprite: s.sprite,
      x: s.x,
      y: s.y,
      rotation: s.rotation,
    })),
    fixtures: result.fixtures,
  };
  const checked = validateLayoutSaveSpec(body, ctx.specs, shapes);
  const visible = new Set([...ctx.brief.items.map((i) => i.key), ...ctx.visibleWalls]);
  const hidden = [...result.floors, ...result.fixtures].some((i) => !visible.has(i.sprite));
  const failure = !checked.ok ? ruleCode(checked) : hidden ? "not_in_palette" : null;
  const base = { compiled: { result, soft: [] as AiWarning[] }, shortBy: mapping.shortBy, failure };
  if (failure || seats.length === 0) return base;

  const room: RoomLayout = {
    w,
    h,
    floors: result.floors,
    seats: seats.map((s, i) => ({
      id: placeholder(i),
      code: s.code ?? "",
      sprite: s.sprite,
      x: s.x,
      y: s.y,
      rotation: s.rotation,
    })),
    fixtures: result.fixtures.map((f, i) => ({ id: `f${i}`, ...f })),
  };
  const grid = walkGrid(room, ctx.specs, shapes);
  const unreachable: AiWarning[] = [];
  let noDoor = false;
  seats.forEach((s, i) => {
    const r = pathFromDoor(grid, placeholder(i));
    if (r.ok) return;
    if (r.reason === "no_door") noDoor = true;
    else
      unreachable.push({
        code: "unreachable_seat",
        ref: keys[i],
        ...(s.code ? { detail: s.code } : {}),
      });
  });
  base.compiled.soft = noDoor ? [{ code: "no_door" }] : unreachable;
  return base;
}
