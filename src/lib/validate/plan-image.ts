/** LAY-08 phase 2 / D200: a room plan image is a static PNG or JPEG, at most 2 MB and 2,048 px per side. */
export const PLAN_IMAGE_LIMITS = { maxBytes: 2_097_152, maxPx: 2048 } as const;
export const PLAN_IMAGE_TYPES = ["image/png", "image/jpeg"] as const;
export type PlanImageMime = (typeof PLAN_IMAGE_TYPES)[number];

/** Opacity in percent, steps of 10, default 40 (kept in sync with the `room_plan_image` checks). */
export const PLAN_OPACITY = { min: 0, max: 100, step: 10, default: 40 } as const;

/** PATCH body: exactly `{ opacity }`, an integer 0 to 100 that is a multiple of 10. */
export function parsePlanOpacity(body: unknown): { ok: true; opacity: number } | { ok: false } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false };
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "opacity") return { ok: false };
  const v = (body as { opacity: unknown }).opacity;
  if (
    typeof v !== "number" ||
    !Number.isInteger(v) ||
    v < PLAN_OPACITY.min ||
    v > PLAN_OPACITY.max ||
    v % PLAN_OPACITY.step !== 0
  ) {
    return { ok: false };
  }
  return { ok: true, opacity: v };
}
