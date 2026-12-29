import { toShapeRef } from "@/lib/layout-editor/seat-sets";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { catalogSpecs, type ItemSpec } from "@/lib/sprites/item-spec";
import { ROTATION_TO_DIR } from "@/lib/sprites/frame-key";
import { ARENA_KEY } from "@/lib/sprites/arena";
import { XIDACH_TABLE_KEYS } from "@/lib/sprites/xidach";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { KIOSK_KEY } from "@/lib/sprites/kiosk";
import { WALL_RING } from "./frame";
import type {
  BriefItem,
  CatalogBrief,
  Facing,
  ItemRole,
  MinimumDesks,
  RoomFrame,
  WallSide,
} from "./types";

const ROLE_ORDER: readonly ItemRole[] = ["door", "window", "floor", "furniture"];
const SIDES: readonly WallSide[] = ["n", "e", "s", "w"];
const AI_EXCLUDED_PREFIXES: readonly string[] = [
  "decor.xmas.",
  "decor.tet.",
  "floor.tet.",
  "scene.",
];

/**
 * What the model may use an item for, or null when it is not offered (seat and chair kinds, the SiLoteri kiosk, the pet arena, the xì dách table, the tug-of-war machine, seasonal decor.xmas.*, decor.tet.* and floor.tet.* items, scene.* items, no kind).
 * This is the first behavioural read of `ItemSpec.group`: it reads the registry group of a library row,
 * never the Admin's `group_name` (the catalog row's group).
 */
export function itemRole(key: string, spec: ItemSpec): ItemRole | null {
  if (spec.libraryKey !== null) {
    if (key === KIOSK_KEY) return null; // LAY-07: the AI generator never places the kiosk
    if (key === ARENA_KEY) return null; // LAY-07: nor the pet arena
    if (XIDACH_TABLE_KEYS.includes(key)) return null; // GAM-13: nor the xì dách table
    if (key === TUG_MACHINE_KEY) return null; // LAY-07: nor the tug-of-war machine
    // LAY-07: the AI generator never places seasonal decor (SIM-250, SIM-255) or a scene item (SIM-297)
    if (AI_EXCLUDED_PREFIXES.some((p) => key.startsWith(p))) return null;
    if (key === "door") return "door"; // the same test as walk-path.ts: only the sprite `door` is a door
    if (spec.group === "window") return "window";
    if (spec.group === "wall") return "wall"; // the compiler owns walls
  }
  if (spec.kind === "floor") return "floor";
  if (spec.kind === "fixture") return "furniture";
  return null;
}

/** Walls whose thickness holds the window's footprint across the wall (n/s walls run along x, e/w along y). */
function fitsWalls(role: ItemRole, spec: ItemSpec): WallSide[] {
  if (role === "door") return [...SIDES];
  if (role !== "window") return [];
  return SIDES.filter(
    (side) => (side === "n" || side === "s" ? spec.h : spec.w) <= WALL_RING[side],
  );
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const named = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/** The vocabulary the model may use: items shown in palette (library and `custom.<n>`) and visible seat sets (OQ-116). */
export function buildBrief(input: {
  items: readonly MapItemDto[];
  seatSets: readonly SeatSetDto[];
}): CatalogBrief {
  const specs = catalogSpecs(input.items);
  const items: BriefItem[] = [];
  for (const row of input.items) {
    if (row.hidden) continue;
    const spec = specs(row.builtinKey);
    const role = spec && itemRole(row.builtinKey, spec);
    if (!spec || !role || role === "wall") continue;
    const facings = spec.directional
      ? [...new Set(spec.rotations.map((r) => ROTATION_TO_DIR[r]))]
      : (["s"] as Facing[]);
    items.push({
      key: row.builtinKey,
      name: row.name,
      group: row.group,
      role,
      w: spec.w,
      h: spec.h,
      layer: spec.layer === "floor" || spec.layer === "wall" ? spec.layer : "furniture",
      blocks: spec.blocks,
      directional: spec.directional,
      facings,
      fitsWalls: fitsWalls(role, spec),
    });
  }
  items.sort(
    (a, b) =>
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      named(a.name, b.name) ||
      cmp(a.key, b.key),
  );
  const seen = new Set<string>();
  const seatSets = input.seatSets
    .filter((s) => {
      if (s.hidden || seen.has(s.id) || toShapeRef(s) === null) return false;
      seen.add(s.id);
      return true;
    })
    .map((s) => ({ name: s.name, mode: s.mode, isDefault: s.isDefault, setId: s.id }))
    .sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) || named(a.name, b.name) || cmp(a.setId, b.setId),
    );
  return { items, seatSets };
}

/** A stable plain-text rendering of the brief (one line per item and set); no instructions, those are SIM-119.4. */
export function briefText(
  brief: CatalogBrief,
  extra?: { frame?: RoomFrame; minimum?: MinimumDesks },
): string {
  const lines: string[] = [];
  const f = extra?.frame;
  if (f) {
    lines.push(
      `Room: ${f.w}x${f.h} tiles total, perimeter ${f.perimeter ? "yes" : "no"}, wall thickness n${WALL_RING.n} e${WALL_RING.e} s${WALL_RING.s} w${WALL_RING.w}`,
      f.interior
        ? `Interior: x${f.interior.x} y${f.interior.y} w${f.interior.w} h${f.interior.h}`
        : "Interior: none",
    );
  }
  const m = extra?.minimum;
  if (m) lines.push(`Minimum desks: desk ${m.desk}, chair ${m.chair}, total ${m.total}`);
  lines.push("Seat sets:");
  for (const s of brief.seatSets) {
    lines.push(`- ${JSON.stringify(s.name)} mode ${s.mode}${s.isDefault ? " default" : ""}`);
  }
  lines.push("Items:");
  for (const i of brief.items) {
    lines.push(
      `- ${i.key} ${JSON.stringify(i.name)} group ${JSON.stringify(i.group)} role ${i.role} size ${i.w}x${i.h} layer ${i.layer} blocks ${i.blocks ? "yes" : "no"} facings ${i.facings.join(",")} walls ${i.fitsWalls.join(",") || "-"}`,
    );
  }
  return lines.join("\n");
}
