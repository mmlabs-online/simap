import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetDto, SeatSetMode } from "@/lib/seat-sets/types";
import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { FloorZone, Placement, Rotation } from "@/lib/sprites/layout";

/** Slice A of the AI layout generator (SIM-119.3, LAY-08): the plan the model returns and the data around it. */
export type WallSide = "n" | "e" | "s" | "w";
/** For desks: the way the PEOPLE face. */
export type Facing = "n" | "e" | "s" | "w";

/** `offset`: tiles from the wall's start (n/s: from x=0 west; e/w: from y=0 north) to the opening's first tile. */
export type PlanOpening = { id: string; wall: WallSide; offset: number; item: string };
export type PlanFloorZone = {
  id: string;
  item: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
/** x,y = top-left of the group box; aisle >= 1. */
export type PlanDeskGroup = {
  id: string;
  seatSet: string;
  x: number;
  y: number;
  rows: number;
  cols: number;
  facing: Facing;
  aisle: number;
};
/** `facing` is ignored (rotation 0) for non-directional items. */
export type PlanItem = { id: string; item: string; x: number; y: number; facing: Facing };

export type LayoutPlanV1 = {
  /** At most 200 chars after cleaning. */
  summary: string;
  /** v1: perimeter ring only. */
  walls: { perimeter: boolean };
  doors: PlanOpening[];
  windows: PlanOpening[];
  floorZones: PlanFloorZone[];
  deskGroups: PlanDeskGroup[];
  furniture: PlanItem[];
  decor: PlanItem[];
};

export type SizeSuggestion =
  | { valid: true; reason: string; w: number; h: number; sizeReason: string }
  | { valid: false; reason: string };

export type PlanIssueCode =
  | "bad_field"
  | "duplicate_id"
  | "too_many"
  | "not_in_palette"
  | "wrong_kind"
  | "unknown_seat_set"
  | "outside_room"
  | "outside_wall"
  | "no_perimeter"
  | "bad_facing"
  | "floor_cap"
  | "room_too_small";
/** `ref` is the entry id, else `<array>[<index>]`; `hint` is English, at most 80 chars. */
export type PlanIssue = { ref: string; code: PlanIssueCode; hint: string };

export type ItemRole = "door" | "window" | "wall" | "floor" | "furniture";

export type BriefItem = {
  key: string;
  /** Catalog name and group as the Admin set them. */
  name: string;
  group: string;
  role: Exclude<ItemRole, "wall">;
  /** Catalog size at rotation 0. */
  w: number;
  h: number;
  layer: "floor" | "wall" | "furniture";
  blocks: boolean;
  directional: boolean;
  /** From the spec's rotations; `["s"]` when not directional. */
  facings: Facing[];
  /** Windows: walls whose thickness fits the footprint; all four for doors; empty otherwise. */
  fitsWalls: WallSide[];
};
export type BriefSeatSet = { name: string; mode: SeatSetMode; isDefault: boolean; setId: string };
export type CatalogBrief = { items: BriefItem[]; seatSets: BriefSeatSet[] };

export type Box = { x: number; y: number; w: number; h: number };
/** `interior` is null when there is no free interior. */
export type RoomFrame = { w: number; h: number; perimeter: boolean; interior: Box | null };

/** The route supplies these, org-scoped (R6). */
export type ExistingSeat = {
  id: string;
  code: string;
  seq: number;
  set: SeatShapeRef;
  hasDevice: boolean;
  hasPendingRequest: boolean;
};
/** desk = desk_chair or desk mode (2x1 desk plus spot); chair = chair only (1x1). */
export type SeatClass = "desk" | "chair";
/** `slotKey` = `${groupId}:${index}`, in group then grid order. */
export type DeskSlot = { slotKey: string; seatClass: SeatClass; set: SeatShapeRef };
export type MinimumDesks = { desk: number; chair: number; total: number };
export type SeatRefOut = { id: string; code: string; set: SeatShapeRef };
export type SeatMapping = {
  /** One per slot, in slot order; null = a new seat of the slot's set. */
  assigned: { slotKey: string; seat: SeatRefOut | null }[];
  /** Unprotected surplus (deleted by the normal save). */
  removed: SeatRefOut[];
  /** Protected seats without a slot (too few slots). */
  unplaced: SeatRefOut[];
  /** Extra slots per class still needed; null = enough. */
  shortBy: MinimumDesks | null;
};

/** Slice B (SIM-119.3b): the compiler's shared types. `compile.ts` re-exports them. */
export type CompileErrorCode =
  | PlanIssueCode
  | "overlap"
  | "fixture_on_desk"
  | "blocks_aisle"
  | "blocks_door"
  | "opening_too_deep"
  | "limit"
  | "too_few_desks";
/** An item the compiler left out, or a plan entry the validator dropped; `hint` is English, at most 80 chars. */
export type ModelError = { ref: string; code: CompileErrorCode; hint: string };
export type AiWarning = {
  code: "dropped_item" | "too_few_desks" | "no_door" | "unreachable_seat" | "walls_missing";
  ref?: string;
  detail?: string;
};

export type CompileContext = {
  frame: RoomFrame;
  brief: CatalogBrief;
  /** `catalogSpecs` of every row, hidden ones included, no registry fallback (like the save). */
  specs: ItemSpecLookup;
  /** All sets; new desks come only from the visible ones. */
  seatSets: readonly SeatSetDto[];
  seats: readonly ExistingSeat[];
  /** Wall keys of visible catalog rows: the brief leaves wall keys out. */
  visibleWalls: ReadonlySet<string>;
};

/** Reused seat: id, code and set of the existing seat. New seat: `seatId` and `code` null, `setId` of the group's set. */
export type AiLayoutSeat = {
  seatId: string | null;
  code: string | null;
  setId: string | null;
  sprite: string;
  x: number;
  y: number;
  rotation: Rotation;
};
/** A JSON-safe wire shape; the editor builds its draft from it (SIM-119.5). */
export type AiLayoutResult = {
  w: number;
  h: number;
  floors: FloorZone[];
  /** Replaces every existing fixture (D113). */
  fixtures: Omit<Placement, "id">[];
  seats: AiLayoutSeat[];
  /** Unprotected surplus seats. */
  removedSeatIds: string[];
  /** Protected seats left for the editor's tray. */
  unplacedSeatIds: string[];
  warnings: AiWarning[];
  summary: string;
};
export type CompileResult = {
  result: Omit<AiLayoutResult, "summary" | "warnings">;
  errors: ModelError[];
  soft: AiWarning[];
};
