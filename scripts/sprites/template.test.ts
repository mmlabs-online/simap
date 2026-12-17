import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawText } from "./font.mjs";
import { create, rgba } from "./raster.mjs";
import {
  CELL,
  FEET,
  HEAD_GUIDE,
  LABEL,
  OPTIONAL,
  PAD,
  PX,
  PY,
  REQUIRED,
  GUIDE,
  TEXT,
  renderTemplate,
  required,
  templateKind,
  templateKinds,
  writeTemplates,
  writeWardrobeTemplates,
} from "./template.mjs";

const KINDS = ["shadow", "body", "pants", "top", "outfit", "head", "face", "hair", "headwear"];
type Img = { w: number; h: number; data: Uint8Array };
const px = (img: Img, x: number, y: number) => [
  ...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4),
];
const tmp = () => mkdtempSync(join(tmpdir(), "tpl-"));
const labels = (kind: string) =>
  templateKinds()
    .find((k) => k.kind === kind)!
    .cells.map((c) => c.label);

describe("template", () => {
  it("writes one PNG + JSON per kind into a temp dir; a second run into another dir gives identical bytes", () => {
    const a = tmp();
    const b = tmp();
    expect(writeTemplates({ outDir: a }).map((w) => w.kind)).toEqual(KINDS);
    writeTemplates({ outDir: b });
    expect(readdirSync(a).sort()).toEqual(KINDS.flatMap((k) => [`${k}.json`, `${k}.png`]).sort());
    for (const f of readdirSync(a)) {
      expect(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), f).toBe(true);
    }
  });

  it("body frame set: 28 cells = rows stand, walk.0..3, sit, type.1 x columns s, e, n, w", () => {
    const l = labels("body");
    expect(l).toHaveLength(28);
    expect(l.slice(0, 4)).toEqual(["stand.s", "stand.e", "stand.n", "stand.w"]);
    expect(l[4]).toBe("walk.s.0");
    expect(l[27]).toBe("type.w.1");
    expect(l[20]).toBe("sit.s");
  });

  it("head = <d> + blink.<d>; hair = <d> + trim.<d>; face/headwear = <d>; shadow = one cell labelled shadow", () => {
    expect(labels("head")).toEqual([
      "s",
      "e",
      "n",
      "w",
      "blink.s",
      "blink.e",
      "blink.n",
      "blink.w",
    ]);
    expect(labels("hair")).toEqual(["s", "e", "n", "w", "trim.s", "trim.e", "trim.n", "trim.w"]);
    expect(labels("face")).toEqual(["s", "e", "n", "w"]);
    expect(labels("headwear")).toEqual(["s", "e", "n", "w"]);
    expect(labels("shadow")).toEqual(["shadow"]);
  });

  it("image size = cols x 40 by rows x 48; cell rects follow the pitch formula and never overlap", () => {
    for (const k of templateKinds()) {
      const { img, sidecar } = renderTemplate(k.kind);
      expect([img.w, img.h]).toEqual([k.cols * PX, k.rows * PY]);
      k.cells.forEach((c, i) => {
        const col = i % k.cols;
        const row = Math.floor(i / k.cols);
        expect(c.rect).toEqual([col * 40 + 4, row * 48 + 12, 32, 32]);
        expect(sidecar.cells[i].rect).toEqual(c.rect);
      });
      for (const a of k.cells)
        for (const b of k.cells) {
          if (a === b) continue;
          const apart =
            a.rect[0] + CELL <= b.rect[0] ||
            b.rect[0] + CELL <= a.rect[0] ||
            a.rect[1] + CELL <= b.rect[1] ||
            b.rect[1] + CELL <= a.rect[1];
          expect(apart).toBe(true);
        }
    }
  });

  it("every pixel inside every cell is transparent; label pixels lie in the label strip above their cell", () => {
    for (const k of templateKinds()) {
      const { img } = renderTemplate(k.kind);
      const inCell = new Set<number>();
      for (const c of k.cells) {
        for (let y = c.rect[1]; y < c.rect[1] + CELL; y++)
          for (let x = c.rect[0]; x < c.rect[0] + CELL; x++) {
            inCell.add(y * img.w + x);
            expect(px(img, x, y)[3]).toBe(0);
          }
        let lit = 0;
        for (let y = c.rect[1] - PAD - LABEL; y < c.rect[1] - PAD; y++)
          for (let x = c.rect[0]; x < c.rect[0] + CELL; x++) if (px(img, x, y)[3] !== 0) lit++;
        expect(lit, `${k.kind} ${c.label}`).toBeGreaterThan(0);
      }
    }
  });

  it("required = direction not w and not trim.*; ring colour REQUIRED on required cells, OPTIONAL on others", () => {
    expect(required("stand.s")).toBe(true);
    expect(required("walk.n.3")).toBe(true);
    expect(required("blink.e")).toBe(true);
    expect(required("w")).toBe(false);
    expect(required("walk.w.1")).toBe(false);
    expect(required("trim.s")).toBe(false);
    const { img } = renderTemplate("hair");
    const k = templateKinds().find((t) => t.kind === "hair")!;
    for (const c of k.cells) {
      const want = [...rgba(c.required ? REQUIRED : OPTIONAL)];
      expect(px(img, c.rect[0] - 1, c.rect[1] + 5), c.label).toEqual(want);
      expect(px(img, c.rect[0] + 5, c.rect[1] + CELL), c.label).toEqual(want);
    }
    expect(k.cells.filter((c) => c.required)).toHaveLength(3);
  });

  it("head and feet guide ticks are in the gutter at the configured positions", () => {
    const { img } = renderTemplate("body");
    const [x, y] = templateKinds().find((k) => k.kind === "body")!.cells[0].rect;
    const g = [...rgba(GUIDE)];
    expect(px(img, x - 3, y + HEAD_GUIDE[1])).toEqual(g);
    expect(px(img, x - 2, y + HEAD_GUIDE[1])).toEqual(g);
    expect(px(img, x + HEAD_GUIDE[0], y - 3)).toEqual(g);
    expect(px(img, x + HEAD_GUIDE[0], y - 2)).toEqual(g);
    expect(px(img, x + FEET[0], y + 33)).toEqual(g);
    expect(px(img, x + FEET[0], y + 34)).toEqual(g);
    expect(px(img, x - 3, y + FEET[1])).toEqual(g);
    expect(px(img, x - 2, y + FEET[1])).toEqual(g);
  });

  it("pet template: cells inside the image, no overlap, labels within the 32 px pitch, cells transparent, required ring, feet guide at [8,15]", () => {
    const k = templateKind("pet")!;
    const { img, sidecar } = renderTemplate("pet");
    expect([img.w, img.h]).toEqual([128, 128]);
    expect(sidecar).toMatchObject({ kind: "pet", cell: 16, feet: [8, 15] });
    const seen = new Set<number>();
    for (const c of k.cells) {
      const [x, y, w, h] = c.rect;
      expect(x + w).toBeLessThanOrEqual(img.w);
      expect(y + h).toBeLessThanOrEqual(img.h);
      for (let yy = y; yy < y + h; yy++)
        for (let xx = x; xx < x + w; xx++) {
          expect(seen.has(yy * img.w + xx)).toBe(false);
          seen.add(yy * img.w + xx);
          expect(px(img, xx, yy)[3]).toBe(0);
        }
      expect(px(img, x - 1, y + 4)).toEqual(rgba(REQUIRED));
      expect(px(img, x + 8, y + 17)).toEqual(rgba(GUIDE));
      expect(px(img, x + 8, y + 18)).toEqual(rgba(GUIDE));
      expect(px(img, x - 3, y + 15)).toEqual(rgba(GUIDE));
      // The label is drawn from the left edge of its own 32 px column: every lit pixel of it
      // stays inside that column and the image.
      const col = x - 8;
      const alone = create(img.w, img.h);
      drawText(alone, col, y - 11, c.label, TEXT);
      let lit = 0;
      for (let yy = 0; yy < alone.h; yy++)
        for (let xx = 0; xx < alone.w; xx++)
          if (px(alone, xx, yy)[3] !== 0) {
            lit++;
            expect(xx, c.label).toBeGreaterThanOrEqual(col);
            expect(xx, c.label).toBeLessThan(col + 32);
            expect(px(img, xx, yy), c.label).toEqual(px(alone, xx, yy));
          }
      expect(lit, c.label).toBeGreaterThan(0);
    }
  });

  it("writeWardrobeTemplates writes png and json for the five wardrobe slots", () => {
    const dir = tmp();
    const out = writeWardrobeTemplates({ outDir: dir });
    expect(out.map((w) => w.kind)).toEqual(["top", "outfit", "headwear", "face", "pet"]);
    expect(readdirSync(dir).sort()).toEqual([
      "face.json",
      "face.png",
      "headwear.json",
      "headwear.png",
      "outfit.json",
      "outfit.png",
      "pet.json",
      "pet.png",
      "top.json",
      "top.png",
    ]);
  });
});
