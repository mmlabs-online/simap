import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, screenRect } from "./zoom";

/** The library key of the SiLoteri kiosk (LAY-07, GAM-04, OQ-270: at most one per org). */
export const KIOSK_KEY = "kiosk.lottery";

/** True when the layout places the SiLoteri kiosk: the check-in page reads the lottery state only then (SIM-219). */
export const kioskPlaced = (fixtures: readonly { sprite: string }[]): boolean =>
  fixtures.some((f) => f.sprite === KIOSK_KEY);

type PxRect = { x: number; y: number; w: number; h: number };

/** The kiosk art is 32 x 48: 16 px of headroom above the 1 x 1 footprint (style guide §8). Art-relative rects below. */
export const KIOSK_HEADROOM = 16;
/** The painted head of the kiosk: the code-drawn LED and lamps live inside it (SIM-220, GAM-04). */
export const KIOSK_FACE: PxRect = { x: 0, y: 0, w: 32, h: 14 };
/** The LED window in the art (a flat `#262b33`); code paints the text over it. */
export const KIOSK_LED: PxRect = { x: 5, y: 5, w: 22, h: 7 };
/** The three lamp housings in the art (`#4a515d`); code paints the lit state over them. */
export const KIOSK_LAMPS: readonly PxRect[] = [
  { x: 7, y: 1, w: 2, h: 2 },
  { x: 15, y: 1, w: 2, h: 2 },
  { x: 23, y: 1, w: 2, h: 2 },
];
/** The rolling-digit board above the kiosk art (art px), centred on the art. */
export const KIOSK_BOARD = { w: 26, h: 14, gap: 2 } as const;

/** Colours of the code-drawn LED and lamps: style guide §3 palette. */
export const LED_COLOURS = {
  background: "#262b33",
  text: "#f2c14e",
  lampOn: ["#e86a5a", "#f2c14e"],
  lampOff: "#4a515d",
} as const;

/**
 * The screen box of the Buy button: centred above the kiosk art top (footprint top minus the headroom), `gap` px
 * clear of it, lifted by `lift` px, and kept inside the canvas (GAM-04 *Buy button*).
 */
export function kioskBuyAnchor(
  kiosk: Rect,
  bounds: { x: number; y: number; w: number; h: number },
  zoom: Zoom,
  o: { width: number; height: number; gap: number; lift: number },
): { left: number; top: number } {
  const art = screenRect({ ...kiosk, y: kiosk.y - KIOSK_HEADROOM }, bounds, zoom);
  const canvas = canvasSize(bounds, zoom);
  const centred = art.left + art.width / 2 - o.width / 2;
  return {
    left: Math.round(Math.max(0, Math.min(centred, canvas.w - o.width))),
    top: Math.max(0, art.top - o.gap - o.lift - o.height),
  };
}
