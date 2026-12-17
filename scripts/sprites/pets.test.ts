import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { candidateKeys } from "../../src/lib/sprites/character";
import { REGISTRY } from "../../src/lib/sprites/registry";
import { PET_IDS as LIB_PET_IDS, itemKeys } from "../../src/lib/sprites/wardrobe";
import { fitsCanvas } from "../../src/lib/sprites/zoom";
import { ATLAS_WIDTH, exportAnchor } from "./pack.mjs";
import { INDEX } from "./palette.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { crop } from "./raster.mjs";
import {
  OUTLINE,
  PET_IDS,
  PET_BANDS,
  PET_KEYS,
  PET_LEGENDS,
  SHADOW_COLOUR,
  buildFrame,
  buildPreview,
  keyRows,
} from "./pets.mjs";

const SPEC = readFileSync("docs/art/style-guide.md", "utf8");
const palette = new Set(
  SPEC.slice(SPEC.indexOf("## 3. Palette"), SPEC.indexOf("## 4. Drawing rules")).match(
    /#[0-9a-f]{6}/g,
  ),
);
const indexColours = new Set<string>(Object.values(INDEX));
const petFrameKeys = PET_KEYS.filter((k) => k !== "pet.shadow");

const hex = (d: Uint8Array, p: number) =>
  "#" + [0, 1, 2].map((i) => d[p + i].toString(16).padStart(2, "0")).join("");
const opaque = (img: { w: number; h: number; data: Uint8Array }, x: number, y: number) =>
  img.data[(y * img.w + x) * 4 + 3] > 0;
/** Opaque bounding box: [minX, maxX, minY, maxY]. */
const bbox = (img: { w: number; h: number; data: Uint8Array }) => {
  let [x0, x1, y0, y1] = [99, -1, 99, -1];
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (opaque(img, x, y))
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  return [x0, x1, y0, y1];
};
const same = (a: { data: Uint8Array }, b: { data: Uint8Array }) =>
  Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0;

describe("pet keys", () => {
  it("PET_KEYS is exactly the 129 keys in OQ-256/D218/D222 order, no .w key", () => {
    expect(PET_IDS).toEqual([
      "cat_orange",
      "cat_black",
      "shiba",
      "corgi",
      "butterfly",
      "snake",
      "snowman",
      "chibi_boy",
    ]);
    const want = PET_IDS.flatMap((id) => [
      ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((i) => `pet.${id}.walk.${d}.${i}`)),
      ...["s", "e", "n"].map((d) => `pet.${id}.sit.${d}`),
      `pet.${id}.sleep`,
    ]);
    expect(PET_KEYS).toEqual([...want, "pet.shadow"]);
    expect(PET_KEYS).toHaveLength(PET_IDS.length * 16 + 1);
    expect(PET_KEYS).toHaveLength(129);
    expect(PET_KEYS.filter((k) => k.endsWith(".w"))).toEqual([]);
  });

  it("PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS is a prefix of script PET_IDS (until GAME-048)", () => {
    // GAME-048 seeds chibi_boy, adds it to the lib PET_IDS and restores the equality.
    expect(PET_IDS.slice(0, LIB_PET_IDS.length)).toEqual([...LIB_PET_IDS]);
    expect(PET_IDS.slice(LIB_PET_IDS.length)).toEqual(["chibi_boy"]);
    expect(PET_KEYS).toEqual([
      ...PET_IDS.flatMap((id) => itemKeys({ id, slot: "pet" })),
      "pet.shadow",
    ]);
    expect(Object.keys(PET_LEGENDS)).toEqual(PET_IDS);
  });

  it("keys.json: every PET_KEY has the pet entry shape; no other key starts with pet.", () => {
    for (const k of PET_KEYS) {
      expect(REGISTRY[k], k).toEqual({
        group: "pet",
        dir: null,
        layer: "avatar",
        tiles: null,
        blocks: false,
        shadow: false,
        optional: true,
      });
    }
    expect(Object.keys(REGISTRY).filter((k) => k.startsWith("pet."))).toHaveLength(PET_KEYS.length);
  });
});

