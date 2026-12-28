// Wardrobe art (GAME-016) on the committed atlas: key completeness, resolution, trim hair against the caps, colours,
// glasses and generator drift. The art itself is judged by Ming (D138).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  resolveCharacter,
  walkKeyFrame,
  type CharacterLook,
  type CharacterOp,
  type Pose,
} from "@/lib/sprites/character";
import { REGISTRY } from "@/lib/sprites/registry";
import type { SpriteManifest } from "@/lib/sprites/types";
import { BUNDLED_ITEMS, itemKeyPrefix, itemKeys, type BundledItem } from "@/lib/sprites/wardrobe";
import { AO_DAI, AO_DAI_PANTS, HEADPIECES } from "./ao-dai.mjs";
import {
  BLINK_GRIDS,
  DIRS,
  DIR_COLUMNS,
  HAIR_STYLE_IDS,
  HEAD_BOX,
  STAND_SRC,
} from "./metrocity.mjs";
import { INDEX } from "./palette.mjs";
import { decodePng } from "./png.mjs";
import { crop, flipX } from "./raster.mjs";
import {
  FACE_PALETTE,
  GLASSES,
  HATS,
  HAT_DIRS,
  ITEM_COLOURS,
  OUTFITS,
  TRIM_CUT,
  TRIM_GRIDS,
  WARDROBE_KEYS,
  deriveSpecs,
  spriteMapEntries,
} from "./wardrobe.mjs";

const manifest = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest;
const atlas = decodePng(readFileSync("public/sprites/office.png"));
const spriteMap = JSON.parse(readFileSync("assets/art/sprite-map.json", "utf8"));
type Img = { w: number; h: number; data: Uint8Array };
const cut = (key: string): Img => {
  const f = manifest.frames[key];
  return crop(atlas, f.x, f.y, f.w, f.h);
};
const hex = (img: Img, p: number) =>
  `#${[0, 1, 2].map((k) => img.data[p + k].toString(16).padStart(2, "0")).join("")}`;
/** Colours (hex) of the opaque pixels of a frame. */
const coloursOf = (key: string) => {
  const img = cut(key);
  const out = new Set<string>();
  for (let p = 0; p < img.data.length; p += 4) if (img.data[p + 3] > 0) out.add(hex(img, p));
  return out;
};
/** Opaque pixels of an op in cell coordinates, as "x,y". */
const pixelsOf = (op: CharacterOp) => {
  let img = cut(op.key);
  if (op.flip) img = flipX(img);
  const out = new Set<string>();
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3] > 0) out.add(`${op.dx + x},${op.dy + y}`);
  return out;
};
const xy = (s: string) => s.split(",").map(Number) as [number, number];
/** Topmost opaque row per column, and the overall top row. */
const tops = (pixels: Set<string>) => {
  const col = new Map<number, number>();
  let overall = Infinity;
  for (const s of pixels) {
    const [x, y] = xy(s);
    col.set(x, Math.min(col.get(x) ?? Infinity, y));
    overall = Math.min(overall, y);
  }
  return { col, overall };
};

const OUTLINE = "#2a3140";
const INDEX_HEX = new Set(Object.values(INDEX));
// The GAME-057 items are drawn before GAME-058 adds them to BUNDLED_ITEMS; they are tested here as if they were bundled.
const TET_ITEMS: BundledItem[] = [
  ...Object.keys(AO_DAI).map((id) => ({
    id,
    slot: "outfit" as const,
    name: id,
    recolourable: id === "ao-dai-colour",
    source: "in-house" as const,
  })),
  ...Object.keys(HEADPIECES).map((id) => ({
    id,
    slot: "headwear" as const,
    name: id,
    recolourable: false,
    hairMode: "full" as const,
    source: "in-house" as const,
  })),
];
const ITEMS: readonly BundledItem[] = [...BUNDLED_ITEMS, ...TET_ITEMS];
const PANTS_KEYS = AO_DAI_PANTS.flatMap((id) =>
  itemKeys({ id, slot: "outfit" }).map((k) => k.replace("avatar.top.", "avatar.pants.")),
);
const bySlot = (slot: string) => ITEMS.filter((i) => i.slot === slot);
const outfits = ITEMS.filter((i) => i.slot === "outfit" || i.slot === "top");
const hats = bySlot("headwear");
const trimHats = hats.filter((h) => h.hairMode === "trim");
const faces = bySlot("face");

