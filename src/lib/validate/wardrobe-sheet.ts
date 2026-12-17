// Pure wardrobe sheet validator (VIS-07) on decoded RGBA; runs in the browser and on the server.
import { INDEX_COLOURS } from "@/lib/sprites/palette";
import type { UploadSlot } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";

export type WardrobeSheetInput = {
  slot: UploadSlot;
  /** Only top and outfit can be recolourable (OQ-98). */
  recolourable: boolean;
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
};

export type WardrobeSheetResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | "wrong_size"
        | "missing_frame"
        | "background_not_transparent"
        | "no_index_colours"
        | "index_colours_not_allowed";
      /** Labels of the offending cells (missing_frame, background_not_transparent, index_colours_not_allowed). */
      cells?: string[];
    };

export function validateWardrobeSheet(input: WardrobeSheetInput): WardrobeSheetResult {
  const { slot, width, height, data } = input;
  const tpl = wardrobeTemplate(slot);
  if (width !== tpl.width || height !== tpl.height || data.length !== width * height * 4)
    return { ok: false, code: "wrong_size" };

  const stats = tpl.cells.map((c) => {
    const [x0, y0, w, h] = c.rect;
    let opaque = 0;
    let transparent = 0;
    let hasIndex = false;
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] > 0) opaque++;
        else transparent++;
        if (
          !hasIndex &&
          data[i + 3] === 255 &&
          INDEX_COLOURS.some(
            (c) => c[0] === data[i] && c[1] === data[i + 1] && c[2] === data[i + 2],
          )
        )
          hasIndex = true;
      }
    return { cell: c, opaque, transparent, hasIndex };
  });

  const missing = stats.filter((s) => s.cell.required && s.opaque === 0);
  if (missing.length)
    return { ok: false, code: "missing_frame", cells: missing.map((s) => s.cell.label) };

  const filled = stats.filter((s) => s.cell.required && s.transparent === 0);
  if (filled.length)
    return {
      ok: false,
      code: "background_not_transparent",
      cells: filled.map((s) => s.cell.label),
    };

  if (slot === "pet") {
    // Pets are never recolourable (D208): an index-colour pixel would be tinted wrongly, so name the cells.
    const indexed = stats.filter((s) => s.hasIndex);
    if (indexed.length)
      return {
        ok: false,
        code: "index_colours_not_allowed",
        cells: indexed.map((s) => s.cell.label),
      };
  }
  if (input.recolourable && (slot === "top" || slot === "outfit")) {
    if (!stats.some((s) => s.hasIndex)) return { ok: false, code: "no_index_colours" };
  }
  return { ok: true };
}
