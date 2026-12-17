import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  existsSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { INDEX_COLOURS } from "../../src/lib/sprites/palette";
import { INDEX, applyStep, deriveFile, runDerive } from "./derive.mjs";
import { pack } from "./pack.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { create, fillRect } from "./raster.mjs";

type Img = { w: number; h: number; data: Uint8Array };
const px = (img: Img, x: number, y: number) => [
  ...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4),
];
const hex = (c: readonly number[]) => `#${c.map((n) => n.toString(16).padStart(2, "0")).join("")}`;

/** 6x6 fixture: left 3 columns red, right 3 columns green, row 5 blue; transparent hole at (0,0). */
const source = () => {
  const img = create(6, 6);
  fillRect(img, 0, 0, 3, 5, "#ff0000");
  fillRect(img, 3, 0, 3, 5, "#00ff00");
  fillRect(img, 0, 5, 6, 1, "#0000ff");
  img.data.fill(0, 0, 4);
  return img;
};

/** A temp repo root holding the fixture source, a registry and an empty sprite map. */
function repo(registry: Record<string, unknown> = {}, map: unknown = { sprites: {} }) {
  const root = mkdtempSync(join(tmpdir(), "derive-"));
  const put = (p: string, data: string | Uint8Array) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), data);
  };
  put("assets/src/src.png", encodePng(source()));
  put("src/lib/sprites/keys.json", JSON.stringify(registry));
  put("assets/art/sprite-map.json", JSON.stringify(map));
  return { root, put };
}
const entry = (extra = {}) => ({
  group: "avatar",
  dir: null,
  layer: "avatar",
  tiles: null,
  blocks: false,
  shadow: false,
  ...extra,
});
const sheetSpec = (cells: unknown[], size = [8, 8]) => ({
  out: { sheet: "assets/art/derived/t.png", size },
  cells,
});
const cell = (extra = {}) => ({
  at: [0, 0],
  src: "assets/src/src.png",
  rect: [0, 0, 6, 6],
  ...extra,
});
const run = (root: string, spec: unknown) => deriveFile(spec, { root, name: "t.json" });
const decode = (png?: Uint8Array) => decodePng(Buffer.from(png!));