const look = (style: number, skin = "#f1c9a5"): CharacterLook => ({
  skin,
  hair: "#2b1b12",
  style,
  top: { item: null, colour: "#3d6fb6" },
  pants: null,
  face: null,
  headwear: null,
  hand: null,
});
const withItem = (l: CharacterLook, id: string, slot: string): CharacterLook => {
  if (slot === "headwear")
    return { ...l, headwear: { item: id, hairMode: ITEMS.find((i) => i.id === id)!.hairMode! } };
  if (slot === "face") return { ...l, face: id };
  return { ...l, top: { item: id, colour: "#c0392b" } };
};
type PoseCase = { pose: Pose; suffix: string };
const poses = (d: Pose["dir"]): PoseCase[] => [
  { pose: { anim: "stand", dir: d, frame: 0 }, suffix: `stand.${d}` },
  ...[0, 1, 2, 3].map((i) => ({
    pose: { anim: "walk", dir: d, frame: walkKeyFrame(manifest, d, i) } as Pose,
    suffix: `walk.${d}.${i}`,
  })),
  { pose: { anim: "sit", dir: d, frame: 0 }, suffix: `sit.${d}` },
  { pose: { anim: "type", dir: d, frame: 0 }, suffix: `sit.${d}` },
  { pose: { anim: "type", dir: d, frame: 1 }, suffix: `type.${d}.1` },
  { pose: { anim: "trans", dir: d, frame: 0 }, suffix: `trans.${d}` },
  { pose: { anim: "sit", dir: d, frame: 0, blink: true }, suffix: `sit.${d}` },
];

describe("wardrobe metadata and generator (GAME-016)", () => {
  it("generator ids equal the BUNDLED_ITEMS and GAME-057 ids per slot", () => {
    expect([...Object.keys(OUTFITS), ...Object.keys(AO_DAI)].sort()).toEqual(
      outfits.map((i) => i.id).sort(),
    );
    expect([...Object.keys(HATS), ...Object.keys(HEADPIECES)].sort()).toEqual(
      hats.map((i) => i.id).sort(),
    );
    expect(Object.keys(GLASSES).sort()).toEqual(faces.map((i) => i.id).sort());
  });

  it("WARDROBE_KEYS = the item keys, the own trousers of ao-dai-colour and avatar.hair.<s>.trim.<d> for every style and direction", () => {
    const want = [
      ...ITEMS.flatMap(itemKeys),
      ...PANTS_KEYS,
      ...HAIR_STYLE_IDS.flatMap((s) => DIRS.map((d) => `avatar.hair.${s}.trim.${d}`)),
    ].sort();
    expect(WARDROBE_KEYS).toEqual(want);
    expect(new Set(WARDROBE_KEYS).size).toBe(WARDROBE_KEYS.length);
    // (6 outfits + 1 pair of trousers) x 32 + 4 headwear x 3 + 2 face x 4 + 7 styles x 4
    expect(WARDROBE_KEYS).toHaveLength(7 * 32 + 4 * 3 + 2 * 4 + HAIR_STYLE_IDS.length * 4);
    expect(WARDROBE_KEYS).toHaveLength(272);
  });

  it("generator output equals the committed derive files and the sprite-map wardrobe source and entries", () => {
    for (const [name, spec] of Object.entries(deriveSpecs()))
      expect(JSON.parse(readFileSync(`assets/art/derive/${name}`, "utf8")), name).toEqual(spec);
    const { source, sprites } = spriteMapEntries();
    expect(spriteMap.sources.wardrobe).toEqual(source);
    expect(Object.keys(sprites).sort()).toEqual(WARDROBE_KEYS);
    for (const [k, v] of Object.entries(sprites)) expect(spriteMap.sprites[k], k).toEqual(v);
  });

  it("every bundled item has all its keys in the committed atlas and the registry (optional, avatar layer, map source wardrobe, scale 1, at most 32x32)", () => {
    for (const key of WARDROBE_KEYS) {
      const f = manifest.frames[key];
      expect(f, key).toBeDefined();
      expect(f.w, key).toBeLessThanOrEqual(32);
      expect(f.h, key).toBeLessThanOrEqual(32);
      expect(REGISTRY[key], key).toMatchObject({ layer: "avatar", dir: null, optional: true });
      expect(spriteMap.sprites[key], key).toMatchObject({ source: "wardrobe", scale: 1 });
      expect(
        (manifest as unknown as { meta: { sources: Record<string, string> } }).meta.sources[key],
      ).toBe("map");
    }
    for (const item of ITEMS)
      for (const key of itemKeys(item)) expect(manifest.frames[key], key).toBeDefined();
  });
});

