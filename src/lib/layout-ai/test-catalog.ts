import type { MapItemDto, MapItemKind } from "@/lib/map-items/types";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { CustomSpecInput } from "@/lib/sprites/item-spec";
import { buildCompileContext } from "./compile";
import { roomFrame } from "./frame";
import type { CompileContext, ExistingSeat, LayoutPlanV1, PlanDeskGroup } from "./types";

/** Shared fixture for the layout-ai tests (test only): a small org catalog, its seat sets and seats. */
const none = { sprite: null, hasImage: false, imageVersion: 0 };
const art = { n: none, e: none, s: none, w: none };

export function row(
  builtinKey: string,
  name: string,
  group: string,
  w: number,
  h: number,
  over: Partial<MapItemDto> = {},
): MapItemDto {
  const directional = over.directional ?? false;
  return {
    builtinKey,
    name,
    group,
    w,
    h,
    hidden: false,
    kind: "fixture" as MapItemKind,
    directional,
    fixedSize: false,
    art,
    ...over,
  };
}

const custom = (kind: CustomSpecInput["kind"], blocks: boolean, directional: boolean) => ({
  custom: { kind, blocks, directional },
  directional,
});

export const CATALOG: MapItemDto[] = [
  row("desk.single", "Desk", "desk", 2, 1, { kind: "seat", directional: true, fixedSize: true }),
  row("chair.office", "Chair", "chair", 1, 1, {
    kind: "chair",
    directional: true,
    fixedSize: true,
  }),
  row("door", "Door", "door", 1, 2, { directional: true }),
  row("window.single", "Window", "window", 1, 1),
  row("window.double", "Wide window", "window", 2, 1),
  row("wall.base", "Wall", "wall", 1, 1),
  row("floor.wood", "Wood floor", "floor", 1, 1, { kind: "floor", fixedSize: true }),
  row("floor.carpet", "Carpet", "floor", 1, 1, { kind: "floor", fixedSize: true }),
  row("floor.sand", "Sand", "floor", 1, 1, { kind: "floor", fixedSize: true, hidden: true }),
  row("plant.cactus", "Cây xương rồng", "plant", 1, 1),
  row("table.coffee", "Coffee table", "table", 2, 1),
  row("sofa", "Sofa", "sofa", 2, 1, { hidden: true }),
  row("bin.trash", "Bin", "bin", 1, 1, { directional: true }),
  row("picture.wall", "Picture", "picture", 1, 1, { directional: true }),
  row("custom.1", "Standing desk", "Work", 2, 1, custom("furniture", true, true)),
  row("custom.2", "Neon floor", "Floors", 1, 1, {
    kind: "floor",
    ...custom("floor", false, false),
  }),
  row("custom.3", "Banner", "Walls", 1, 1, custom("wall", false, false)),
];

const set = (
  id: string,
  name: string,
  mode: SeatSetDto["mode"],
  over: Partial<SeatSetDto> = {},
): SeatSetDto => ({
  id,
  name,
  mode,
  deskKey: mode === "chair" ? null : "desk.single",
  chairKey: mode === "desk" ? null : "chair.office",
  hidden: false,
  isDefault: false,
  ...over,
});

export const SEAT_SETS: SeatSetDto[] = [
  set("set-hidden", "Retired", "desk_chair", { hidden: true }),
  set("set-chair", "Stools", "chair"),
  set("set-desk", "Bench", "desk"),
  set("set-std", "Standard", "desk_chair", { isDefault: true }),
];

const SHAPES: Record<"desk_chair" | "desk" | "chair", SeatShapeRef> = {
  desk_chair: {
    mode: "desk_chair",
    deskKey: "desk.single",
    chairKey: "chair.office",
    setId: "set-std",
  },
  desk: { mode: "desk", deskKey: "desk.single", chairKey: null, setId: "set-desk" },
  chair: { mode: "chair", deskKey: null, chairKey: "chair.office", setId: "set-chair" },
};

export function seat(
  n: number,
  over: Partial<ExistingSeat> & { mode?: keyof typeof SHAPES } = {},
): ExistingSeat {
  const { mode = "desk_chair", ...rest } = over;
  return {
    id: `seat-${n}`,
    code: `A-${String(n).padStart(2, "0")}`,
    seq: n,
    set: SHAPES[mode],
    hasDevice: false,
    hasPendingRequest: false,
    ...rest,
  };
}

/** Slice B: the wall keys the compiler draws, plus a non-blocking rug; kept out of `CATALOG` so the brief tests stay as they are. */
export const WALL_ROWS: MapItemDto[] = [
  "wall.top",
  "wall.face",
  "wall.front",
  "wall.side.e",
  "wall.side.w",
  "wall.corner.nw",
  "wall.corner.ne",
  "wall.corner.nw.face",
  "wall.corner.ne.face",
  "wall.corner.sw",
  "wall.corner.se",
].map((k) => row(k, k, "wall", 1, 1));
export const COMPILE_CATALOG: MapItemDto[] = [
  ...CATALOG,
  ...WALL_ROWS,
  row("rug", "Rug", "rug", 2, 1),
];

/** A compile context over `COMPILE_CATALOG` (or `items`) for a `w` x `h` room. */
export function testCtx(
  w: number,
  h: number,
  over: {
    perimeter?: boolean;
    items?: MapItemDto[];
    seats?: ExistingSeat[];
    seatSets?: SeatSetDto[];
  } = {},
): CompileContext {
  return buildCompileContext({
    frame: roomFrame(w, h, over.perimeter ?? true),
    items: over.items ?? COMPILE_CATALOG,
    seatSets: over.seatSets ?? SEAT_SETS,
    seats: over.seats ?? [],
  });
}

export function testPlan(over: Partial<LayoutPlanV1> = {}): LayoutPlanV1 {
  return {
    summary: "test",
    walls: { perimeter: true },
    doors: [],
    windows: [],
    floorZones: [],
    deskGroups: [],
    furniture: [],
    decor: [],
    ...over,
  };
}

export const group = (id: string, over: Partial<PlanDeskGroup> = {}): PlanDeskGroup => ({
  id,
  seatSet: "",
  x: 2,
  y: 3,
  rows: 1,
  cols: 2,
  facing: "n",
  aisle: 1,
  ...over,
});