describe("pet drawings", () => {
  it("grids are 16 rows x 16 chars, only . and letters of that pet's legend", () => {
    for (const k of petFrameKeys) {
      const rows = keyRows(k);
      const legend = PET_LEGENDS[k.split(".")[1] as keyof typeof PET_LEGENDS];
      expect(rows, k).toHaveLength(16);
      for (const r of rows) {
        expect(r, k).toHaveLength(16);
        for (const ch of r) expect(ch === "." || ch in legend, `${k} ${ch}`).toBe(true);
      }
    }
  });

  it("every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey", () => {
    for (const k of PET_KEYS) {
      const img = buildFrame(k);
      for (let p = 0; p < img.data.length; p += 4) {
        if (img.data[p + 3] === 0) continue;
        const c = hex(img.data, p);
        expect(indexColours.has(c), `${k} ${c}`).toBe(false);
        expect(palette.has(c) || c === OUTLINE || c === SHADOW_COLOUR, `${k} ${c}`).toBe(true);
      }
    }
  });

  it("the 4 starter pets keep their literal bands", () => {
    for (const id of ["cat_orange", "cat_black", "shiba", "corgi"] as const)
      expect(PET_BANDS[id], id).toEqual({
        walk: [10, 14],
        sit: [8, 14],
        sleep: [5, 12],
        walkY1: [15, 15],
      });
  });

  it("PET_BANDS of the GAME-044 pets keep their literals", () => {
    expect(PET_BANDS.butterfly).toEqual({
      walk: [7, 8],
      sit: [8, 8],
      sleep: [5, 5],
      walkY1: [12, 13],
    });
    expect(PET_BANDS.snake).toEqual({
      walk: [8, 9],
      sit: [9, 10],
      sleep: [6, 6],
      walkY1: [15, 15],
    });
    expect(PET_BANDS.snowman).toEqual({
      walk: [12, 14],
      sit: [12, 12],
      sleep: [10, 10],
      walkY1: [15, 15],
    });
  });

  it("visible height and bottom row per pet; s/n frames centred within 2 px", () => {
    for (const k of petFrameKeys) {
      const img = buildFrame(k);
      const [x0, x1, y0, y1] = bbox(img);
      const h = y1 - y0 + 1;
      const band = PET_BANDS[k.split(".")[1] as keyof typeof PET_BANDS];
      const walk = k.includes(".walk.");
      const [lo, hi] = walk ? band.walk : k.includes(".sit.") ? band.sit : band.sleep;
      expect(h, k).toBeGreaterThanOrEqual(lo);
      expect(h, k).toBeLessThanOrEqual(hi);
      if (walk) {
        expect(y1, k).toBeGreaterThanOrEqual(band.walkY1[0]);
        expect(y1, k).toBeLessThanOrEqual(band.walkY1[1]);
      } else expect(y1, k).toBe(15);
      if (/\.(s|n)(\.\d)?$/.test(k)) expect(Math.abs(x0 + x1 + 1 - 16), k).toBeLessThanOrEqual(2);
    }
  });

  it("butterfly walk frames are lifted 2-3 px (y1 is 12 or 13); sit and sleep touch row 15", () => {
    for (const k of petFrameKeys.filter((x) => x.startsWith("pet.butterfly."))) {
      const y1 = bbox(buildFrame(k))[3];
      if (k.includes(".walk.")) expect([12, 13], k).toContain(y1);
      else expect(y1, k).toBe(15);
    }
  });

  it("snowman walk frames keep the base on row 15; frames 1-3 differ from frame 0 in height or width (squash/stretch)", () => {
    for (const d of ["s", "e", "n"]) {
      const size = (i: number) => {
        const [x0, x1, y0, y1] = bbox(buildFrame(`pet.snowman.walk.${d}.${i}`));
        expect(y1, `${d} ${i}`).toBe(15);
        return [x1 - x0, y1 - y0].join("x");
      };
      for (const i of [1, 2, 3]) expect(size(i), `${d} ${i}`).not.toBe(size(0));
    }
  });

  it("walk frames 1 and 3 differ from frame 0 in every direction", () => {
    for (const id of PET_IDS)
      for (const d of ["s", "e", "n"]) {
        const f = (i: number) => buildFrame(`pet.${id}.walk.${d}.${i}`);
        expect(same(f(1), f(0)), `${id} ${d} 1`).toBe(false);
        expect(same(f(3), f(0)), `${id} ${d} 3`).toBe(false);
      }
  });

  it("chibi_boy walk: legs alternate; frames 1 and 3 differ from frame 0 and from each other in the bottom 3 rows; y1 is 15", () => {
    for (const d of ["s", "e", "n"]) {
      const legs = (i: number) => keyRows(`pet.chibi_boy.walk.${d}.${i}`).slice(13).join("|");
      expect(legs(1), `${d} 1`).not.toBe(legs(0));
      expect(legs(3), `${d} 3`).not.toBe(legs(0));
      expect(legs(3), `${d} 3`).not.toBe(legs(1));
      for (const i of [0, 1, 2, 3])
        expect(bbox(buildFrame(`pet.chibi_boy.walk.${d}.${i}`))[3]).toBe(15);
    }
  });

  it("chibi_boy sit waves both hands: hand pixels above the jacket", () => {
    const jacket = (rows: string[]) => rows.findIndex((r) => r.includes("W"));
    const above = (rows: string[]) =>
      rows.slice(0, jacket(rows)).map((r) => [...r].flatMap((c, x) => (c === "P" ? [x] : [])));
    for (const d of ["s", "e", "n"]) {
      const cols = above(keyRows(`pet.chibi_boy.sit.${d}`)).flat();
      expect(cols.length, d).toBeGreaterThan(0);
      if (d !== "e") {
        expect(
          cols.some((x) => x <= 7),
          d,
        ).toBe(true);
        expect(
          cols.some((x) => x >= 8),
          d,
        ).toBe(true);
      }
    }
    for (const d of ["s", "e", "n"])
      for (const i of [0, 1, 2, 3])
        expect(above(keyRows(`pet.chibi_boy.walk.${d}.${i}`)).flat(), `${d} ${i}`).toEqual([]);
  });

  it("chibi_boy sleep: eyes closed (no E letter), y1 15, wider than tall", () => {
    expect(keyRows("pet.chibi_boy.sleep").join("")).not.toContain("E");
    const [x0, x1, y0, y1] = bbox(buildFrame("pet.chibi_boy.sleep"));
    expect(y1).toBe(15);
    expect(x1 - x0 + 1).toBeGreaterThan(y1 - y0 + 1);
  });

  it("the 8 pets differ in every frame", () => {
    const names = PET_KEYS.filter((k) => k.startsWith("pet.cat_orange.")).map((k) =>
      k.split(".").slice(2).join("."),
    );
    for (const n of names)
      for (let a = 0; a < PET_IDS.length; a++)
        for (let b = a + 1; b < PET_IDS.length; b++)
          expect(
            same(buildFrame(`pet.${PET_IDS[a]}.${n}`), buildFrame(`pet.${PET_IDS[b]}.${n}`)),
            `${n} ${PET_IDS[a]} ${PET_IDS[b]}`,
          ).toBe(false);
  });
});

