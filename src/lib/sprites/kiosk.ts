import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, screenRect } from "./zoom";

/** The library key of the SiLoteri kiosk (LAY-07, GAM-04, OQ-270: at most one per org). */
export const KIOSK_KEY = "kiosk.lottery";

/** True when the layout places the SiLoteri kiosk: the check-in page reads the lottery state only then (SIM-219). */
export const kioskPlaced = (fixtures: readonly { sprite: string }[]): boolean =>
  fixtures.some((f) => f.sprite === KIOSK_KEY);

type PxRect = { x: number; y: number; w: number; h: number };

/** The kiosk art is 64 x 48: 16 px of headroom above the 2 x 1 footprint (D214, style guide §8). Art-relative rects below. */
export const KIOSK_HEADROOM = 16;
/** The painted head of the kiosk: the code-drawn LED and lamps live inside it (SIM-220, GAM-04). */
export const KIOSK_FACE: PxRect = { x: 0, y: 0, w: 64, h: 36 };
/** The LED window in the art (a flat `#262b33`); code paints the two text lines over it. */
export const KIOSK_LED: PxRect = { x: 4, y: 3, w: 56, h: 26 };
/** The three lamp housings in the art (`#4a515d`) on the strip below the LED; code paints the lit state over them. */
export const KIOSK_LAMPS: readonly PxRect[] = [
  { x: 12, y: 32, w: 4, h: 2 },
  { x: 30, y: 32, w: 4, h: 2 },
  { x: 48, y: 32, w: 4, h: 2 },
];
/** The rolling-digit board above the kiosk art (art px), centred on the art. */
export const KIOSK_BOARD = { w: 36, h: 20, gap: 2 } as const;
/** Pixel scale of the two LED lines and of the rolling digits (3 x 5 glyphs). */
export const LED_SCALE = 2;
export const BOARD_SCALE = 3;

/** Colours of the code-drawn LED and lamps: style guide §3 palette. */
export const LED_COLOURS = {
  background: "#262b33",
  text: "#f2c14e",
  lampOn: ["#e86a5a", "#f2c14e"],
  lampOff: "#4a515d",
} as const;

/**
 * The screen box of the Buy button: centred above the kiosk art top (footprint top minus the headroom), `gap` px
 * clear of it, lifted by `lift` px, and kept inside the canvas (GAM-04 *Buy button*). The arena button uses it too,
 * with its own `headroom` (GAM-09).
 */
export function kioskBuyAnchor(
  kiosk: Rect,
  bounds: { x: number; y: number; w: number; h: number },
  zoom: Zoom,
  o: { width: number; height: number; gap: number; lift: number; headroom?: number },
): { left: number; top: number } {
  const art = screenRect({ ...kiosk, y: kiosk.y - (o.headroom ?? KIOSK_HEADROOM) }, bounds, zoom);
  const canvas = canvasSize(bounds, zoom);
  const centred = art.left + art.width / 2 - o.width / 2;
  return {
    left: Math.round(Math.max(0, Math.min(centred, canvas.w - o.width))),
    top: Math.max(0, art.top - o.gap - o.lift - o.height),
  };
}
