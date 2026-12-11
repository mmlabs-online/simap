import { isCanonicalUuid } from "@/lib/validate/uuid";

export const AI_PROMPT_MAX = 2000;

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
