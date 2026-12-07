import { catalogFootprints } from "@/lib/map-items/footprints";
import type { LayoutSaveValue } from "@/lib/sprites/layout";
import type { MapView } from "@/lib/sprites/map-view";
import { registryFootprints } from "@/lib/validate/layout";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import {
  moveItems,
  resizeRoom,
  rotateItems,
  setFloor,
  switchSeatSet,
  withoutDeskFixtures,
} from "./draft";
import { dragPreview, marqueeKeys, type Gesture } from "./pointer-gesture";
import { placementPreview, tryPlace, type Tool } from "./place-tool";
import { draftWarnings } from "./reachability";
import { runSave, type SaveApi } from "./save-run";
import { footprintBox, footprintCells, itemAt, itemsInRect, type Point } from "./tiles";
import type { Draft, EditorItem } from "./types";

/**
 * Adapter between the golden test and the editor API. This is the only golden file that changes when the API
 * changes (SIM-140.2); the test and its snapshot stay as they were.
 */
export type Rows = readonly { builtinKey: string; w: number; h: number }[];

/** `registry`: the registry's sizes; `catalog`: catalog rows over the registry (the editor's lookup). */
export type Mode = "registry" | { catalog: Rows };

const lookupOf = (mode: Mode) =>
  mode === "registry" ? registryFootprints : catalogFootprints(mode.catalog, registryFootprints);

const API: SaveApi = {
  remove: async () => ({ ok: true, value: null }),
  add: async () => ({ ok: false, code: "internal" }),
  saveLayout: async () => ({ ok: true, value: {} as MapView }),
};

export function editor(mode: Mode) {
  const lk = lookupOf(mode);
  return {
    tryPlace: (d: Draft, tool: Tool, x: number, y: number) => tryPlace(d, tool, x, y, lk),
    placementPreview: (d: Draft, tool: Tool | null, tile: Point | null) =>
      placementPreview(d, tool, tile, lk),
    rotateItems: (d: Draft, keys: readonly string[]) => rotateItems(d, keys, lk),
    footprintBox: (i: EditorItem) => footprintBox(i, lk),
    footprintCells: (i: EditorItem) => footprintCells(i, lk),
    itemAt: (d: Draft, x: number, y: number) => itemAt(d, x, y, lk),
    itemsInRect: (d: Draft, a: Point, b: Point) => itemsInRect(d, a, b, lk),
    setFloor: (d: Draft, sprite: string) => setFloor(d, sprite, lk),
    resizeRoom: (d: Draft, w: number, h: number) => resizeRoom(d, w, h, lk),
    moveItems: (d: Draft, keys: readonly string[], dx: number, dy: number) =>
      moveItems(d, keys, dx, dy, lk),
    dragPreview: (d: Draft, g: Gesture) => dragPreview(d, g, lk),
    marqueeKeys: (d: Draft, g: Gesture) => marqueeKeys(d, g, lk),
    withoutDeskFixtures: (d: Draft) => withoutDeskFixtures(d, lk),
    draftWarnings: (d: Draft) => draftWarnings(d, lk),
    switchSeatSet: (d: Draft, key: string, set: SeatShapeRef) => switchSeatSet(d, key, set, lk),
    /** The pre-save check of `runSave` (a fake API that accepts the PUT): "saved" or the failure code. */
    save: async (d: Draft): Promise<string> => {
      const calls: LayoutSaveValue[] = [];
      const api: SaveApi = {
        ...API,
        saveLayout: async (_room, body) => {
          calls.push(body);
          return { ok: true, value: {} as MapView };
        },
      };
      const out = await runSave(
        { draft: d, baseline: d, baseVersion: 1, roomId: "room", footprints: lk },
        api,
      );
      return out.status === "saved" ? `saved(${calls.length})` : out.code;
    },
  };
}