describe("wardrobe items resolve (GAME-016)", () => {
  it("every item resolves to its own frame in every pose and direction, nothing missing; a hat in w is its own e frame mirrored by its width", () => {
    for (const style of HAIR_STYLE_IDS)
      for (const skin of ["#f1c9a5", "#6b4226"])
        for (const item of ITEMS)
          for (const d of DIRS)
            for (const { pose, suffix } of poses(d)) {
              const label = `${item.id} style ${style} ${suffix} ${pose.anim}.${pose.frame}`;
              const { ops, missing } = resolveCharacter(
                withItem(look(style, skin), item.id, item.slot),
                pose,
                manifest,
              );
              expect(missing, label).toEqual([]);
              const slot =
                item.slot === "headwear" ? "headwear" : item.slot === "face" ? "face" : "top";
              const op = ops.find((o) => o.slot === slot)!;
              if (item.slot === "headwear") {
                const e = manifest.frames[`avatar.headwear.${item.id}.e`];
                if (d === "w")
                  expect(op, label).toMatchObject({
                    key: `avatar.headwear.${item.id}.e`,
                    flip: true,
                    dx: 24 - e.w,
                  });
                else
                  expect(op, label).toMatchObject({
                    key: `avatar.headwear.${item.id}.${d}`,
                    flip: false,
                    dx: 8,
                  });
              } else if (item.slot === "face") {
                expect(op, label).toMatchObject({
                  key: `${itemKeyPrefix(item)}.${d}`,
                  flip: false,
                  dx: 8,
                });
              } else {
                expect(op, label).toMatchObject({
                  key: `${itemKeyPrefix(item)}.${suffix}`,
                  flip: false,
                });
              }
              for (const o of ops)
                if (["head", "face", "hair"].includes(o.slot)) expect(o.dx, label).toBe(8);
            }
  });

  it("outfit stand and walk frames are 32x32 with the base shirt anchor; sit, type.1 and trans frames have the w/h/anchor of avatar.shirt of the same pose", () => {
    for (const item of outfits)
      for (const d of DIRS)
        for (const { suffix } of poses(d)) {
          const own = manifest.frames[`avatar.top.${item.id}.${suffix}`];
          const base = manifest.frames[`avatar.shirt.${suffix}`];
          if (!own) continue; // type.0 / blink poses reuse the sit key
          expect([own.w, own.h, own.anchor], `${item.id} ${suffix}`).toEqual([
            base.w,
            base.h,
            base.anchor,
          ]);
          if (suffix.startsWith("stand") || suffix.startsWith("walk"))
            expect([own.w, own.h], suffix).toEqual([32, 32]);
          expect(own.head, `${item.id} ${suffix} has no head`).toBeUndefined();
        }
  });
});

