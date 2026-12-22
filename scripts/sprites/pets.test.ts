import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { candidateKeys } from "../../src/lib/sprites/character";
import { petPainters } from "../../src/lib/sprites/depth";
import { petOps, petPoseOps } from "../../src/lib/sprites/pet";
import { petTargets } from "../../src/lib/sprites/pet-hit";
import type { SpriteManifest } from "../../src/lib/sprites/types";
import { besidePet, petOps as previewPetOps } from "../../src/ui/portal/pixel-look-preview";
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
  cellOf,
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
const HUMAN_PETS = [
  "chibi_boy",
  "coat_boy",
  "chibi_girl",
  "dress_girl",
  "suit_boy",
  "kungfu_kid",
  "detective_kid",
  "magician",
] as const;
const isCritter = (k: string) => /^pet\.(dino|bell_cat|bear_kid)\./.test(k);
const isHuman = (k: string) =>
  /^pet\.(chibi_boy|coat_boy|chibi_girl|dress_girl|suit_boy|kungfu_kid|detective_kid|magician)\./.test(
    k,
  );
// The 16 frame names of a pet (GAME-050: the snake and the White snake share them).
const NAMES = PET_KEYS.filter((k) => k.startsWith("pet.snake.")).map((k) =>
  k.slice("pet.snake.".length),
);
const same = (a: { data: Uint8Array }, b: { data: Uint8Array }) =>
  Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0;

describe("pet keys", () => {
  it("PET_KEYS is exactly the 305 keys in OQ-256/D218/D223/D224/GAME-050/D234/D235/D236 order, no .w key", () => {
    expect(PET_IDS).toEqual([
      "cat_orange",
      "cat_black",
      "shiba",
      "corgi",
      "butterfly",
      "snake",
      "snowman",
      "chibi_boy",
      "coat_boy",
      "snake_white",
      "chibi_girl",
      "dress_girl",
      "suit_boy",
      "dino",
      "bell_cat",
      "bear_kid",
      "kungfu_kid",
      "detective_kid",
      "magician",
    ]);
    const want = PET_IDS.flatMap((id) => [
      ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((i) => `pet.${id}.walk.${d}.${i}`)),
      ...["s", "e", "n"].map((d) => `pet.${id}.sit.${d}`),
      `pet.${id}.sleep`,
    ]);
    expect(PET_KEYS).toEqual([...want, "pet.shadow"]);
    expect(PET_KEYS).toHaveLength(PET_IDS.length * 16 + 1);
    expect(PET_KEYS).toHaveLength(305);
    expect(PET_KEYS.filter((k) => k.endsWith(".w"))).toEqual([]);
  });

  it("PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS is a prefix of script PET_IDS", () => {
    // GAME-056 seeds the six and restores equality.
    expect(PET_IDS.slice(0, LIB_PET_IDS.length)).toEqual([...LIB_PET_IDS]);
    expect(PET_IDS.slice(LIB_PET_IDS.length)).toEqual([
      "dino",
      "bell_cat",
      "bear_kid",
      "kungfu_kid",
      "detective_kid",
      "magician",
    ]);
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
        tiles:
          /^pet\.(chibi_boy|coat_boy|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\.(walk|sit)\./.test(
            k,
          )
            ? [1, 1]
            : null,
        blocks: false,
        shadow: false,
        optional: true,
      });
    }
    expect(Object.keys(REGISTRY).filter((k) => k.startsWith("pet."))).toHaveLength(PET_KEYS.length);
  });
});

