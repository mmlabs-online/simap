// Seated frames (GAME-006): alignment against the Standard chair and desk (A5) and the review composite
// `.cache/sprites/seated.png` (git-ignored; rewritten on every run). The art itself is judged by Ming (D132).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  characterOps,
  fromAvatarLook,
  resolveCharacter,
  toFrameOps,
} from "@/lib/sprites/character";
import { buildDrawList, type DrawOp } from "@/lib/sprites/placement";
import { INDEX_COLOURS, rampFor, remapRgba } from "@/lib/sprites/palette";
import { resolveLook } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";
import { renderOps } from "./contact-sheet.mjs";
import { CHAIR_SEAT, DIRS, HEAD_BOX, SEAT_ROW, SIT_DROP, SIT_DX } from "./metrocity.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { blit, create, crop } from "./raster.mjs";

const manifest = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest;
const atlas = decodePng(readFileSync("public/sprites/office.png"));
const look = fromAvatarLook(resolveLook(null, "seated-review"));
const remap = (data: Uint8Array, hex: string) => {
  const ramp = rampFor(hex);
  if (ramp) remapRgba(data as never, INDEX_COLOURS, ramp);
};
type Img = { w: number; h: number; data: Uint8Array };

const cut = (key: string): Img => {
  const f = manifest.frames[key];
  return crop(atlas, f.x, f.y, f.w, f.h);
};
const opaque = (img: Img, x: number, y: number) =>
  x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[(y * img.w + x) * 4 + 3] > 0;

/** Body + shirt (+ head at body.head when `withHead`) composed on a 32x32 canvas. */
const figure = (dir: string, name: string, withHead = false) => {
  const out = create(32, 32);
  const body = manifest.frames[`avatar.body.${name}`];
  blit(out, cut(`avatar.body.${name}`), 0, 0);
  blit(out, cut(`avatar.shirt.${name}`), 0, 0);
  if (withHead)
    blit(
      out,
      cut(`avatar.head.${dir}`),
      body.anchor[0] + body.head![0],
      body.anchor[1] + body.head![1],
    );
  return out;
};
const rowsOf = (img: Img) => {
  const rows: number[] = [];
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) if (opaque(img, x, y)) rows.push(y);
  return rows;
};
const same = (a: Img, b: Img, x: number, y: number) =>
  [0, 1, 2, 3].every((i) => a.data[(y * 32 + x) * 4 + i] === b.data[(y * 32 + x) * 4 + i]);

/** The chair frame of direction `d` as tile-relative opaque test. */
const chair = (d: string) => {
  const f = manifest.frames[`chair.office.${d}`];
  const img = cut(`chair.office.${d}`);
  return { at: (x: number, y: number) => opaque(img, x - f.anchor[0], y - f.anchor[1]), f, img };
};

