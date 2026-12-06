/** BUG-014: where devices may stand on a desk, in room px. Pure geometry, no sprite data. */
export type Box = { x: number; y: number; w: number; h: number };

/** The part of a device's drawn box that touches the tabletop: its bottom `BASE_H` px, inset by `BASE_INSET` px per side when the box is at least 16 px wide. */
export const BASE_H = 10;
export const BASE_INSET = 2;
/** Share of a desk's drawn height that is front face and legs (no default tabletop there); tuned against `desk.single.s`. */
export const FRONT_BAND = 0.3;
/** Desk art edge outline kept clear by the default tabletop. */
const EDGE = 2;

export function baseStrip(box: Box): Box {
  const h = Math.min(BASE_H, box.h);
  const inset = box.w >= 16 ? BASE_INSET : 0;
  return { x: box.x + inset, y: box.y + box.h - h, w: box.w - 2 * inset, h };
}

/** The tabletop of desk art that declares none (catalog image, package frame, placeholder), from its drawn box. Never empty. */
export function defaultDeskTop(drawn: Box): Box {
  const sx = Math.min(EDGE, Math.floor((drawn.w - 1) / 2));
  const sy = Math.min(EDGE, Math.floor((drawn.h - 1) / 2));
  const band = Math.round(drawn.h * FRONT_BAND);
  return {
    x: drawn.x + sx,
    y: drawn.y + sy,
    w: Math.max(1, drawn.w - 2 * sx),
    h: Math.max(1, drawn.h - sy - band),
  };
}

/** The tabletop in room px: the registry's declared `[x, y, w, h]` (from `origin`, the seat's top-left tile corner) or the default of the drawn box. */
export function deskTop(
  drawn: Box,
  declared: readonly [number, number, number, number] | undefined,
  origin: { x: number; y: number },
): Box {
  if (!declared) return defaultDeskTop(drawn);
  return { x: origin.x + declared[0], y: origin.y + declared[1], w: declared[2], h: declared[3] };
}

/** How far (px) a device's drawn box may rise above the desk's drawn top (BUG-014: devices look seated on the desk). */
export const ALLOW_UP = 4;
/** How far (px) the PC zone reaches past the drawn desk on the occupant side, so the PC stays visible (it is painted before the desk, D62 A4). */
export const PC_REACH = 14;

/** Where a PC's base strip may stand: the band just outside the drawn desk on the occupant side (`dir` is the desk's direction). Never empty. */
export function underRect(drawn: Box, dir: "s" | "n" | "e" | "w"): Box {
  const inset = Math.min(EDGE, Math.floor((drawn.w - 1) / 2));
  const insetY = Math.min(EDGE, Math.floor((drawn.h - 1) / 2));
  const w = Math.max(1, drawn.w - 2 * inset);
  const h = Math.max(1, drawn.h - 2 * insetY);
  if (dir === "s") return { x: drawn.x + inset, y: drawn.y + drawn.h, w, h: PC_REACH };
  if (dir === "n") return { x: drawn.x + inset, y: drawn.y - PC_REACH, w, h: PC_REACH };
  if (dir === "e") return { x: drawn.x + drawn.w, y: drawn.y + insetY, w: PC_REACH, h };
  return { x: drawn.x - PC_REACH, y: drawn.y + insetY, w: PC_REACH, h };
}
