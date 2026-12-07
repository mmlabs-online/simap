import { catalogFootprints } from "@/lib/map-items/footprints";
import type { SeatShape } from "@/lib/seat-sets/shape";
import type { RoomLayout } from "@/lib/sprites/layout";
import {
  parseStoredFloors,
  resolveLayout,
  type StoredFixture,
  type StoredRoom,
  type StoredSeat,
} from "@/lib/sprites/resolve-layout";
import { walkGrid } from "@/lib/sprites/walk-path";
import {
  checkLayoutBasics,
  checkLayoutRules,
  registryFootprints,
  validateLayoutSave,
  type LayoutRulesInput,
} from "@/lib/validate/layout";

/**
 * Adapters between the golden test and the layout API. This is the only golden file that changes
 * when the API changes (SIM-140.1); the test and its snapshot stay as they were.
 */
export type Rows = readonly { builtinKey: string; w: number; h: number }[];

/** `registry`: registry sizes; `read`: catalog rows, registry fallback (the layout read); `saveMode`: catalog rows only. */
export type Mode = "registry" | { read: Rows } | { saveMode: Rows };

const lookupOf = (mode: Mode) =>
  mode === "registry"
    ? registryFootprints
    : "read" in mode
      ? catalogFootprints(mode.read, registryFootprints)
      : catalogFootprints(mode.saveMode);

export const rules = (layout: LayoutRulesInput, mode: Mode) =>
  checkLayoutRules(layout, lookupOf(mode));

export const basics = (layout: LayoutRulesInput) => checkLayoutBasics(layout);

export const save = (body: unknown, mode: Mode, shapes: Readonly<Record<string, SeatShape>> = {}) =>
  validateLayoutSave(body, lookupOf(mode), shapes);

export const resolve = (
  room: StoredRoom,
  seats: readonly StoredSeat[],
  fixtures: readonly StoredFixture[],
  mode: Mode,
) => resolveLayout(room, seats, fixtures, lookupOf(mode));

export const walk = (
  layout: RoomLayout,
  mode: Mode,
  shapes: Readonly<Record<string, SeatShape>> = {},
) => walkGrid(layout, lookupOf(mode), shapes);

export const floors = (raw: unknown, w: number, h: number) => parseStoredFloors(raw, w, h);
