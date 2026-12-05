// Heads, blink and hair styles (GAME-007) on the committed atlas. The art itself is judged by Ming (D138).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { avatarFor } from "@/lib/sprites/avatar";
import { resolveCharacter, type CharacterLook, type Pose } from "@/lib/sprites/character";
import { derivedChoice, isPixelLook } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";
import {
  BLINK_GRIDS,
  DIRS,
  DIR_COLUMNS,
  HAIR_ROWS,
  HAIR_STYLE_IDS,
  HEAD_BOX,
  SOURCES,
  STAND_SRC,
} from "./metrocity.mjs";
import { decodePng } from "./png.mjs";
import { crop } from "./raster.mjs";

const manifest = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest;
const atlas = decodePng(readFileSync("public/sprites/office.png"));
type Img = { w: number; h: number; data: Uint8Array };
const cut = (key: string): Img => {
  const f = manifest.frames[key];
  return crop(atlas, f.x, f.y, f.w, f.h);
};
const px = (img: Img, x: number, y: number) =>
  [...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)].join(",");
const WHITE = "255,255,255,255";

const look = (style: number): CharacterLook => ({
  skin: "#f6d0b1",
  hair: "#3b2a20",
  style,
  top: { item: null, colour: "#3d6fb6" },
  pants: null,
  face: null,
  headwear: null,
  hand: null,
});
const poses = (d: Pose["dir"]): Pose[] => [
  { anim: "stand", dir: d, frame: 0 },
  ...[0, 1, 2, 3].map((frame): Pose => ({ anim: "walk", dir: d, frame })),
  { anim: "sit", dir: d, frame: 0 },
  { anim: "type", dir: d, frame: 1 },
];

