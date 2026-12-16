import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetArtDto } from "@/lib/seat-sets/types";
import type { MapItemDto } from "@/lib/map-items/types";
import type { DeviceKind } from "./device-slots";
import type { CharacterLook } from "./character";
import type { PixelLook } from "./pixel-look";

/** Room map zoom: 1.0-4.0 in tenths, always a value from `zoomLevels()` / `roundZoom` (D88); the check-in view may go down to 0.1 (D91). */
export type Zoom = number;

export type Rotation = 0 | 90 | 180 | 270;

export type Placement = { id: string; sprite: string; x: number; y: number; rotation: Rotation };

export type FloorZone = { sprite: string; x: number; y: number; w: number; h: number };

/** A room's tile layout; `w`/`h` are in tiles. Derived seat status lives in `SeatView`, never here. */
export type RoomLayout = {
  w: number;
  h: number;
  floors: FloorZone[];
  seats: (Placement & { code: string })[];
  fixtures: Placement[];
};

/** A seat of a layout save: `seatSetId` is sent only when the seat switches to another set (SIM-112). */
export type SeatPlacement = Placement & { seatSetId?: string };

/** A validated layout save (SIM-015.1 API contract): the seats are exactly the room's, fixtures carry no id. */
export type LayoutSaveValue = {
  baseVersion: number;
  w: number;
  h: number;
  floors: FloorZone[];
  seats: SeatPlacement[];
  fixtures: Omit<Placement, "id">[];
};

export type SeatState = "empty" | "occupied" | "mine" | "pending" | "cannot";

/** `look` is the occupant's chosen pixel character (POR-06), null = derived from `avatarSeed`. */
export type SeatView = {
  state: SeatState;
  avatarSeed: string | null;
  name: string | null;
  look: PixelLook | null;
  /** The occupant's resolved character (VIS-06, set by the server for an occupied seat); older answers lack it. */
  character?: CharacterLook;
  /** Pet frame prefix `pet.<key>`, set by the server for an occupant who wears a drawable pet; a sibling of `character` (VIS-08). */
  pet?: string;
};

/** The catalog type a seat device resolves to (D61): its slot and image version, never the type name. */
export type SeatDeviceType = {
  id: string;
  slot: DeviceKind;
  hasImage: boolean;
  imageVersion: number;
  /** Picked package sprite family (D66), null = the slot's built-in sprite. */
  sprite: string | null;
};

/** A device placed at a seat; only its type is public on the map. `deviceType` is null when the type is not in the org catalog. */
export type SeatDevice = { type: string | null; deviceType?: SeatDeviceType | null };

/** A catalog item the layout uses, hidden ones included; the hidden flag is never sent here (D67 2). */
export type LayoutItem = Omit<MapItemDto, "hidden">;

/** LAY-08 phase 2: metadata of a room's plan image (never the bytes). `version` changes only when the bytes do. */
export type PlanImageMeta = { width: number; height: number; opacity: number; version: number };

/** GET /api/rooms/{id}/layout (SIM-015.1 contract): one room's layout with derived seat status. */
export type LayoutResponse = {
  room: { id: string; code: string; name: string };
  version: number;
  saved: boolean;
  layout: RoomLayout;
  seatViews: Record<string, SeatView>;
  /** Per seat with devices. Array order is draw order (primary first, then created_at, id): do not re-sort. At most LAYOUT_LIMITS.devicesPerSeat. */
  seatDevices: Record<string, SeatDevice[]>;
  unplaced: { id: string; code: string }[];
  truncated: boolean;
  /** Desk and chair of every seat's set (placed and unplaced); Standard when no set applies. */
  seatShapes: Record<string, SeatShapeRef>;
  /** Art of the sets the seats use, by set id (hidden sets included; sets with no art rows are absent). Always sent since SIM-111.3. */
  seatSetArt?: Record<string, SeatSetArtDto>;
  /** Catalog rows of the keys the layout uses (SIM-039.3), sorted by builtinKey. */
  items: LayoutItem[];
  /** Admins only (LAY-08 phase 2): the room's plan image metadata, or null. The key is absent for other tiers. */
  planImage?: PlanImageMeta | null;
};