describe("trim hair under the caps (GAME-016)", () => {
  const trimLook = (style: number, hat: string): CharacterLook =>
    withItem(look(style), hat, "headwear");
  const hairOp = (ops: CharacterOp[]) => ops.find((o) => o.slot === "hair")!;
  const hatOp = (ops: CharacterOp[]) => ops.find((o) => o.slot === "headwear")!;

  it("both brimmed caps are trim hats", () => {
    expect(trimHats.map((h) => h.id).sort()).toEqual(["baseball-cap", "peaked-cap"]);
  });

  it("every trim-mode hat draws avatar.hair.<s>.trim.<d> for every hair style, pose and direction, below its own headwear op", () => {
    for (const hat of trimHats)
      for (const style of HAIR_STYLE_IDS)
        for (const d of DIRS)
          for (const { pose } of poses(d)) {
            const { ops, missing } = resolveCharacter(trimLook(style, hat.id), pose, manifest);
            const label = `${hat.id} ${style} ${d} ${pose.anim}`;
            expect(missing, label).toEqual([]);
            expect(hairOp(ops), label).toMatchObject({
              key: `avatar.hair.${style}.trim.${d}`,
              flip: false,
            });
            expect(ops.indexOf(hatOp(ops)), label).toBeGreaterThan(ops.indexOf(hairOp(ops)));
          }
  });

  it("no hair pokes out above a trim hat", () => {
    for (const hat of trimHats)
      for (const style of HAIR_STYLE_IDS)
        for (const d of DIRS)
          for (const { pose } of poses(d)) {
            const { ops } = resolveCharacter(trimLook(style, hat.id), pose, manifest);
            const t = tops(pixelsOf(hatOp(ops)));
            for (const s of pixelsOf(hairOp(ops))) {
              const [x, y] = xy(s);
              expect(y, `${hat.id} ${style} ${d} ${pose.anim} ${s}`).toBeGreaterThanOrEqual(
                t.col.get(x) ?? t.overall,
              );
            }
          }
  });

  it("trim clears hair only under or above the hat (no bare scalp), and adds only TRIM_GRIDS pixels", () => {
    for (const style of HAIR_STYLE_IDS)
      for (const d of DIRS) {
        const pose: Pose = { anim: "stand", dir: d, frame: 0 };
        const full = pixelsOf(hairOp(resolveCharacter(look(style), pose, manifest).ops));
        const trim = new Set<string>();
        for (const cap of trimHats) {
          const { ops } = resolveCharacter(trimLook(style, cap.id), pose, manifest);
          const t = pixelsOf(hairOp(ops));
          if (trim.size === 0) for (const s of t) trim.add(s);
          expect([...t].sort(), `trim hair is the same under every hat ${style} ${d}`).toEqual(
            [...trim].sort(),
          );
          const covered = pixelsOf(hatOp(ops));
          const ht = tops(covered);
          for (const s of full) {
            if (t.has(s)) continue;
            const [x, y] = xy(s);
            expect(
              covered.has(s) || y < (ht.col.get(x) ?? ht.overall),
              `${cap.id} ${style} ${d}: cleared pixel ${s} is neither under nor above the hat`,
            ).toBe(true);
          }
        }
        const grid = TRIM_GRIDS[style]?.[d];
        for (const s of trim) {
          if (full.has(s)) continue;
          const [x, y] = xy(s);
          expect(grid, `${style} ${d} ${s} is not full hair`).toBeDefined();
          const [gx, gy] = grid!.at;
          expect(
            x >= gx && x < gx + grid!.rows[0].length && y >= gy && y < gy + grid!.rows.length,
          ).toBe(true);
        }
      }
  });

  it("TRIM_CUT equals the per-column rule over the derived hat sheet (the lower cap top, a column without hat pixels uses the cap's overall top)", () => {
    const sheet = decodePng(readFileSync("assets/art/derived/wardrobe-headwear.png"));
    const alpha = (x: number, y: number) => sheet.data[(y * sheet.w + x) * 4 + 3] > 0;
    for (const d of DIRS) {
      const top: number[] = [];
      const perCap = Object.keys(HATS).map((_, n) => {
        const col = Array<number | null>(32).fill(null);
        let overall = Infinity;
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++) {
            const sx = d === "w" ? 32 + (31 - x) : HAT_DIRS.indexOf(d) * 32 + x;
            if (alpha(sx, n * 32 + y)) {
              col[x] ??= y;
              overall = Math.min(overall, y);
            }
          }
        return { col, overall };
      });
      for (let x = 8; x < 24; x++) top.push(Math.max(...perCap.map((c) => c.col[x] ?? c.overall)));
      const cleared = (x: number) =>
        TRIM_CUT[d].reduce(
          (n, [rx, ry, rw, rh]) => (x >= rx && x < rx + rw ? Math.max(n, ry + rh) : n),
          1,
        );
      expect(
        top.map((_, i) => cleared(8 + i)),
        d,
      ).toEqual(top);
    }
  });

  it("the mirrored e hat in w covers the columns of the source w block (peaked x5-23, baseball x5-22)", () => {
    const suit = decodePng(readFileSync("assets/art/sources/metrocity/v2/Suit.png"));
    for (const hat of trimHats) {
      const { ops } = resolveCharacter(
        trimLook(1, hat.id),
        { anim: "stand", dir: "w", frame: 0 },
        manifest,
      );
      const xs = [...pixelsOf(hatOp(ops))].map((s) => xy(s)[0]);
      const band = HATS[hat.id as keyof typeof HATS].row;
      const cell = crop(suit, DIR_COLUMNS.w * 32, band * 32, 32, 17);
      const src: number[] = [];
      for (let y = 0; y < cell.h; y++)
        for (let x = 0; x < 32; x++) if (cell.data[(y * 32 + x) * 4 + 3] > 0) src.push(x);
      expect([Math.min(...xs), Math.max(...xs)], hat.id).toEqual([
        Math.min(...src),
        Math.max(...src),
      ]);
    }
  });

  it("hat cuts are not clipped: every opaque source pixel of the hat part lies inside the rect, which starts at the head box origin", () => {
    const suit = decodePng(readFileSync("assets/art/sources/metrocity/v2/Suit.png"));
    for (const [id, h] of Object.entries(HATS))
      for (const d of HAT_DIRS) {
        const [bx, by, bw, bh] = h.box[d];
        expect([bx, by], `${id} ${d}`).toEqual([HEAD_BOX[0], HEAD_BOX[1]]);
        expect(bw).toBeGreaterThanOrEqual(HEAD_BOX[2]);
        expect(bh).toBeGreaterThanOrEqual(HEAD_BOX[3]);
        const cell = crop(suit, (DIR_COLUMNS[d] + STAND_SRC) * 32, h.row * 32, 32, 17);
        for (let y = 0; y < cell.h; y++)
          for (let x = 0; x < 32; x++)
            if (cell.data[(y * 32 + x) * 4 + 3] > 0)
              expect(x >= bx && x < bx + bw && y >= by && y < by + bh, `${id} ${d} ${x},${y}`).toBe(
                true,
              );
      }
  });
});

