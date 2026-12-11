import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetMode } from "@/lib/seat-sets/types";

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