describe("pet drawings", () => {
  it("pet cells: human pets walk/sit 32x48, sleep 32x16; critters 32x32, sleep 32x16; every other pet 16x16", () => {
    for (const k of PET_KEYS) {
      const want = isCritter(k)
        ? k.endsWith(".sleep")
          ? [32, 16]
          : [32, 32]
        : !isHuman(k)
          ? [16, 16]
          : k.endsWith(".sleep")
            ? [32, 16]
            : [32, 48];
      expect(cellOf(k), k).toEqual(want);
      const img = buildFrame(k);
      expect([img.w, img.h], k).toEqual(want);
    }
  });

  it("grids are cell rows x cell chars, only . and letters of that pet's legend", () => {
    for (const k of petFrameKeys) {
      const rows = keyRows(k);
      const legend = PET_LEGENDS[k.split(".")[1] as keyof typeof PET_LEGENDS];
      const [cw, ch2] = cellOf(k);
      expect(rows, k).toHaveLength(ch2);
      for (const r of rows) {
        expect(r, k).toHaveLength(cw);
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
      } else expect(y1, k).toBe(cellOf(k)[1] - 1);
      if (/\.(s|n)(\.\d)?$/.test(k))
        expect(Math.abs(x0 + x1 + 1 - cellOf(k)[0]), k).toBeLessThanOrEqual(2);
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

  it("PET_BANDS.chibi_boy literal", () => {
    expect(PET_BANDS.chibi_boy).toEqual({
      walk: [36, 40],
      sit: [36, 42],
      sleep: [13, 13],
      walkY1: [47, 47],
    });
  });

  it("PET_BANDS.coat_boy literal", () => {
    expect(PET_BANDS.coat_boy).toEqual({
      walk: [36, 40],
      sit: [36, 42],
      sleep: [12, 14],
      walkY1: [47, 47],
    });
  });

  for (const id of HUMAN_PETS) {
    const chibiKeys = petFrameKeys.filter((k) => k.startsWith(`pet.${id}.`));
    const standing = chibiKeys.filter((k) => !k.endsWith(".sleep"));

    it(`${id} stands upright: visible height > visible width in every walk and sit frame`, () => {
      for (const k of standing) {
        const [x0, x1, y0, y1] = bbox(buildFrame(k));
        expect(y1 - y0 + 1, k).toBeGreaterThan(x1 - x0 + 1);
      }
    });

    it(`${id} walk: legs alternate; frames 1 and 3 differ from frame 0 and from each other in the bottom 10 rows; y1 is 47`, () => {
      for (const d of ["s", "e", "n"]) {
        const legs = (i: number) => keyRows(`pet.${id}.walk.${d}.${i}`).slice(38).join("|");
        expect(legs(1), `${d} 1`).not.toBe(legs(0));
        expect(legs(3), `${d} 3`).not.toBe(legs(0));
        expect(legs(3), `${d} 3`).not.toBe(legs(1));
        for (const i of [0, 1, 2, 3])
          expect(bbox(buildFrame(`pet.${id}.walk.${d}.${i}`))[3]).toBe(47);
      }
    });

    it(`${id} sleep: eyes closed (no E or I), y1 is 15, wider than tall`, () => {
      const rows = keyRows(`pet.${id}.sleep`).join("");
      expect(rows).not.toContain("E");
      expect(rows).not.toContain("I");
      const [x0, x1, y0, y1] = bbox(buildFrame(`pet.${id}.sleep`));
      expect(y1).toBe(15);
      expect(x1 - x0 + 1).toBeGreaterThan(y1 - y0 + 1);
    });

    it(`${id}: every pixel is outlined`, () => {
      for (const k of chibiKeys) {
        const rows = keyRows(k);
        rows.forEach((row, y) =>
          [...row].forEach((ch, x) => {
            if (ch === "." || ch === "O" || ch === "R") return;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const n = rows[y + dy]?.[x + dx];
              expect(n !== undefined && n !== ".", `${k} ${x},${y} ${ch}`).toBe(true);
            }
          }),
        );
      }
    });

    it(`${id} proportions: head is 45-55% of the height; eyes have a highlight I in s and e, none in n`, () => {
      const rows = keyRows(`pet.${id}.walk.s.0`);
      const first = rows.findIndex((r) => /[^.]/.test(r));
      const lastSkin = rows.reduce((acc, r, y) => (r.includes("L") ? y : acc), -1);
      const share = (lastSkin - first + 1) / (47 - first + 1);
      expect(share).toBeGreaterThanOrEqual(0.45);
      expect(share).toBeLessThanOrEqual(0.55);
      for (const k of [`pet.${id}.walk.s.0`, `pet.${id}.walk.e.0`])
        expect(keyRows(k).join(""), k).toContain("I");
      for (const i of [0, 1, 2, 3])
        expect(keyRows(`pet.${id}.walk.n.${i}`).join("")).not.toContain("I");
    });
  }

  it("chibi_boy sit waves both hands: hand pixels above the jacket", () => {
    const jacket = (rows: string[]) => rows.findIndex((r) => r.includes("W"));
    const above = (rows: string[]) =>
      rows.slice(0, jacket(rows)).map((r) => [...r].flatMap((c, x) => (c === "P" ? [x] : [])));
    for (const d of ["s", "e", "n"]) {
      const cols = above(keyRows(`pet.chibi_boy.sit.${d}`)).flat();
      expect(cols.length, d).toBeGreaterThan(0);
      expect(
        cols.some((x) => x < 16),
        d,
      ).toBe(true);
      expect(
        cols.some((x) => x >= 16),
        d,
      ).toBe(true);
    }
    for (const d of ["s", "e", "n"])
      for (const i of [0, 1, 2, 3])
        expect(above(keyRows(`pet.chibi_boy.walk.${d}.${i}`)).flat(), `${d} ${i}`).toEqual([]);
  });

  it("coat_boy sit: one hand holds the coat at the chest, the other is in the pocket", () => {
    const hands = (k: string) =>
      keyRows(k).flatMap((r, y) => [...r].flatMap((c, x) => (c === "P" ? [[x, y]] : [])));
    const s = hands("pet.coat_boy.sit.s");
    expect(s.length).toBeGreaterThan(0);
    for (const [x] of s) expect(x).toBeLessThan(16);
    expect(s.some(([, y]) => y <= 35)).toBe(true);
    expect(hands("pet.coat_boy.sit.e").some(([, y]) => y <= 35)).toBe(true);
    expect(same(buildFrame("pet.coat_boy.sit.n"), buildFrame("pet.coat_boy.walk.n.0"))).toBe(false);
    for (const d of ["s", "e", "n"])
      for (const i of [0, 1, 2, 3])
        expect(hands(`pet.coat_boy.walk.${d}.${i}`).filter(([, y]) => y <= 35)).toEqual([]);
  });

  it("coat_boy look: blue iris, long beige coat, closed smile", () => {
    expect(PET_LEGENDS.coat_boy.Y).toBe("#3b7dd4");
    expect(PET_LEGENDS.coat_boy.C).toBe("#ead9c0");
    expect(PET_LEGENDS.coat_boy.M).toBe("#a86d36");
    const rows = keyRows("pet.coat_boy.walk.s.0");
    const all = rows.join("");
    for (const c of ["Y", "I", "M", "T"]) expect(all, c).toContain(c);
    const lastHoodie = rows.reduce((acc, r, y) => (r.includes("G") ? y : acc), -1);
    const lastCoat = rows.reduce((acc, r, y) => (r.includes("C") ? y : acc), -1);
    expect(lastCoat).toBeGreaterThan(lastHoodie);
  });

  it("coat_boy: standing width 18-22 px, centred", () => {
    for (const k of petFrameKeys.filter(
      (k) => k.startsWith("pet.coat_boy.") && !k.endsWith(".sleep"),
    )) {
      const [x0, x1] = bbox(buildFrame(k));
      const w = x1 - x0 + 1;
      if (k.includes(".walk.")) {
        expect(w, k).toBeGreaterThanOrEqual(18);
        expect(w, k).toBeLessThanOrEqual(22);
      } else expect(w, k).toBeLessThanOrEqual(26);
      expect(Math.abs((x0 + x1) / 2 - 15.5), k).toBeLessThanOrEqual(2);
    }
  });

  it("the 19 pets differ in every frame", () => {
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
  it("export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor per cell", () => {
    const files = readdirSync("assets/art/export")
      .filter((n) => n.startsWith("pet.") && n.endsWith(".png"))
      .map((n) => n.slice(0, -4));
    expect(files.sort()).toEqual([...PET_KEYS].sort());
    for (const k of PET_KEYS) {
      const bytes = readFileSync(`assets/art/export/${k}.png`);
      expect(Buffer.compare(bytes, Buffer.from(encodePng(buildFrame(k)))), k).toBe(0);
      const [cw, ch2] = cellOf(k);
      const anchor = cw === 16 ? [8, 16] : ch2 === 48 ? [0, -16] : ch2 === 32 ? [0, 0] : [0, 16];
      expect(exportAnchor(REGISTRY[k], cw, ch2), k).toEqual({ anchor });
    }
  });

  const json = JSON.parse(readFileSync("public/sprites/office.json", "utf8"));
  const atlas = decodePng(readFileSync("public/sprites/office.png"));

  it("committed atlas: every pet key is an export frame of its cell size and anchor with the export's pixels", () => {
    for (const k of PET_KEYS) {
      const f = json.frames[k];
      expect(f, k).toBeDefined();
      const [cw, ch2] = cellOf(k);
      expect([f.w, f.h, f.anchor], k).toEqual([
        cw,
        ch2,
        cw === 16 ? [8, 16] : ch2 === 48 ? [0, -16] : ch2 === 32 ? [0, 0] : [0, 16],
      ]);
      expect(json.meta.sources[k], k).toBe("export");
      expect(same(crop(atlas, f.x, f.y, cw, ch2), buildFrame(k)), k).toBe(true);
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

const standingKeys = petFrameKeys.filter((k) => isHuman(k) && !k.endsWith(".sleep"));

describe.each(HUMAN_PETS)("%s in the committed manifest", (id) => {
  const manifest = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest;
  const TILE = 32;
  const rest = {
    seatId: "s1",
    memberId: "m1",
    prefix: `pet.${id}`,
    x: 3,
    y: 4,
    dir: "s" as const,
    tileX: 3,
    tileY: 4,
    dx: 0,
  };

  it("is taller than any character frame", () => {
    for (const [k, f] of Object.entries(manifest.frames))
      if (k.startsWith("avatar.")) expect(f.h, k).toBeLessThanOrEqual(32);
    for (const k of standingKeys.filter((k) => k.startsWith(`pet.${id}.`)))
      expect(bbox(buildFrame(k))[3] - bbox(buildFrame(k))[2] + 1, k).toBeGreaterThanOrEqual(36);
  });

  it("stands with its feet on the tile bottom, centred; zzz just above the lying pet; click box is the frame", () => {
    const [sit] = petOps(manifest, rest, false);
    expect(sit.y + sit.h).toBe(5 * TILE);
    expect(sit.x + sit.w / 2).toBe(3 * TILE + 16);
    const [walk] = petPoseOps(manifest, `pet.${id}`, { anim: "walk", dir: "s", frame: 1 }, 3, 4, 0);
    expect(walk.y + walk.h).toBe(5 * TILE);
    expect(walk.x + walk.w / 2).toBe(3 * TILE + 16);

    const painters = petPainters(manifest, rest, true, [], 0);
    const body = painters.find((p) => p.kind === "pet")!;
    const sleep = body.ops[0] as { y: number; h: number };
    const firstRow = keyRows(`pet.${id}.sleep`).findIndex((r) => /[^.]/.test(r));
    const zzz = painters.find((p) => p.kind === "ambient")!;
    const lowest = Math.max(
      ...zzz.ops.map((o) => (o as { y: number; h: number }).y + (o as { h: number }).h),
    );
    expect(lowest).toBeLessThanOrEqual(sleep.y + firstRow);
    expect(sleep.y + firstRow - lowest).toBeLessThanOrEqual(12);

    const resting = petPainters(manifest, rest, false, [], 0);
    const [t] = petTargets(resting, undefined);
    expect([t.rect.w, t.rect.h]).toEqual([32, 48]);
  });

  it("picker preview box is 48 high with both bottoms aligned", () => {
    const pet = previewPetOps(manifest, `pet.${id}`, { anim: "sit", dir: "s" });
    const box = besidePet({ width: 32, height: 32, ops: [] }, pet);
    expect(box.height).toBe(48);
  });
});

describe("white snake (GAME-050)", () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const L = PET_LEGENDS.snake_white;

  it("snake_white is the snake with only the palette changed: same letter grid, same opaque pixels, each coloured by the snake_white legend", () => {
    expect(Object.keys(L)).toEqual(Object.keys(PET_LEGENDS.snake));
    expect(NAMES).toHaveLength(16);
    for (const n of NAMES) {
      const rows = keyRows(`pet.snake.${n}`);
      expect(keyRows(`pet.snake_white.${n}`), n).toEqual(rows);
      const a = buildFrame(`pet.snake.${n}`);
      const b = buildFrame(`pet.snake_white.${n}`);
      expect([b.w, b.h], n).toEqual([a.w, a.h]);
      let differs = false;
      for (let y = 0; y < a.h; y++)
        for (let x = 0; x < a.w; x++) {
          const i = (y * a.w + x) * 4;
          expect(b.data[i + 3], `${n} ${x},${y}`).toBe(a.data[i + 3]);
          if (a.data[i + 3] === 0) continue;
          const c = rows[y][x] as keyof typeof L;
          expect(hex(a.data, i), `${n} ${x},${y}`).toBe(PET_LEGENDS.snake[c]);
          expect(hex(b.data, i), `${n} ${x},${y}`).toBe(L[c]);
          if (hex(a.data, i) !== hex(b.data, i)) differs = true;
        }
      expect(differs, n).toBe(true);
    }
  });

  it("PET_LEGENDS.snake_white literal", () => {
    expect(L).toEqual({
      O: "#2a3140",
      B: "#e9ecef",
      S: "#c6ccd4",
      H: "#ffffff",
      L: "#f3e6d0",
      E: "#2a3140",
      N: "#d64a52",
      T: "#e8b8a0",
    });
  });

  it("snake_white reads white: B, H, L light, S a lighter-than-0xb0 cool grey, darker than B", () => {
    for (const c of ["B", "H"] as const)
      for (const v of rgb(L[c])) expect(v, c).toBeGreaterThanOrEqual(0xe0);
    // The cream belly #f3e6d0 (Gingerbread) has blue 0xd0, so it is held to 0xd0, not 0xe0.
    for (const v of rgb(L.L)) expect(v, "L").toBeGreaterThanOrEqual(0xd0);
    const [sr, , sb] = rgb(L.S);
    expect(sb).toBeGreaterThanOrEqual(sr);
    for (const v of rgb(L.S)) expect(v).toBeGreaterThanOrEqual(0xb0);
    const sum = (h: string) => rgb(h).reduce((a, b) => a + b, 0);
    expect(sum(L.S)).toBeLessThan(sum(L.B));
    expect(L.B).not.toBe(L.H);
    for (const c of ["B", "S", "H"] as const) expect(L[c]).not.toBe(PET_LEGENDS.snake[c]);
  });

  it("PET_BANDS.snake_white equals PET_BANDS.snake", () => {
    expect(PET_BANDS.snake_white).toEqual({
      walk: [8, 9],
      sit: [9, 10],
      sleep: [6, 6],
      walkY1: [15, 15],
    });
    expect(PET_BANDS.snake_white).toEqual(PET_BANDS.snake);
  });

  it("snake_white in the committed manifest: 16 frames, each with the size, anchor, tiles and head of its pet.snake frame", () => {
    const m = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest & {
      meta: { sources: Record<string, string> };
    };
    const count = (p: string) => Object.keys(m.frames).filter((k) => k.startsWith(p)).length;
    expect(count("pet.snake_white.")).toBe(16);
    expect(count("pet.snake.")).toBe(16);
    for (const n of NAMES) {
      const a = m.frames[`pet.snake.${n}`];
      const b = m.frames[`pet.snake_white.${n}`];
      expect([b.w, b.h, b.anchor, b.tiles, b.head], n).toEqual([
        a.w,
        a.h,
        a.anchor,
        a.tiles,
        a.head,
      ]);
      expect(m.meta.sources[`pet.snake.${n}`], n).toBe("export");
      expect(m.meta.sources[`pet.snake_white.${n}`], n).toBe("export");
    }
  });

  it("the GAME-050 sheet: buildPreview(['snake', 'snake_white']) has 2 rows on light and dark panels and equals the committed screenshot", () => {
    const sheet = buildPreview(["snake", "snake_white"]);
    expect(sheet.h).toBe(2 * (10 + 2 * (2 * 32 + 6 + (32 + 6) + 8)));
    const px = (x: number, y: number) => hex(sheet.data, (y * sheet.w + x) * 4);
    expect(px(1, 1)).toBe("#eef1f5");
    expect(px(1, sheet.h - 2)).toBe("#202a3a");
    expect(
      Buffer.compare(
        readFileSync("work/tickets/GAME-050/screenshots/snakes.png"),
        Buffer.from(encodePng(sheet)),
      ),
    ).toBe(0);
  });
});

describe("chibi girl (GAME-052, D234)", () => {
  const L = PET_LEGENDS.chibi_girl;
  const girl = PET_KEYS.filter((k) => k.startsWith("pet.chibi_girl."));

  it("PET_BANDS.chibi_girl literal", () => {
    expect(PET_BANDS.chibi_girl).toEqual({
      walk: [36, 40],
      sit: [36, 42],
      sleep: [13, 13],
      walkY1: [47, 47],
    });
  });

  it("look: light brown hair, blue eyes, pink bow, blue skirt below the blouse, brown loafers", () => {
    expect([L.H, L.Y, L.K, L.B, L.X]).toEqual([
      "#c9a27a",
      "#3b7dd4",
      "#f6a5bd",
      "#6aa3ee",
      "#a86d36",
    ]);
    const rows = keyRows("pet.chibi_girl.walk.s.0");
    const first = (c: string) => rows.findIndex((r) => r.includes(c));
    const order = ["H", "Y", "T", "M", "N", "B", "X"].map(first);
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("sit holds the notebook in both hands in s, shows it in e, hides it from behind; walk has no notebook", () => {
    const has = (k: string) => keyRows(k).join("").includes("Z");
    expect(["s", "e", "n"].map((d) => has(`pet.chibi_girl.sit.${d}`))).toEqual([true, true, false]);
    for (const k of girl.filter((k) => k.includes(".walk."))) expect(has(k), k).toBe(false);
    const hands = keyRows("pet.chibi_girl.sit.s").flatMap((r) =>
      [...r].flatMap((c, x) => (c === "P" ? [x] : [])),
    );
    expect(hands.some((x) => x < 16)).toBe(true);
    expect(hands.some((x) => x >= 16)).toBe(true);
    expect(same(buildFrame("pet.chibi_girl.sit.n"), buildFrame("pet.chibi_girl.walk.n.0"))).toBe(
      false,
    );
  });

  it("standing width 18-22 px, centred", () => {
    for (const k of girl.filter((k) => !k.endsWith(".sleep"))) {
      const [x0, x1] = bbox(buildFrame(k));
      expect(x1 - x0 + 1, k).toBeGreaterThanOrEqual(18);
      expect(x1 - x0 + 1, k).toBeLessThanOrEqual(22);
      expect(Math.abs((x0 + x1) / 2 - 15.5), k).toBeLessThanOrEqual(2);
    }
  });
});

describe("dress girl and suit boy (GAME-054, D235)", () => {
  const cells = (k: string, c: string) =>
    keyRows(k).flatMap((r, y) => [...r].flatMap((ch, x) => (ch === c ? [[x, y]] : [])));

  it("PET_BANDS literals", () => {
    const want = { walk: [36, 40], sit: [36, 42], sleep: [13, 13], walkY1: [47, 47] };
    expect(PET_BANDS.dress_girl).toEqual(want);
    expect(PET_BANDS.suit_boy).toEqual(want);
  });

  it("dress_girl look: black hair, dark brown eyes, pink dress, pink shoes; sit hides both hands except from behind", () => {
    const L = PET_LEGENDS.dress_girl;
    expect([L.H, L.Y, L.B, L.N]).toEqual(["#262b33", "#3a2a20", "#f6a5bd", "#d4577d"]);
    for (const d of ["s", "n"]) expect(cells(`pet.dress_girl.walk.${d}.0`, "P").length).toBe(4);
    expect(cells("pet.dress_girl.sit.s", "P")).toEqual([]);
    expect(cells("pet.dress_girl.sit.n", "P").every(([x]) => x > 12 && x < 19)).toBe(true);
    expect(cells("pet.dress_girl.sit.n", "P").length).toBeGreaterThan(0);
  });

  it("suit_boy look: sunglasses in s, e and sleep, not from behind; tie over the white shirt", () => {
    for (const k of ["walk.s.0", "walk.e.0", "sit.s", "sit.e", "sleep"])
      expect(cells(`pet.suit_boy.${k}`, "G").length, k).toBeGreaterThan(0);
    for (const k of ["walk.n.0", "sit.n"]) expect(cells(`pet.suit_boy.${k}`, "G"), k).toEqual([]);
    for (const c of ["A", "W", "K"])
      expect(cells("pet.suit_boy.walk.s.0", c).length, c).toBeGreaterThan(0);
  });

  it("suit_boy sit: one hand at the ear on the left, a thumbs up on the right; walking hands hang low", () => {
    const hands = cells("pet.suit_boy.sit.s", "P");
    const left = hands.filter(([x]) => x < 16);
    const right = hands.filter(([x]) => x >= 16);
    expect(Math.max(...left.map(([, y]) => y))).toBeLessThan(30);
    expect(right.length).toBeGreaterThan(0);
    expect(Math.min(...right.map(([, y]) => y))).toBeGreaterThanOrEqual(29);
    for (const [, y] of cells("pet.suit_boy.walk.s.0", "P")) expect(y).toBeGreaterThan(35);
  });

  it("walk frames are 16-22 px wide and centred", () => {
    for (const k of PET_KEYS.filter((k) => /^pet\.(dress_girl|suit_boy)\.walk\./.test(k))) {
      const [x0, x1] = bbox(buildFrame(k));
      expect(x1 - x0 + 1, k).toBeGreaterThanOrEqual(16);
      expect(x1 - x0 + 1, k).toBeLessThanOrEqual(22);
      expect(Math.abs((x0 + x1) / 2 - 15.5), k).toBeLessThanOrEqual(2);
    }
  });
});

describe("dino, bell cat and bear kid (GAME-055, D236)", () => {
  const critters = PET_KEYS.filter(isCritter);

  it("32 x 32 cells (sleep 32 x 16); 25-30 px tall, about a character", () => {
    expect(critters).toHaveLength(48);
    for (const k of critters) {
      expect(cellOf(k), k).toEqual(k.endsWith(".sleep") ? [32, 16] : [32, 32]);
      if (k.endsWith(".sleep")) continue;
      const [, , y0, y1] = bbox(buildFrame(k));
      expect(y1, k).toBe(31);
      expect(y1 - y0 + 1, k).toBeGreaterThanOrEqual(25);
      expect(y1 - y0 + 1, k).toBeLessThanOrEqual(30);
    }
  });

  it("every pixel is outlined", () => {
    for (const k of critters) {
      const rows = keyRows(k);
      rows.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (ch === "." || ch === "O") return;
          for (const n of [row[x + 1], row[x - 1], rows[y + 1]?.[x], rows[y - 1]?.[x]])
            expect(n !== undefined && n !== ".", `${k} ${x},${y} ${ch}`).toBe(true);
        }),
      );
    }
  });

  it("the 4 walk frames differ per direction; sit differs from walk 0; eyes are open in s, closed asleep, absent from behind", () => {
    for (const id of ["dino", "bell_cat", "bear_kid"]) {
      for (const d of ["s", "e", "n"]) {
        const seen = [0, 1, 2, 3].map((i) => keyRows(`pet.${id}.walk.${d}.${i}`).join("|"));
        expect(new Set(seen).size, `${id} ${d}`).toBe(4);
        expect(seen, `${id} ${d}`).not.toContain(keyRows(`pet.${id}.sit.${d}`).join("|"));
      }
      expect(keyRows(`pet.${id}.walk.s.0`).join("")).toContain("E");
      expect(keyRows(`pet.${id}.walk.n.0`).join("")).not.toMatch(/[EIMN]/);
      expect(keyRows(`pet.${id}.sleep`).join("")).toContain("U");
      expect(keyRows(`pet.${id}.sleep`).join("")).not.toContain("E");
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