describe("derive", () => {
  it("INDEX hex values equal palette.ts INDEX_COLOURS (light, mid, dark)", () => {
    expect([INDEX.light, INDEX.mid, INDEX.dark]).toEqual(INDEX_COLOURS.map(hex));
  });

  it('crop: a cell copies rect [x,y,w,h] of a 6x6 fixture to "at" in the out sheet', () => {
    const { root } = repo();
    const r = run(root, sheetSpec([cell({ at: [2, 1], rect: [2, 1, 3, 2] })]));
    expect(r.errors).toEqual([]);
    const img = decode(r.png);
    expect([img.w, img.h]).toEqual([8, 8]);
    expect(px(img, 2, 1)).toEqual([255, 0, 0, 255]);
    expect(px(img, 3, 1)).toEqual([0, 255, 0, 255]);
    expect(px(img, 4, 2)).toEqual([0, 255, 0, 255]);
    expect(px(img, 1, 1)[3]).toBe(0);
    expect(px(img, 2, 3)[3]).toBe(0);
  });

  it("clear and keepRects mask by rect", () => {
    const a = source();
    applyStep(a, { clear: [0, 0, 3, 6] }, 0);
    expect(px(a, 1, 1)[3]).toBe(0);
    expect(px(a, 4, 1)).toEqual([0, 255, 0, 255]);
    const b = source();
    applyStep(
      b,
      {
        keepRects: [
          [3, 0, 1, 1],
          [0, 5, 1, 1],
        ],
      },
      0,
    );
    expect(px(b, 3, 0)).toEqual([0, 255, 0, 255]);
    expect(px(b, 0, 5)).toEqual([0, 0, 255, 255]);
    expect(px(b, 4, 0)[3]).toBe(0);
    expect(px(b, 1, 1)[3]).toBe(0);
  });

  it("dropColours and keepColours mask by colour set (alpha ignored for matching, transparent pixels untouched)", () => {
    const a = source();
    a.data.set([255, 0, 0, 100], (1 * 6 + 1) * 4);
    applyStep(a, { dropColours: ["#ff0000"] }, 0);
    expect(px(a, 1, 1)[3]).toBe(0);
    expect(px(a, 4, 1)).toEqual([0, 255, 0, 255]);
    expect(px(a, 0, 0)).toEqual([0, 0, 0, 0]);
    const b = source();
    applyStep(b, { keepColours: ["#00ff00"] }, 0);
    expect(px(b, 1, 1)[3]).toBe(0);
    expect(px(b, 0, 5)[3]).toBe(0);
    expect(px(b, 4, 1)).toEqual([0, 255, 0, 255]);
  });

  it("map turns source colours into light/mid/dark or a #rrggbb, keeps alpha; strict reports each unmapped opaque colour with the cell index; non-strict keeps them", () => {
    const a = source();
    a.data.set([255, 0, 0, 100], (1 * 6 + 1) * 4);
    applyStep(a, { map: { "#ff0000": "light", "#00ff00": "#202020" } }, 0);
    expect(px(a, 1, 1)).toEqual([0xe6, 0xe6, 0xe6, 100]);
    expect(px(a, 1, 2)).toEqual([0xe6, 0xe6, 0xe6, 255]);
    expect(px(a, 4, 1)).toEqual([0x20, 0x20, 0x20, 255]);
    expect(px(a, 0, 5)).toEqual([0, 0, 255, 255]);
    expect(px(a, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(() => applyStep(source(), { map: { "#ff0000": "mid" }, strict: true }, 7)).toThrow(
      /cell 7: unmapped colours #0000ff, #00ff00/,
    );
  });

  it("shift cuts the rect and pastes it dx/dy lower (cut-and-lower sit); the vacated pixels are transparent", () => {
    const img = source();
    applyStep(img, { shift: { rect: [3, 0, 3, 2], dx: 0, dy: 3 } }, 0);
    expect(px(img, 3, 0)[3]).toBe(0);
    expect(px(img, 4, 1)[3]).toBe(0);
    expect(px(img, 3, 3)).toEqual([0, 255, 0, 255]);
    expect(px(img, 5, 4)).toEqual([0, 255, 0, 255]);
  });

  it("mirror flips the cell horizontally, twice is identity, rejects a non-true value", () => {
    const img = source();
    const before = img.data.slice();
    applyStep(img, { mirror: true }, 0);
    expect(px(img, img.w - 1 - 1, 1)).toEqual(
      Array.from(before.subarray((1 * img.w + 1) * 4, (1 * img.w + 1) * 4 + 4)),
    );
    applyStep(img, { mirror: true }, 0);
    expect(Array.from(img.data)).toEqual(Array.from(before));
    expect(() => applyStep(img, { mirror: false }, 0)).toThrow(/mirror/);
  });

  it("paint: `.` keeps, `-` clears, letters write palette colours (index names and #rrggbb) with alpha 255, at the given offset", () => {
    const img = source();
    applyStep(
      img,
      {
        paint: {
          at: [2, 1],
          rows: [".ol-", "..d."],
          palette: { o: "#2a3140", l: "light", d: "dark" },
        },
      },
      0,
    );
    expect(px(img, 2, 1)).toEqual([255, 0, 0, 255]);
    expect(px(img, 3, 1)).toEqual([0x2a, 0x31, 0x40, 255]);
    expect(hex(px(img, 4, 1).slice(0, 3))).toBe(INDEX.light);
    expect(px(img, 4, 1)[3]).toBe(255);
    expect(px(img, 5, 1)[3]).toBe(0);
    expect(hex(px(img, 4, 2).slice(0, 3))).toBe(INDEX.dark);
    expect(px(img, 3, 2)).toEqual([0, 255, 0, 255]);
  });

  it("paint errors: unknown letter (cell/row/column named), ragged rows, grid outside the cell, bad palette value, palette key `.`/`-` or longer than one char", () => {
    const run = (paint: unknown) => () => applyStep(source(), { paint }, 4);
    const ok = { o: "#2a3140" };
    expect(run({ at: [0, 0], rows: ["o.", ".x"], palette: ok })).toThrow(
      'paint: unknown letter "x" at row 1, column 1',
    );
    expect(run({ at: [0, 0], rows: ["o.", "."], palette: ok })).toThrow(/equal-length/);
    expect(run({ at: [0, 0], rows: [], palette: ok })).toThrow(/equal-length/);
    expect(run({ at: [5, 5], rows: ["o."], palette: ok })).toThrow(/outside the cell/);
    expect(run({ at: [0, 0], rows: ["o"], palette: { o: "red" } })).toThrow(/bad palette value/);
    expect(run({ at: [0, 0], rows: ["o"], palette: { ".": "#000000" } })).toThrow(/palette key/);
    expect(run({ at: [0, 0], rows: ["o"], palette: { "-": "#000000" } })).toThrow(/palette key/);
    expect(run({ at: [0, 0], rows: ["o"], palette: { oo: "#000000" } })).toThrow(/palette key/);
    expect(run({ at: [0.5, 0], rows: ["o"], palette: ok })).toThrow(/bad "at"/);
  });

  it("paint after map is not checked by strict map (index colours pass)", () => {
    const img = source();
    applyStep(
      img,
      { map: { "#ff0000": "light", "#00ff00": "mid", "#0000ff": "dark" }, strict: true },
      0,
    );
    applyStep(img, { paint: { at: [0, 0], rows: ["o"], palette: { o: "#2a3140" } } }, 0);
    expect(px(img, 0, 0)).toEqual([0x2a, 0x31, 0x40, 255]);
  });

  it("errors: bad input is reported and nothing is written when any error exists", () => {
    const { root, put } = repo();
    const bad = (spec: unknown, re: RegExp) =>
      expect(run(root, spec).errors.join("\n")).toMatch(re);
    bad(sheetSpec([cell({ rect: [0, 0, 6.5, 6] })]), /bad rect/);
    bad(sheetSpec([cell({ rect: [3, 3, 6, 6] })]), /outside the source/);
    bad(
      sheetSpec([cell({ steps: [{ shift: { rect: [0, 0, 3, 3], dx: 4, dy: 0 } }] })]),
      /target outside/,
    );
    bad(sheetSpec([cell({ steps: [{ nope: 1 }] })]), /unknown step/);
    bad(sheetSpec([cell({ steps: [{ map: { "#zzzzzz": "light" } }] })]), /bad entry/);
    bad(sheetSpec([cell({ src: "assets/src/none.png" })]), /missing source/);
    bad(sheetSpec([cell({ src: "../outside.png" })]), /bad src/);
    bad(sheetSpec([cell(), cell({ at: [3, 3] })]), /overlaps/);
    bad(sheetSpec([cell()], [4, 4]), /outside out.size/);
    bad(
      { ...sheetSpec([cell()]), out: { sheet: "assets/art/export/x.png", size: [8, 8] } },
      /under assets\/art\/derived/,
    );
    put("assets/art/derive/a.json", JSON.stringify(sheetSpec([cell()])));
    put("assets/art/derive/b.json", JSON.stringify(sheetSpec([cell({ rect: [0, 0, 7, 6] })])));
    const r = runDerive({ root });
    expect(r.ok).toBe(false);
    expect(existsSync(join(root, "assets/art/derived/t.png"))).toBe(false);
  });

  it("export output: unknown registry key, key also in sprite-map, canvas bigger than 32x32 for an avatar key are errors", () => {
    const { root } = repo(
      { "avatar.shirt.stand.s": entry(), "avatar.body.front": entry() },
      { sprites: { "avatar.body.front": {} } },
    );
    const ex = (k: string, rect = [0, 0, 6, 6]) =>
      run(root, { out: { export: k }, cells: [{ src: "assets/src/src.png", rect }] });
    expect(ex("avatar.nope").errors.join()).toMatch(/unknown registry key/);
    expect(ex("avatar.body.front").errors.join()).toMatch(/sprite-map key/);
    expect(ex("avatar.shirt.stand.s", [0, 0, 6, 6]).errors).toEqual([]);
    const big = repo({ "avatar.shirt.stand.s": entry() });
    big.put("assets/src/big.png", encodePng(create(40, 40)));
    const r = run(big.root, {
      out: { export: "avatar.shirt.stand.s" },
      cells: [{ src: "assets/src/big.png", rect: [0, 0, 40, 40] }],
    });
    expect(r.errors.join()).toMatch(/at most 32x32/);
  });

  it('a derived sheet cut by a sprite-map "derived" source is packed as source "map", with index-colour pixels and head = [dx*scale, dy*scale]', () => {
    const registry = { "avatar.body.front": entry() };
    const map = {
      sources: { derived: { files: { body: "assets/art/derived/t.png" }, tile: 32 } },
      sprites: {
        "avatar.body.front": {
          source: "derived",
          sheet: "body",
          rect: [0, 0, 6, 6],
          tiles: [1, 1],
          scale: 2,
          head: [1, 2],
        },
      },
    };
    const { root, put } = repo(registry, map);
    put(
      "assets/art/derive/t.json",
      JSON.stringify(
        sheetSpec([
          cell({ steps: [{ map: { "#ff0000": "light", "#00ff00": "dark", "#0000ff": "mid" } }] }),
        ]),
      ),
    );
    const d = runDerive({ root });
    expect(d).toMatchObject({ ok: true, written: ["assets/art/derived/t.png"] });
    const outDir = join(root, "out");
    const p = pack({ root, outDir, registry: registry as never });
    expect(p.errors).toEqual([]);
    expect(p.sources["avatar.body.front"]).toBe("map");
    const m = JSON.parse(readFileSync(join(outDir, "office.json"), "utf8"));
    expect(m.frames["avatar.body.front"].head).toEqual([2, 4]);
    const atlas = decodePng(readFileSync(join(outDir, "office.png")));
    const f = m.frames["avatar.body.front"];
    expect(px(atlas, f.x + 2, f.y + 2)).toEqual([0xe6, 0xe6, 0xe6, 255]);
    expect(px(atlas, f.x + 10, f.y + 2)).toEqual([0x8f, 0x8f, 0x8f, 255]);
  });

  it('an export output ("avatar.shirt.stand.s") is packed as source "export" with a bottom-centred anchor', () => {
    const registry = { "avatar.shirt.stand.s": entry() };
    const { root, put } = repo(registry);
    put(
      "assets/art/derive/e.json",
      JSON.stringify({
        out: { export: "avatar.shirt.stand.s" },
        cells: [{ src: "assets/src/src.png", rect: [0, 0, 6, 6] }],
      }),
    );
    expect(runDerive({ root })).toMatchObject({
      ok: true,
      written: ["assets/art/export/avatar.shirt.stand.s.png"],
    });
    const outDir = join(root, "out");
    const p = pack({ root, outDir, registry: registry as never });
    expect(p.sources["avatar.shirt.stand.s"]).toBe("export");
    const m = JSON.parse(readFileSync(join(outDir, "office.json"), "utf8"));
    expect(m.frames["avatar.shirt.stand.s"].anchor).toEqual([13, 26]);
  });

  it("runDerive processes assets/art/derive/*.json in name order; output is byte-stable across two runs; an empty folder is ok with 0 files", () => {
    const { root, put } = repo();
    expect(runDerive({ root })).toEqual({ ok: true, errors: [], written: [] });
    put(
      "assets/art/derive/b.json",
      JSON.stringify({
        ...sheetSpec([cell()]),
        out: { sheet: "assets/art/derived/b.png", size: [8, 8] },
      }),
    );
    put(
      "assets/art/derive/a.json",
      JSON.stringify({
        ...sheetSpec([cell()]),
        out: { sheet: "assets/art/derived/a.png", size: [8, 8] },
      }),
    );
    const one = runDerive({ root });
    expect(one.written).toEqual(["assets/art/derived/a.png", "assets/art/derived/b.png"]);
    const bytes = readFileSync(join(root, "assets/art/derived/a.png"));
    runDerive({ root });
    expect(readFileSync(join(root, "assets/art/derived/a.png")).equals(bytes)).toBe(true);
  });

  it("committed derived sheets equal a fresh derive", () => {
    const sheets = new Map();
    for (const f of readdirSync("assets/art/derive").filter((n) => n.endsWith(".json"))) {
      const spec = JSON.parse(readFileSync(join("assets/art/derive", f), "utf8"));
      const r = deriveFile(spec, { root: process.cwd(), name: f, sheets });
      expect(r.errors, f).toEqual([]);
      expect(Buffer.from(r.png!).equals(readFileSync(r.path!)), f).toBe(true);
    }
  });
});
