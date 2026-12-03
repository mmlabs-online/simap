import { anchorKey, type SeatShapeRef } from "@/lib/seat-sets/shape";
import {
  FIXTURE_GROUPS,
  LAYOUT_LIMITS,
  footprintAt,
  registryFootprints,
  type FootprintLookup,
  spriteInfo,
  type LayoutRuleCode,
} from "@/lib/validate/layout";
import { placeFromTray, placeItem, placeSeat } from "./draft";
import { seatSetOf } from "./seat-sets";
import type { Point } from "./tiles";
import type { Draft } from "./types";

/** What a map click places: a fixture sprite, a new seat (of a set; absent = Standard), or one seat from the tray. */
export type Tool =
  | { kind: "fixture"; sprite: string }
  | { kind: "desk"; set?: SeatShapeRef }
  | { kind: "tray"; seatId: string };

export type PlaceResult =
  | { ok: true; draft: Draft; key: string }
  | { ok: false; code: LayoutRuleCode | "fixture_limit" | "seat_limit" };

export function sameTool(a: Tool | null, b: Tool | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === "desk") {
    return b.kind === "desk" && (a.set?.setId ?? null) === (b.set?.setId ?? null);
  }
  if (a.kind === "fixture") return b.kind === "fixture" && a.sprite === b.sprite;
  return b.kind === "tray" && a.seatId === b.seatId;
}

/** Place the tool's item at a tile, rotation 0. A fixture tool never places a seat sprite. */
export function tryPlace(
  draft: Draft,
  tool: Tool,
  x: number,
  y: number,
  lookup: FootprintLookup = registryFootprints,
): PlaceResult {
  if (tool.kind === "tray") {
    const r = placeFromTray(draft, tool.seatId, x, y, 0, lookup);
    return r.ok ? { ok: true, draft: r.draft, key: `s:${tool.seatId}` } : r;
  }
  if (tool.kind === "desk") {
    const seats = draft.items.filter((i) => i.kind === "seat").length + draft.tray.length;
    if (seats >= LAYOUT_LIMITS.seats) return { ok: false, code: "seat_limit" };
    const r = placeSeat(draft, seatSetOf(tool), x, y, 0, lookup);
    return r.ok ? { ok: true, draft: r.draft, key: `n:${draft.nextKey}` } : r;
  }
  if (!FIXTURE_GROUPS.includes(spriteInfo(tool.sprite)?.group ?? "")) {
    return { ok: false, code: "layout_unknown_sprite" };
  }
  if (draft.items.filter((i) => i.kind === "fixture").length >= LAYOUT_LIMITS.fixtures) {
    return { ok: false, code: "fixture_limit" };
  }
  const key = `f:${draft.nextKey}`;
  const r = placeItem(draft, tool.sprite, x, y, 0, lookup);
  return r.ok ? { ok: true, draft: r.draft, key } : r;
}

/** The ghost under the pointer: tile, footprint size and whether the place would succeed. */
export function placementPreview(
  draft: Draft,
  tool: Tool | null,
  tile: Point | null,
  lookup: FootprintLookup = registryFootprints,
): { x: number; y: number; w: number; h: number; ok: boolean } | null {
  if (!tool || !tile) return null;
  const sprite =
    tool.kind === "fixture"
      ? tool.sprite
      : anchorKey(
          seatSetOf(
            tool.kind === "desk" ? tool : (draft.tray.find((t) => t.id === tool.seatId) ?? {}),
          ),
        );
  const [w, h] = footprintAt(sprite, 0, lookup) ?? [1, 1];
  return { x: tile.x, y: tile.y, w, h, ok: tryPlace(draft, tool, tile.x, tile.y, lookup).ok };
}

/** After a place: a fixture or desk tool stays, a tray tool moves to the next tray seat or ends. */
export function nextTool(tool: Tool, draft: Draft): Tool | null {
  if (tool.kind !== "tray") return tool;
  const next = draft.tray[0];
  return next ? { kind: "tray", seatId: next.id } : null;
}

/**
 * Drop a tray tool whose seat is no longer in the tray (after an undo), and, when `visibleSetIds` is given,
 * a seat tool whose set is no longer visible.
 */
export function reconcileTool(
  tool: Tool | null,
  draft: Draft,
  visibleSetIds?: ReadonlySet<string>,
): Tool | null {
  if (tool?.kind === "tray" && !draft.tray.some((t) => t.id === tool.seatId)) return null;
  if (
    tool?.kind === "desk" &&
    tool.set?.setId &&
    visibleSetIds &&
    !visibleSetIds.has(tool.set.setId)
  ) {
    return null;
  }
  return tool;
}

/** A whole number from digits only (spaces around are fine), else null. */
export function parseWhole(s: string): number | null {
  return /^\s*\d+\s*$/.test(s) ? Number(s) : null;
}

export function parseRoomSize(
  w: string,
  h: string,
): { ok: true; w: number; h: number } | { ok: false } {
  const pw = parseWhole(w);
  const ph = parseWhole(h);
  const max = LAYOUT_LIMITS.grid;
  if (pw === null || ph === null || pw < 1 || ph < 1 || pw > max || ph > max) return { ok: false };
  return { ok: true, w: pw, h: ph };
}