describe("wardrobe colours and glasses (GAME-016)", () => {
  it("recolourable outfits hold at least two index tones plus only their ITEM_COLOURS and the outline; fixed outfits, hats and glasses hold no index colour; trim frames only index colours and the outline", () => {
    for (const item of ITEMS) {
      const all = new Set<string>();
      for (const key of itemKeys(item)) for (const c of coloursOf(key)) all.add(c);
      const allowed = new Set([...ITEM_COLOURS[item.id], OUTLINE]);
      const index = [...all].filter((c) => INDEX_HEX.has(c));
      if (item.recolourable) {
        expect(index.length, item.id).toBeGreaterThanOrEqual(2);
        for (const c of all)
          expect(INDEX_HEX.has(c) || allowed.has(c), `${item.id} ${c}`).toBe(true);
      } else {
        expect(index, item.id).toEqual([]);
        for (const c of all) expect(allowed.has(c), `${item.id} ${c}`).toBe(true);
      }
    }
    for (const key of WARDROBE_KEYS.filter((k) => k.includes(".trim.")))
      for (const c of coloursOf(key))
        expect(INDEX_HEX.has(c) || c === OUTLINE, `${key} ${c}`).toBe(true);
    expect(Object.values(FACE_PALETTE).some((c) => INDEX_HEX.has(c))).toBe(false);
  });

  it("glasses: s and e frames draw on the eye rect of BLINK_GRIDS, the n frame is non-empty, w equals e mirrored", () => {
    const [hx, hy] = HEAD_BOX;
    for (const item of faces) {
      const p = itemKeyPrefix(item);
      for (const d of ["s", "e"] as const) {
        const g = BLINK_GRIDS[d]!;
        const img = cut(`${p}.${d}`);
        let near = 0;
        for (let y = 0; y < img.h; y++)
          for (let x = 0; x < img.w; x++) {
            const cx = hx + x;
            const cy = hy + y;
            const inside =
              cx >= g.at[0] - 1 &&
              cx <= g.at[0] + g.rows[0].length &&
              cy >= g.at[1] - 1 &&
              cy <= g.at[1] + g.rows.length;
            if (inside && img.data[(y * img.w + x) * 4 + 3] > 0) near++;
          }
        expect(near, `${item.id} ${d}`).toBeGreaterThan(0);
      }
      expect(coloursOf(`${p}.n`).size, `${item.id} n`).toBeGreaterThan(0);
      expect([...flipX(cut(`${p}.e`)).data], `${item.id} w`).toEqual([...cut(`${p}.w`).data]);
    }
  });
});

