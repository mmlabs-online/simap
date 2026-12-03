export type Rgb = [number, number, number];

/** The three index colours a recolourable layer is drawn in: light, mid, dark (VIS-01 three-tone colouring). */
export const INDEX_COLOURS: readonly [Rgb, Rgb, Rgb] = [
  [0xe6, 0xe6, 0xe6],
  [0xbd, 0xbd, 0xbd],
  [0x8f, 0x8f, 0x8f],
];

/** `#rrggbb` (any case) to channels; null for anything else. */
export function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

/** The ramp for a chosen colour: each index grey multiplied into it (light, mid, dark). Null for an invalid hex. */
export function rampFor(hex: string): [Rgb, Rgb, Rgb] | null {
  const c = parseHex(hex);
  if (!c) return null;
  const ramp = INDEX_COLOURS.map((g) => c.map((v) => Math.round((v * g[0]) / 255)) as Rgb) as [
    Rgb,
    Rgb,
    Rgb,
  ];
  return ramp;
}

/**
 * Replaces, in RGBA `data`, every visible pixel whose RGB equals `from[i]` with `to[i]`; alpha and all other
 * colours are kept. Returns the number of pixels changed.
 */
export function remapRgba(
  data: Uint8ClampedArray | number[],
  from: readonly Rgb[],
  to: readonly Rgb[],
): number {
  let n = 0;
  for (let p = 0; p + 3 < data.length; p += 4) {
    if (data[p + 3] === 0) continue;
    for (let i = 0; i < from.length; i++) {
      const f = from[i];
      if (data[p] === f[0] && data[p + 1] === f[1] && data[p + 2] === f[2]) {
        data[p] = to[i][0];
        data[p + 1] = to[i][1];
        data[p + 2] = to[i][2];
        n++;
        break;
      }
    }
  }
  return n;
}