describe("pet export and atlas", () => {
  it("export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor [8, 16]", () => {
    const files = readdirSync("assets/art/export")
      .filter((n) => n.startsWith("pet.") && n.endsWith(".png"))
      .map((n) => n.slice(0, -4));
    expect(files.sort()).toEqual([...PET_KEYS].sort());
    for (const k of PET_KEYS) {
      const bytes = readFileSync(`assets/art/export/${k}.png`);
      expect(Buffer.compare(bytes, Buffer.from(encodePng(buildFrame(k)))), k).toBe(0);
      expect(exportAnchor(REGISTRY[k], 16, 16), k).toEqual({ anchor: [8, 16] });
    }
  });

  const json = JSON.parse(readFileSync("public/sprites/office.json", "utf8"));
  const atlas = decodePng(readFileSync("public/sprites/office.png"));

  it("committed atlas: every pet key is an export frame 16x16 at anchor [8, 16] with the export's pixels", () => {
    for (const k of PET_KEYS) {
      const f = json.frames[k];
      expect(f, k).toBeDefined();
      expect([f.w, f.h, f.anchor], k).toEqual([16, 16, [8, 16]]);
      expect(json.meta.sources[k], k).toBe("export");
      expect(same(crop(atlas, f.x, f.y, 16, 16), buildFrame(k)), k).toBe(true);
    }
  });

  it("atlas is ATLAS_WIDTH wide and fitsCanvas", () => {
    expect(atlas.w).toBe(ATLAS_WIDTH);
    expect(fitsCanvas(atlas.w, atlas.h)).toBe(true);
  });

  it("candidateKeys resolves every walk/sit pose of every pet in the committed manifest; w uses e flipped, centred", () => {
    for (const id of PET_IDS) {
      const prefix = `pet.${id}`;
      const poses = [
        ...["s", "e", "n", "w"].flatMap((dir) =>
          [0, 1, 2, 3].map((frame) => ({ anim: "walk", dir, frame })),
        ),
        ...["s", "e", "n", "w"].map((dir) => ({ anim: "sit", dir, frame: 0 })),
      ];
      for (const pose of poses) {
        const c = candidateKeys(pose as never, prefix, null, prefix).find(
          (x) => x.key in json.frames,
        );
        expect(c, `${id} ${pose.anim} ${pose.dir}`).toBeDefined();
        const want = `${prefix}.${pose.anim}.${pose.dir === "w" ? "e" : pose.dir}${pose.anim === "walk" ? `.${pose.frame}` : ""}`;
        expect(c?.key).toBe(want);
        expect(c?.flip).toBe(pose.dir === "w");
        const f = json.frames[want];
        expect(32 - f.anchor[0] - f.w).toBe(f.anchor[0]);
      }
      expect(json.frames[`${prefix}.sleep`]).toBeDefined();
    }
  });
});

describe("contact sheet", () => {
  it("buildPreview() has light and dark panels; the ticket copy equals it", () => {
    const sheet = buildPreview();
    const px = (x: number, y: number) => hex(sheet.data, (y * sheet.w + x) * 4);
    expect(px(1, 1)).toBe("#eef1f5");
    expect(px(1, sheet.h - 2)).toBe("#202a3a");
    expect(
      Buffer.compare(
        readFileSync("work/tickets/GAME-047/contact-pets.png"),
        Buffer.from(encodePng(sheet)),
      ),
    ).toBe(0);
  });
});
