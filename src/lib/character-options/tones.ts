import { rampFor, type Rgb } from "@/lib/sprites/palette";
import type { ColourTones } from "./types";

const hex2 = (n: number) => n.toString(16).padStart(2, "0");
const toHex = (c: Rgb) => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;

/** The light, mid and dark tones of a colour: the same multiply the map paint uses (`rampFor`). Null for an invalid hex. */
export function colourTones(hex: string): ColourTones | null {
  const r = rampFor(hex);
  return r ? { light: toHex(r[0]), mid: toHex(r[1]), dark: toHex(r[2]) } : null;
}