describe("seated frames", () => {
  it("resolveCharacter with the committed manifest draws own sit.<d> / type.<d>.1 keys for body and shirt in every direction, unflipped, with nothing missing", () => {
    for (const d of DIRS)
      for (const [anim, frame, suffix] of [
        ["sit", 0, `sit.${d}`],
        ["type", 1, `type.${d}.1`],
      ] as const) {
        const r = resolveCharacter(look, { anim, dir: d, frame }, manifest);
        expect(r.missing, suffix).toEqual([]);
        for (const l of ["body", "shirt"]) {
          const op = r.ops.find((o) => o.key === `avatar.${l}.${suffix}`);
          expect(op, `${l} ${suffix}`).toBeDefined();
          expect(op!.flip).toBe(false);
        }
      }
  });

  it("the seated figure is SIT_DROP px lower than stand (head anchor and top opaque row of body+head)", () => {
    for (const d of DIRS) {
      const stand = manifest.frames[`avatar.body.stand.${d}`];
      const sit = manifest.frames[`avatar.body.sit.${d}`];
      expect(sit.head, d).toEqual([stand.head![0] + SIT_DX[d], stand.head![1] + SIT_DROP]);
      const top = (name: string) => Math.min(...rowsOf(figure(d, name, true)));
      expect(top(`sit.${d}`) - top(`stand.${d}`), d).toBe(SIT_DROP);
    }
  });

  it("sit hips rest on the Standard chair: seat mass solid at the centre column, hips below the seat top, over the chair columns", () => {
    for (const d of DIRS) {
      const c = chair(d);
      const [top, bottom] = CHAIR_SEAT[d];
      for (let y = top; y <= bottom; y++) expect(c.at(16, y), `${d} chair row ${y}`).toBe(true);
      const body = cut(`avatar.body.sit.${d}`);
      const sitRows = rowsOf(body);
      expect(sitRows, `${d} hips row`).toContain(SEAT_ROW[d]);
      // The hips sit at or below the seat top and inside the chair's own vertical extent.
      let chairBottom = 0;
      for (let y = top; y < 40; y++) for (let x = -1; x < 33; x++) if (c.at(x, y)) chairBottom = y;
      expect(SEAT_ROW[d]).toBeGreaterThanOrEqual(top);
      expect(SEAT_ROW[d]).toBeLessThanOrEqual(chairBottom + 3);
      // Horizontally the figure is centred on the chair (within 2 px).
      const xs: number[] = [];
      const fig = figure(d, `sit.${d}`);
      for (let x = 0; x < 32; x++) if (opaque(fig, x, SEAT_ROW[d])) xs.push(x);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      expect(Math.abs(mid - 15.5), `${d} centre`).toBeLessThanOrEqual(2);
    }
  });

  it("e/w feet reach below the seat and stay inside the cell", () => {
    for (const d of ["e", "w"]) {
      const lowest = Math.max(...rowsOf(figure(d, `sit.${d}`)));
      expect(lowest, d).toBeGreaterThan(CHAIR_SEAT[d as "e" | "w"][1]);
      expect(lowest, d).toBeLessThanOrEqual(31);
    }
  });

  it("type.1 differs from sit only in a few arm pixels; head anchor equal", () => {
    const [, by, , bh] = HEAD_BOX;
    for (const d of DIRS) {
      const a = figure(d, `sit.${d}`);
      const b = figure(d, `type.${d}.1`);
      let diff = 0;
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++)
          if (!same(a, b, x, y)) {
            diff++;
            expect(y, `${d} diff row`).toBeGreaterThanOrEqual(by + SIT_DROP + bh);
          }
      expect(diff, d).toBeGreaterThanOrEqual(2);
      expect(diff, d).toBeLessThanOrEqual(8);
      expect(manifest.frames[`avatar.body.type.${d}.1`].head).toEqual(
        manifest.frames[`avatar.body.sit.${d}`].head,
      );
    }
  });

  it("Standard desk+chair and chair-only seats in 4 rotations: no unknown keys; s with desk draws the character before the desk; review composite written", () => {
    const rooms = (rotation: number, chairOnly: boolean) =>
      buildDrawList(
        {
          w: 6,
          h: 6,
          floors: [],
          fixtures: [],
          seats: [
            {
              id: "s1",
              sprite: chairOnly ? "chair.office" : "desk.single",
              x: 2,
              y: 2,
              rotation: rotation as 0,
              code: "A1",
            },
          ],
        },
        { s1: { state: "occupied", avatarSeed: "seated-review", name: null, look: null } },
        manifest,
        {},
        undefined,
        chairOnly
          ? { shapes: { s1: { mode: "chair", deskKey: null, chairKey: "chair.office" } } }
          : {},
      );
    /** The same room with the character swapped to the type.1 pose, in the same draw position. */
    const typing = (ops: DrawOp[], dir: string) => {
      const isAvatar = (o: DrawOp) => o.type === "frame" && o.key.startsWith("avatar.");
      const shadow = ops.find((o) => o.type === "frame" && o.key === "avatar.shadow")!;
      const at = ops.findIndex(isAvatar);
      const type = toFrameOps(
        characterOps(look, { anim: "type", dir: dir as "s", frame: 1 }, manifest),
        shadow.x,
        shadow.y,
      );
      return [...ops.slice(0, at), ...type, ...ops.slice(at).filter((o) => !isAvatar(o))];
    };
    const bounds = { x: 32, y: 0, w: 128, h: 160 };
    const variants: { ops: DrawOp[] }[][] = [[], [], []];
    for (const rotation of [0, 90, 180, 270]) {
      const dir = { 0: "n", 90: "w", 180: "s", 270: "e" }[rotation]!;
      const desk = rooms(rotation, false);
      const only = rooms(rotation, true);
      expect(desk.unknown, `${rotation} desk`).toEqual([]);
      expect(only.unknown, `${rotation} chair`).toEqual([]);
      const keys = (l: { ops: DrawOp[] }) =>
        l.ops.flatMap((o) => (o.type === "frame" ? [o.key] : []));
      expect(keys(desk)).toContain(`avatar.body.sit.${dir}`);
      if (dir === "s") {
        const k = keys(desk);
        expect(k.indexOf("avatar.body.sit.s")).toBeLessThan(
          k.findIndex((x) => x.startsWith("desk.single")),
        );
      }
      variants[0].push(desk);
      variants[1].push({ ops: typing(desk.ops, dir) });
      variants[2].push(only);
    }
    const draw = (scale: number) =>
      variants.map((row) =>
        row.map((l) => renderOps(atlas, manifest, l.ops, bounds, { scale, remap }) as Img),
      );
    const sheet = (scale: number) => {
      const rows = draw(scale);
      const w = rows[0].reduce((a, i) => a + i.w, 0);
      const out = create(w, rows.length * rows[0][0].h);
      rows.forEach((row, r) => {
        let x = 0;
        for (const img of row) {
          blit(out, img, x, r * img.h);
          x += img.w;
        }
      });
      return out;
    };
    const parts = [sheet(4), sheet(2), sheet(1)];
    const out = create(
      parts[0].w,
      parts.reduce((a, p) => a + p.h, 0),
    );
    let y = 0;
    for (const p of parts) {
      blit(out, p, 0, y);
      y += p.h;
    }
    mkdirSync(".cache/sprites", { recursive: true });
    writeFileSync(".cache/sprites/seated.png", encodePng(out));
  });
});
