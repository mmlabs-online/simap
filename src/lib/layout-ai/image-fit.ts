/** A tile rectangle on the grid (fractional tiles). */
export type TileRect = { x: number; y: number; w: number; h: number };

/**
 * The tile rectangle covered by an image fitted "contain" (aspect ratio kept, as large as fits) and centred on a
 * `gridW` x `gridH` grid (LAY-08 phase 2, step 2 brief).
 */
export function containFit(imgW: number, imgH: number, gridW: number, gridH: number): TileRect {
  const scale = Math.min(gridW / imgW, gridH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (gridW - w) / 2, y: (gridH - h) / 2, w, h };
}
