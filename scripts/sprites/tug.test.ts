import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TUG_POSES, TUG_POSE_SIZE, TUG_ROPE_ROWS } from "../../src/lib/sprites/tug";
import { decodePng } from "./png.mjs";
import {
  OUTLINE,
  POSES,
  POSE_SIZE,
  ROPE_ROWS,
  SHEET_COLS,
  buildSheet,
  drawMachine,
  drawPose,
} from "./tug.mjs";

const SPEC = readFileSync("docs/art/style-guide.md", "utf8");
const palette = new Set(
  SPEC.slice(SPEC.indexOf("## 3. Palette"), SPEC.indexOf("## 4. Drawing rules")).match(
    /#[0-9a-f]{6}/g,
  ),
);

type Img = { w: number; h: number; data: Uint8Array };
const hex = (img: Img, x: number, y: number) => {
  const p = (y * img.w + x) * 4;
  return "#" + [0, 1, 2].map((i) => img.data[p + i]!.toString(16).padStart(2, "0")).join("");
};
const opaque = (img: Img, x: number, y: number) =>
  x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[(y * img.w + x) * 4 + 3] !== 0;
const columns = (img: Img, x: number) => [...Array(img.h).keys()].filter((y) => opaque(img, x, y));

const OPPONENTS = Object.keys(POSES);
const frames = OPPONENTS.flatMap((o) =>
  POSES[o]!.map((pose) => ({ name: `${o} ${pose}`, img: drawPose(o, pose) as Img })),
);
const MACHINES = [null, ...OPPONENTS].map((o) => ({
  name: o ?? "free",
  img: drawMachine(o) as Img,
}));
const all = [...frames, ...MACHINES];

/** Smallest number of pixels whose alpha differs, over horizontal shifts of -3 to 3. */
const differing = (a: Img, b: Img) =>
  Math.min(
    ...[-3, -2, -1, 0, 1, 2, 3].map((dx) => {
      let n = 0;
      for (let y = 0; y < a.h; y++) {
        for (let x = -3; x < a.w + 3; x++) if (opaque(a, x, y) !== opaque(b, x + dx, y)) n++;
      }
      return n;
    }),
  );

