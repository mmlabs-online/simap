import { isCanonicalUuid } from "@/lib/validate/uuid";
import type { AiLayoutResult, AiWarning } from "./types";

export const AI_PROMPT_MAX = 2000;

/** Request bodies (SIM-119.6d). `imageVersion` is the room's plan image version; the server loads the image itself. */
export type AiSizeRequest = { prompt: string; imageVersion?: number };
export type AiGenerateRequest = { runId: string; tried?: string[]; imageVersion?: number };

/** POST /api/rooms/[id]/layout/ai/size (SIM-119.4). Reasons are model text: render as plain text. */
export type AiSizeResponse = {
  runId: string;
  /** Total grid including walls, after `fitSuggestedSize`. */
  w: number;
  h: number;
  /** True when the suggestion was raised to a minimum. */
  adjusted: boolean;
  reason: string;
  sizeReason: string;
  room: { w: number; h: number; saved: boolean; minW: number; minH: number; layoutVersion: number };
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, min: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min;

export function readAiSizeResponse(raw: unknown): AiSizeResponse | null {
  if (!isObj(raw) || !isObj(raw.room)) return null;
  const { runId, w, h, adjusted, reason, sizeReason, room: r } = raw;
  if (!isCanonicalUuid(runId) || !int(w, 1) || !int(h, 1) || typeof adjusted !== "boolean") {
    return null;
  }
  if (typeof reason !== "string" || typeof sizeReason !== "string") return null;
  if (!int(r.w, 1) || !int(r.h, 1) || typeof r.saved !== "boolean") return null;
  if (!int(r.minW, 1) || !int(r.minH, 1) || !int(r.layoutVersion, 0)) return null;
  return {
    runId,
    w,
    h,
    adjusted,
    reason,
    sizeReason,
    room: {
      w: r.w,
      h: r.h,
      saved: r.saved,
      minW: r.minW,
      minH: r.minH,
      layoutVersion: r.layoutVersion,
    },
  };
}

/** POST /api/rooms/plan-suggest (SIM-119.7, LAY-08 phase 3): a new room from a floor plan. Nothing is created yet. */
export type AiPlanSuggestRequest = {
  prompt: string;
  image: { type: "image/png" | "image/jpeg"; data: string };
};
export type AiPlanSuggestResponse = {
  runId: string;
  /** Reserved by the server; the room exists only after the Admin confirms (SIM-119.7b). */
  roomId: string;
  /** sha256 of the stripped image, 64 lowercase hex. */
  imageSha256: string;
  /** Cleaned by the ROO-01 validators; "" when the model gave none or an invalid one. Model text: render as plain text. */
  code: string;
  name: string;
  codeTaken: boolean;
  w: number;
  h: number;
  adjusted: boolean;
  reason: string;
  sizeReason: string;
};

export function readAiPlanSuggestResponse(raw: unknown): AiPlanSuggestResponse | null {
  if (!isObj(raw)) return null;
  const { runId, roomId, imageSha256, code, name, codeTaken, w, h, adjusted, reason, sizeReason } =
    raw;
  if (!isCanonicalUuid(runId) || !isCanonicalUuid(roomId)) return null;
  if (typeof imageSha256 !== "string" || !/^[0-9a-f]{64}$/.test(imageSha256)) return null;
  if (typeof code !== "string" || typeof name !== "string") return null;
  if (typeof codeTaken !== "boolean" || typeof adjusted !== "boolean") return null;
  if (!int(w, 1) || !int(h, 1)) return null;
  if (typeof reason !== "string" || typeof sizeReason !== "string") return null;
  return { runId, roomId, imageSha256, code, name, codeTaken, w, h, adjusted, reason, sizeReason };
}

/** PUT /api/rooms/[id]/layout/ai/size (SIM-119.4c): the confirmed size saved to the room (D116). */
export type AiSizeSaveResponse = { w: number; h: number; layoutVersion: number; changed: boolean };

export function readAiSizeSaveResponse(raw: unknown): AiSizeSaveResponse | null {
  if (!isObj(raw)) return null;
  const { w, h, layoutVersion, changed } = raw;
  if (!int(w, 1) || !int(h, 1) || !int(layoutVersion, 0) || typeof changed !== "boolean") {
    return null;
  }
  return { w, h, layoutVersion, changed };
}

/** Why a generated draft is the last compile instead of a fully repaired plan. */
export const AI_DEGRADED = ["deadline", "repair_failed", "lease_lost"] as const;

/** POST /api/rooms/[id]/layout/ai/generate (SIM-119.4b). Text in `layout` comes from the model: render as plain text. */
export type AiGenerateResponse = {
  /** The new layout run. */
  runId: string;
  /** `layout_version` read at the start. */
  baseVersion: number;
  /** The room size the draft is built for. */
  grid: { w: number; h: number };
  /** Repair provider calls made. */
  repairRounds: 0 | 1 | 2;
  degraded: null | (typeof AI_DEGRADED)[number];
  layout: AiLayoutResult;
};

const WARNING_CODES = [
  "dropped_item",
  "too_few_desks",
  "no_door",
  "unreachable_seat",
  "walls_missing",
] as const satisfies readonly AiWarning["code"][];
const WARNING_CODE_SET: readonly string[] = WARNING_CODES;
const ROTATIONS: readonly unknown[] = [0, 90, 180, 270];
const str = (v: unknown): v is string => typeof v === "string";
const list = (v: unknown): v is unknown[] => Array.isArray(v);
const uuids = (v: unknown): v is string[] => list(v) && v.every((x) => isCanonicalUuid(x));

function readLayout(raw: unknown): AiLayoutResult | null {
  if (!isObj(raw)) return null;
  const { w, h, floors, fixtures, seats, removedSeatIds, unplacedSeatIds, warnings, summary } = raw;
  if (!int(w, 1) || !int(h, 1) || !str(summary)) return null;
  if (!list(floors) || !list(fixtures) || !list(seats) || !list(warnings)) return null;
  if (!uuids(removedSeatIds) || !uuids(unplacedSeatIds)) return null;
  const fl = floors.map((f) =>
    isObj(f) && str(f.sprite) && int(f.x, 0) && int(f.y, 0) && int(f.w, 1) && int(f.h, 1)
      ? { sprite: f.sprite, x: f.x, y: f.y, w: f.w, h: f.h }
      : null,
  );
  const fx = fixtures.map((f) =>
    isObj(f) && str(f.sprite) && int(f.x, 0) && int(f.y, 0) && ROTATIONS.includes(f.rotation)
      ? { sprite: f.sprite, x: f.x, y: f.y, rotation: f.rotation as 0 | 90 | 180 | 270 }
      : null,
  );
  const st = seats.map((s) =>
    isObj(s) &&
    (s.seatId === null || isCanonicalUuid(s.seatId)) &&
    (s.code === null || str(s.code)) &&
    (s.setId === null || str(s.setId)) &&
    str(s.sprite) &&
    int(s.x, 0) &&
    int(s.y, 0) &&
    ROTATIONS.includes(s.rotation)
      ? {
          seatId: s.seatId as string | null,
          code: s.code as string | null,
          setId: s.setId as string | null,
          sprite: s.sprite,
          x: s.x,
          y: s.y,
          rotation: s.rotation as 0 | 90 | 180 | 270,
        }
      : null,
  );
  const wn = warnings.map((x) =>
    isObj(x) &&
    str(x.code) &&
    WARNING_CODE_SET.includes(x.code) &&
    (x.ref === undefined || str(x.ref)) &&
    (x.detail === undefined || str(x.detail))
      ? {
          code: x.code as AiLayoutResult["warnings"][number]["code"],
          ...(x.ref === undefined ? {} : { ref: x.ref }),
          ...(x.detail === undefined ? {} : { detail: x.detail }),
        }
      : null,
  );
  if ([fl, fx, st, wn].some((a) => a.includes(null))) return null;
  return {
    w,
    h,
    floors: fl as AiLayoutResult["floors"],
    fixtures: fx as AiLayoutResult["fixtures"],
    seats: st as AiLayoutResult["seats"],
    removedSeatIds,
    unplacedSeatIds,
    warnings: wn as AiLayoutResult["warnings"],
    summary,
  };
}

export function readAiGenerateResponse(raw: unknown): AiGenerateResponse | null {
  if (!isObj(raw) || !isObj(raw.grid)) return null;
  const { runId, baseVersion, grid, repairRounds, degraded } = raw;
  if (!isCanonicalUuid(runId) || !int(baseVersion, 0)) return null;
  if (!int(grid.w, 1) || !int(grid.h, 1)) return null;
  if (repairRounds !== 0 && repairRounds !== 1 && repairRounds !== 2) return null;
  if (degraded !== null && !(AI_DEGRADED as readonly unknown[]).includes(degraded)) return null;
  const layout = readLayout(raw.layout);
  if (!layout) return null;
  return {
    runId,
    baseVersion,
    grid: { w: grid.w, h: grid.h },
    repairRounds,
    degraded: degraded as AiGenerateResponse["degraded"],
    layout,
  };
}
