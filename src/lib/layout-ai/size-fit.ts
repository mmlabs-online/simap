import { LAYOUT_LIMITS } from "@/lib/validate/layout";

/** The smallest grid with a free interior under `roomFrame(w, h, true)` (pinned by a test). */
export const AI_MIN_GRID = { w: 3, h: 4 } as const;

/** Raises the model's size to the frame minimum and the room's saved-layout minimum; never above the grid limit. */
export function fitSuggestedSize(
  s: { w: number; h: number },
  min: { w: number; h: number },
): { w: number; h: number; adjusted: boolean } {
  const cap = LAYOUT_LIMITS.grid;
  const w = Math.min(cap, Math.max(s.w, AI_MIN_GRID.w, min.w));
  const h = Math.min(cap, Math.max(s.h, AI_MIN_GRID.h, min.h));
  return { w, h, adjusted: w !== s.w || h !== s.h };
}