describe("hair styles and blink (GAME-007)", () => {
  it("there are at least 6 hair styles, ids 1..N", () => {
    expect(HAIR_STYLE_IDS.length).toBeGreaterThanOrEqual(6);
    expect(HAIR_STYLE_IDS).toEqual(HAIR_STYLE_IDS.map((_, i) => i + 1));
  });

  it("every hair style resolves its own avatar.hair.<s>.<d> for stand, walk.0..3, sit and type.1 in all 4 directions, unflipped, nothing missing", () => {
    for (const s of HAIR_STYLE_IDS)
      for (const d of DIRS)
        for (const pose of poses(d)) {
          const { ops, missing } = resolveCharacter(look(s), pose, manifest);
          const label = `${s} ${d} ${pose.anim}.${pose.frame}`;
          expect(missing, label).toEqual([]);
          const hair = ops.find((o) => o.slot === "hair");
          expect(hair?.key, label).toBe(`avatar.hair.${s}.${d}`);
          expect(hair?.flip, label).toBe(false);
        }
  });

  it("with pose.blink the head resolves to avatar.head.blink.<d> in all 4 directions (sit, type, stand), unflipped", () => {
    for (const d of DIRS)
      for (const pose of [poses(d)[0], poses(d)[5], poses(d)[6]]) {
        const { ops } = resolveCharacter(look(1), { ...pose, blink: true }, manifest);
        const head = ops.find((o) => o.slot === "head");
        expect(head?.key, `${d} ${pose.anim}`).toBe(`avatar.head.blink.${d}`);
        expect(head?.flip).toBe(false);
        const open = resolveCharacter(look(1), pose, manifest).ops.find((o) => o.slot === "head");
        expect(open?.key).toBe(`avatar.head.${d}`);
      }
  });

  it("blink.s/e/w: same w/h/anchor as head.<d>, no #ffffff pixel, head.<d> has eye white, every differing pixel lies inside the BLINK_GRIDS[d] rect", () => {
    for (const d of ["s", "e", "w"] as const) {
      const head = manifest.frames[`avatar.head.${d}`];
      const blink = manifest.frames[`avatar.head.blink.${d}`];
      expect([blink.w, blink.h, blink.anchor], d).toEqual([head.w, head.h, head.anchor]);
      const a = cut(`avatar.head.${d}`);
      const b = cut(`avatar.head.blink.${d}`);
      const grid = BLINK_GRIDS[d]!;
      const [gx, gy] = grid.at;
      // Frame pixel (x, y) is head-cell pixel (x + HEAD_BOX x, y + HEAD_BOX y).
      const inGrid = (x: number, y: number) => {
        const cx = x + HEAD_BOX[0];
        const cy = y + HEAD_BOX[1];
        return cx >= gx && cx < gx + grid.rows[0].length && cy >= gy && cy < gy + grid.rows.length;
      };
      let white = 0;
      let blinkWhite = 0;
      let diff = 0;
      for (let y = 0; y < a.h; y++)
        for (let x = 0; x < a.w; x++) {
          if (px(a, x, y) === WHITE) white++;
          if (px(b, x, y) === WHITE) blinkWhite++;
          if (px(a, x, y) !== px(b, x, y)) {
            diff++;
            expect(inGrid(x, y), `${d} ${x},${y}`).toBe(true);
          }
        }
      expect(white, `${d} head has eye white`).toBeGreaterThan(0);
      expect(blinkWhite, `${d} blink has none`).toBe(0);
      expect(diff, `${d} differs`).toBeGreaterThan(0);
    }
  });

  it("blink.n is pixel-identical to head.n", () => {
    const a = manifest.frames["avatar.head.n"];
    const b = manifest.frames["avatar.head.blink.n"];
    expect([b.w, b.h, b.anchor]).toEqual([a.w, a.h, a.anchor]);
    expect([...cut("avatar.head.blink.n").data]).toEqual([...cut("avatar.head.n").data]);
  });

  it("stored styles 1-3 are unchanged: avatarFor over 200 subs and derivedChoice stay in 1..3, isPixelLook rejects style 4, and styles 1-3 resolve to avatar.hair.<1..3>.<d>", () => {
    for (let i = 0; i < 200; i++) {
      expect([1, 2, 3]).toContain(avatarFor(`sub-${i}`).style);
      expect([1, 2, 3]).toContain(derivedChoice(`sub-${i}`).style);
    }
    const base = { skin: 0, hair: 0, shirt: 0 };
    expect(isPixelLook({ ...base, style: 3 })).toBe(true);
    expect(isPixelLook({ ...base, style: 4 })).toBe(false);
    for (const s of [1, 2, 3])
      for (const d of DIRS) {
        const hair = resolveCharacter(look(s), poses(d)[0], manifest).ops.find(
          (o) => o.slot === "hair",
        );
        expect(hair?.key).toBe(`avatar.hair.${s}.${d}`);
      }
  });

  const hairs = readFileSync(SOURCES.hair);
  const hairSheet = decodePng(hairs);

  it("new hair styles fit the head box: at most 4 opaque source pixels of a style >= 4 lie outside HEAD_BOX (clipped, recorded), and the derived frame has >= 2 index tones", () => {
    const [bx, by, bw, bh] = HEAD_BOX;
    for (const s of HAIR_STYLE_IDS.filter((i) => i > 3))
      for (const d of DIRS) {
        const cell = crop(
          hairSheet,
          (DIR_COLUMNS[d] + STAND_SRC) * 32,
          HAIR_ROWS[s as keyof typeof HAIR_ROWS] * 32,
          32,
          32,
        );
        let outside = 0;
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++)
            if (
              cell.data[(y * 32 + x) * 4 + 3] > 0 &&
              (x < bx || x >= bx + bw || y < by || y >= by + bh)
            )
              outside++;
        expect(outside, `${s}.${d}`).toBeLessThanOrEqual(4);
        const tones = new Set<string>();
        const f = cut(`avatar.hair.${s}.${d}`);
        for (let i = 0; i < f.w * f.h; i++)
          if (f.data[i * 4 + 3] > 0) tones.add(px(f, i % f.w, Math.floor(i / f.w)));
        expect(tones.size, `${s}.${d} tones`).toBeGreaterThanOrEqual(2);
      }
  });

  it("hair styles are distinct: the s alpha masks of every pair of styles differ in >= 10 pixels", () => {
    const mask = (s: number) => {
      const f = cut(`avatar.hair.${s}.s`);
      return Array.from({ length: f.w * f.h }, (_, i) => f.data[i * 4 + 3] > 0);
    };
    for (const a of HAIR_STYLE_IDS)
      for (const b of HAIR_STYLE_IDS.filter((i) => i > a)) {
        const ma = mask(a);
        const mb = mask(b);
        const n = ma.filter((v, i) => v !== mb[i]).length;
        expect(n, `${a} vs ${b}`).toBeGreaterThanOrEqual(10);
      }
  });
});
