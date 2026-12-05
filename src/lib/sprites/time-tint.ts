/** Time-of-day light tint (VIS-05). Pure: a fixed UTC+7 clock (D35), no browser zone, no `Date` local getters. */

export const UTC7_OFFSET_MS = 7 * 3_600_000;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type TintBand = "morning" | "day" | "evening" | "night";

/** Band start hours in UTC+7, ascending. Night wraps over midnight (20:00-04:59). */
const STARTS: readonly { hour: number; band: TintBand }[] = [
  { hour: 5, band: "morning" },
  { hour: 9, band: "day" },
  { hour: 17, band: "evening" },
  { hour: 20, band: "night" },
];

/** Colours from the style guide palette (section 3); every alpha stays <= 0.20 so text and overlays keep contrast. */
export const TINTS: Readonly<Record<TintBand, { color: string; alpha: number }>> = {
  morning: { color: "#f2c14e", alpha: 0.1 },
  day: { color: "#fff6dc", alpha: 0.04 },
  evening: { color: "#e86a5a", alpha: 0.14 },
  night: { color: "#202a3a", alpha: 0.2 },
};

/** Milliseconds since midnight in UTC+7 (0 <= x < 24 h). */
function msOfDay(epochMs: number): number {
  const m = (epochMs + UTC7_OFFSET_MS) % DAY_MS;
  return m < 0 ? m + DAY_MS : m;
}

export function tintBandAt(epochMs: number): TintBand {
  const hour = Math.floor(msOfDay(epochMs) / HOUR_MS);
  let band: TintBand = "night";
  for (const s of STARTS) if (hour >= s.hour) band = s.band;
  return band;
}

/** Milliseconds until the next band starts: > 0 and <= 24 h. At a boundary, the full span of the band that just began. */
export function msToNextBand(epochMs: number): number {
  const now = msOfDay(epochMs);
  for (const s of STARTS) {
    const at = s.hour * HOUR_MS;
    if (at > now) return at - now;
  }
  return STARTS[0]!.hour * HOUR_MS + DAY_MS - now;
}

/** CSS `rgba(...)` for the band. */
export function tintStyle(band: TintBand): string {
  const { color, alpha } = TINTS[band];
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