describe("tug opponents and machine art", () => {
  it("exact frame list, frame size and rope rows as in the library; unused cells are empty", () => {
    expect(Object.entries(POSES)).toEqual(Object.entries(TUG_POSES));
    expect(POSE_SIZE).toBe(TUG_POSE_SIZE);
    expect([...ROPE_ROWS]).toEqual([...TUG_ROPE_ROWS]);
    expect(frames).toHaveLength(29);
    const sheet = buildSheet() as Img;
    expect([sheet.w, sheet.h]).toEqual([SHEET_COLS * 64, 5 * 64]);
    OPPONENTS.forEach((o, row) => {
      for (let x = POSES[o]!.length * 64; x < sheet.w; x++) {
        for (let y = row * 64; y < (row + 1) * 64; y++) expect(opaque(sheet, x, y)).toBe(false);
      }
    });
  });

  it("every pixel is a style guide section 3 colour; alpha is 0 or 255", () => {
    for (const { name, img } of all) {
      const bad = new Set<string>();
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const a = img.data[(y * img.w + x) * 4 + 3]!;
          if (a !== 0 && a !== 255) bad.add(`alpha ${a}`);
          else if (a && !palette.has(hex(img, x, y))) bad.add(hex(img, x, y));
        }
      }
      expect([...bad], name).toEqual([]);
    }
  });

  it("the silhouette edge is the outline colour, except the rope at the left edge", () => {
    for (const { name, img } of all) {
      const bad: string[] = [];
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          if (!opaque(img, x, y) || hex(img, x, y) === OUTLINE) continue;
          const rope =
            x === 0 && y > ROPE_ROWS[0] && y < ROPE_ROWS[1] && img.w === 64 && img.h === 64;
          const edge = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => !opaque(img, x + dx!, y + dy!));
          if (edge && !rope) bad.push(`${x},${y}`);
        }
      }
      expect(bad, name).toEqual([]);
    }
  });

  it("every pose stands on row 61, the rope leaves the left edge at the rope rows, column 63 is empty", () => {
    const [top, bottom] = ROPE_ROWS;
    const rope = Array.from({ length: bottom - top + 1 }, (_, i) => top + i);
    for (const { name, img } of frames) {
      const low = [...Array(img.h).keys()].filter((y) =>
        [...Array(img.w).keys()].some((x) => opaque(img, x, y)),
      );
      expect(low.at(-1), name).toBe(61);
      expect(columns(img, 0), name).toEqual(rope);
      expect(columns(img, 63), name).toEqual([]);
    }
  });

  it("pull.0 heights grow with the ladder", () => {
    const bands: Record<string, [number, number]> = {
      cat: [36, 42],
      monkey: [38, 44],
      buffalo: [42, 50],
      elephant: [48, 56],
      dragon: [48, 58],
    };
    for (const o of OPPONENTS) {
      const img = drawPose(o, "pull.0") as Img;
      // Without the rope, which is left of everything else at its own rows.
      const rows = [...Array(img.h).keys()].filter((y) =>
        [...Array(img.w).keys()].some(
          (x) => opaque(img, x, y) && !(y >= ROPE_ROWS[0] && y <= ROPE_ROWS[1]),
        ),
      );
      const height = rows.at(-1)! - rows[0]! + 1;
      expect(height, o).toBeGreaterThanOrEqual(bands[o]![0]);
      expect(height, o).toBeLessThanOrEqual(bands[o]![1]);
    }
  });

  it("warnings differ in silhouette from the pulls and from each other", () => {
    for (const o of OPPONENTS) {
      const pulls = ["pull.0", "pull.1"].map((p) => drawPose(o, p) as Img);
      const breathing = differing(pulls[0]!, pulls[1]!);
      const warnings = POSES[o]!.filter((p) => p.startsWith("warn."));
      warnings.forEach((w, i) => {
        const img = drawPose(o, w) as Img;
        const painted = img.data.filter((v, j) => j % 4 === 3 && v !== 0).length;
        for (const other of [
          ...pulls,
          ...warnings.slice(i + 1).map((p) => drawPose(o, p) as Img),
        ]) {
          const d = differing(img, other);
          expect(d, `${o} ${w}`).toBeGreaterThanOrEqual(painted * 0.1);
          expect(d, `${o} ${w}`).toBeGreaterThan(breathing);
        }
      });
    }
  });

  it("machine frames: 64 x 48, bottom row painted; only the lamp and the screen differ", () => {
    for (const { name, img } of MACHINES) {
      expect([img.w, img.h], name).toEqual([64, 48]);
      expect(
        [...Array(64).keys()].some((x) => opaque(img, x, 47)),
        name,
      ).toBe(true);
    }
    // The lamp area above the cabinet top, and the screen.
    const lamp = (x: number, y: number) => y <= 5 && x >= 12 && x <= 28;
    const screen = (x: number, y: number) => x >= 9 && x <= 32 && y >= 12 && y <= 29;
    const [free, ...busy] = MACHINES.map((m) => m.img);
    const screens = new Set<string>();
    for (const img of busy) {
      let shape = 0;
      let outside = 0;
      let face = "";
      for (let y = 0; y < 48; y++) {
        for (let x = 0; x < 64; x++) {
          if (opaque(img, x, y) !== opaque(free!, x, y)) shape++;
          if (screen(x, y)) face += hex(img, x, y);
          else if (!lamp(x, y) && hex(img, x, y) !== hex(free!, x, y)) outside++;
        }
      }
      expect(shape).toBeGreaterThan(0);
      expect(outside).toBe(0);
      screens.add(face);
    }
    expect(screens.size).toBe(5);
  });

  it("the committed sheet and export PNGs equal the generator", () => {
    const read = (path: string) => decodePng(readFileSync(path));
    expect([...read("public/sprites/tug.png").data]).toEqual([...(buildSheet() as Img).data]);
    for (const o of [null, ...OPPONENTS]) {
      const key = o ? `machine.tug.on.${o}` : "machine.tug";
      expect([...read(`assets/art/export/${key}.png`).data], key).toEqual([
        ...(drawMachine(o) as Img).data,
      ]);
    }
  });
});
