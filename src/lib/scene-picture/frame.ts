/**
 * The frame of a scene picture (PRE-17): a polaroid-style paper around the art. Every measure is in units; one unit is
 * one art pixel and `scale` picture pixels. Pure code.
 */

export type Box = { x: number; y: number; w: number; h: number };

export const FRAME = {
  /** Paper at the left, right and top of the art; the caption strip is the paper below it. */
  border: 8,
  /** Room around the scene inside the art area. */
  side: 8,
  /** The floor strip: the scene's front row (one tile) and what is below it. */
  floor: 32,
  top: 4,
  bottom: 4,
  /** Kept beside a pet that reaches past the side room. */
  reach: 2,
  names: 14,
  nameSize: 4,
  nameLine: 5,
  /** A name's column, centred on its place; the places are 32 apart. */
  nameColumn: 30,
  caption: 32,
  titleSize: 7,
  titleY: 12,
  dateSize: 4.5,
  dateY: 22,
} as const;

const LONG_EDGE = 1600;

const bottomOf = (b: Box) => b.y + b.h;
const rightOf = (b: Box) => b.x + b.w;

/**
 * The part of the room the picture shows: the scene's drawn box with room around it, wider on both sides alike when a
 * pet reaches further (the scene stays in the middle), taller when a character does.
 */
export function pictureArea(scene: Box, people: Box | null): Box {
  const cx = scene.x + scene.w / 2;
  const reach = people ? Math.max(cx - people.x, rightOf(people) - cx) : 0;
  const half = Math.ceil(Math.max(scene.w / 2 + FRAME.side, reach + FRAME.reach));
  const y = Math.min(scene.y - FRAME.top, people?.y ?? Infinity);
  const bottom = Math.max(
    bottomOf(scene) + FRAME.bottom,
    people ? bottomOf(people) : bottomOf(scene),
  );
  return { x: Math.floor(cx - half), y, w: half * 2, h: bottom - y };
}

/** All in picture pixels. */
export type PictureLayout = {
  scale: number;
  width: number;
  height: number;
  art: Box;
  /** Top of the names strip; null while names are off. */
  namesTop: number | null;
  captionTop: number;
};

/**
 * The whole-number scale and the boxes of the frame. The scale is measured with the names strip, so it is the same with
 * names on and off and the long edge stays in 800 to 1,600 px. Null when the art is too large for that.
 */
export function pictureLayout(area: Box, names: boolean): PictureLayout | null {
  const w = area.w + 2 * FRAME.border;
  const tallest = FRAME.border + area.h + FRAME.names + FRAME.caption;
  const scale = Math.floor(LONG_EDGE / Math.max(w, tallest));
  if (scale < 1) return null;
  const strip = names ? FRAME.names : 0;
  const captionTop = FRAME.border + area.h + strip;
  return {
    scale,
    width: w * scale,
    height: (captionTop + FRAME.caption) * scale,
    art: {
      x: FRAME.border * scale,
      y: FRAME.border * scale,
      w: area.w * scale,
      h: area.h * scale,
    },
    namesTop: names ? (FRAME.border + area.h) * scale : null,
    captionTop: captionTop * scale,
  };
}