describe("Tết clothing (GAME-057)", () => {
  const dressed = (id: string): CharacterLook => ({
    ...withItem(look(1), id, "outfit"),
    pants: { item: id, colour: "#33415c" },
  });

  it("each áo dài covers the body from the waist to the feet in every pose and direction", () => {
    for (const id of Object.keys(AO_DAI))
      for (const d of DIRS)
        for (const { pose, suffix } of poses(d)) {
          const { ops } = resolveCharacter(dressed(id), pose, manifest);
          const worn = new Set(
            ops
              .filter((o) => o.slot === "top" || o.slot === "pants")
              .flatMap((o) => [...pixelsOf(o)]),
          );
          const body = [...pixelsOf(ops.find((o) => o.slot === "body")!)];
          const feet = Math.max(...body.map((s) => xy(s)[1]));
          const bare = body.filter((s) => xy(s)[1] > feet - 4 && !worn.has(s));
          expect(bare, `${id} ${suffix}`).toEqual([]);
        }
  });

  it("only ao-dai-colour has own trousers: index colours in the pants layer, disjoint from the tunic", () => {
    for (const id of Object.keys(AO_DAI))
      for (const d of DIRS)
        for (const { pose, suffix } of poses(d)) {
          const { ops } = resolveCharacter(dressed(id), pose, manifest);
          const pants = ops.find((o) => o.slot === "pants");
          if (!AO_DAI_PANTS.includes(id)) {
            expect(pants, `${id} ${suffix}`).toBeUndefined();
            continue;
          }
          expect(pants, `${id} ${suffix}`).toMatchObject({
            key: `avatar.pants.${id}.${suffix}`,
            tint: "#33415c",
          });
          const top = pixelsOf(ops.find((o) => o.slot === "top")!);
          for (const s of pixelsOf(pants!)) expect(top.has(s), `${id} ${suffix} ${s}`).toBe(false);
        }
    for (const k of PANTS_KEYS)
      for (const c of coloursOf(k)) expect(INDEX_HEX.has(c), `${k} ${c}`).toBe(true);
  });

  it("the headpieces keep the full hair and are drawn above it", () => {
    for (const id of Object.keys(HEADPIECES))
      for (const style of HAIR_STYLE_IDS)
        for (const d of DIRS) {
          const { ops } = resolveCharacter(
            withItem(look(style), id, "headwear"),
            { anim: "stand", dir: d, frame: 0 },
            manifest,
          );
          const hair = ops.findIndex((o) => o.slot === "hair");
          expect(ops[hair].key).not.toContain(".trim.");
          expect(ops.findIndex((o) => o.slot === "headwear")).toBeGreaterThan(hair);
        }
  });
});
