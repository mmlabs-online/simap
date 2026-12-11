import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INDEX_COLOURS, rampFor, remapRgba } from "../../src/lib/sprites/palette";
import { resolveCharacter, walkKeyFrame } from "../../src/lib/sprites/character";
import {
  CONTACT_POSES,
  composite,
  contactSheet,
  renderOps,
  sampleLooks,
} from "./contact-sheet.mjs";
import { decodePng } from "./png.mjs";
import { create, fillRect } from "./raster.mjs";
import { HAIR_STYLE_IDS } from "./metrocity.mjs";

type Img = { w: number; h: number; data: Uint8Array };
const px = (img: Img, x: number, y: number) => [
  ...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4),
];
const remap = (data: Uint8Array, hex: string) => {
  const r = rampFor(hex);
  if (r) remapRgba(data as never, INDEX_COLOURS, r);
};

/** 8 px frames: "a" = light-index pixel left, "b" = red left pixel, side by side. */
const atlas = () => {
  const img = create(16, 8);
  fillRect(img, 0, 0, 2, 2, "#e6e6e6");
  fillRect(img, 8, 0, 1, 1, "#ff0000");
  return img;
};
const frame = (x: number) => ({
  x,
  y: 0,
  w: 8,
  h: 8,
  anchor: [0, 0],
  tiles: [1, 1],
  blocks: false,
});
const manifest = (frames: Record<string, unknown>) => ({ tile: 32, frames });

describe("contact sheet", () => {
  it("renderOps draws frame ops at x - bounds.x with tint and flip, skips other op types", () => {
    const m = manifest({ a: frame(0), b: frame(8) });
    const bounds = { x: 10, y: 20, w: 12, h: 6 };
    const out = renderOps(
      atlas(),
      m,
      [
        { type: "frame", key: "a", x: 11, y: 21, tint: "#ff0000" },
        { type: "frame", key: "b", x: 14, y: 20, flip: true, tint: null },
        { type: "shadow", x: 10, y: 20 },
        { type: "frame", key: "missing", x: 10, y: 20 },
      ],
      bounds,
      { scale: 2, remap },
    );
    expect([out.w, out.h]).toEqual([24, 12]);
    // "a" tinted: its 2x2 block starts at (1, 1) -> scaled (2, 2); the flipped "b" pixel lands at x 4 + 7 = 11 -> 22.
    expect(px(out, 2, 2)).not.toEqual(px(out, 0, 0));
    expect(px(out, 22, 0)).toEqual([255, 0, 0, 255]);
    expect(px(out, 8, 0)).toEqual(px(out, 0, 0));
  });

  it("composite places a tinted op remapped by rampFor, a flipped op mirrored, at dx/dy + headroom, scaled x4", () => {
    const m = manifest({ a: frame(0), b: frame(8) });
    const out = composite(
      atlas(),
      m,
      [
        { key: "a", dx: 1, dy: 2, flip: false, tint: "#ff0000" },
        { key: "b", dx: 20, dy: 0, flip: true, tint: null },
        { key: "missing", dx: 0, dy: 0, flip: false, tint: null },
      ],
      { remap },
    );
    expect([out.w, out.h]).toEqual([128, 192]);
    const ramp = rampFor("#ff0000")!;
    expect(px(out, 4, (2 + 16) * 4)).toEqual([...ramp[0], 255]);
    expect(px(out, 3, (2 + 16) * 4)[3]).toBe(0);
    // b flipped: its red pixel moves from column 0 to column 7 of the box.
    expect(px(out, (20 + 7) * 4, 16 * 4)).toEqual([255, 0, 0, 255]);
    expect(px(out, 20 * 4, 16 * 4)[3]).toBe(0);
  });

  it("composite of resolveCharacter ops for a fixture look equals the hand-composited expectation", () => {
    const m = manifest({ "avatar.body.stand.s": frame(0) });
    const look = {
      skin: "#ff0000",
      hair: "#000000",
      style: 1,
      top: null,
      pants: null,
      face: null,
      headwear: null,
      hand: null,
    };
    const { ops } = resolveCharacter(look, { anim: "stand", dir: "s", frame: 0 }, m as never);
    expect(ops).toHaveLength(1);
    const got = composite(atlas(), m, ops, { remap });
    const expected = create(32, 48);
    const f = atlas();
    const cut = { w: 8, h: 8, data: new Uint8Array(8 * 8 * 4) };
    for (let y = 0; y < 8; y++) cut.data.set(f.data.subarray(y * 16 * 4, y * 16 * 4 + 32), y * 32);
    remap(cut.data, "#ff0000");
    for (let y = 0; y < 8; y++)
      expected.data.set(
        cut.data.subarray(y * 32, y * 32 + 32),
        ((y + ops[0].dy + 16) * 32 + ops[0].dx) * 4,
      );
    const scaled = composite(expected, manifest({ e: { x: 0, y: 0, w: 32, h: 48 } }), [
      { key: "e", dx: 0, dy: -16, flip: false, tint: null },
    ]);
    expect([...got.data]).toEqual([...scaled.data]);
  });

  it("sampleLooks finds every hair style (HAIR_STYLE_IDS) from the committed manifest keys, and top/face/headwear items from a fixture manifest", () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, "../../public/sprites/office.json"), "utf8"),
    );
    expect(
      sampleLooks(committed)
        .filter((l) => l.name.startsWith("hair"))
        .map((l) => l.look.style),
    ).toEqual(HAIR_STYLE_IDS);
    const looks = sampleLooks(
      manifest({
        "avatar.hair.2.s": {},
        "avatar.top.polo.stand.s": {},
        "avatar.face.glasses.s": {},
        "avatar.headwear.cap.s": {},
        "avatar.pants.jeans.stand.s": {},
      }),
    );
    expect(looks.map((l) => l.name)).toEqual([
      "hair2",
      "top-polo",
      "top-polo-b",
      "face-glasses",
      "face-glasses-b",
      "hat-cap",
    ]);
    expect(looks[1].look.top.item).toBe("polo");
    expect(looks[2].look.top.item).toBe("polo");
    expect(looks[2].look.skin).not.toBe(looks[1].look.skin);
    expect(looks[3].look.face).toBe("glasses");
    expect(looks[5].look.headwear).toEqual({ item: "cap", hairMode: "full" });
    expect(looks[0].look.pants).toEqual({ item: null, colour: expect.any(String) });
  });

  it("a headwear id in items uses its hairMode and gets one look per other hair style when not full; ids not in items keep full", () => {
    const m = manifest({
      "avatar.hair.1.s": {},
      "avatar.hair.2.s": {},
      "avatar.hair.3.s": {},
      "avatar.headwear.brim.s": {},
      "avatar.headwear.cap.s": {},
    });
    const looks = sampleLooks(m, [{ id: "brim", slot: "headwear", hairMode: "trim" }]);
    expect(looks.map((l) => l.name)).toEqual([
      "hair1",
      "hair2",
      "hair3",
      "hat-brim",
      "hat-brim-h2",
      "hat-brim-h3",
      "hat-cap",
    ]);
    expect(looks[3].look.headwear).toEqual({ item: "brim", hairMode: "trim" });
    expect(looks[4].look.style).toBe(2);
    expect(looks[5].look.style).toBe(3);
    expect(looks[6].look.headwear).toEqual({ item: "cap", hairMode: "full" });
  });

  it("contactSheet with looks prefixes draws only matching looks; scale sets the cell size", () => {
    const m = manifest({
      "avatar.body.stand.s": frame(0),
      "avatar.hair.1.s": frame(0),
      "avatar.top.polo.stand.s": frame(0),
    });
    const o = {
      atlas: atlas(),
      manifest: m,
      resolve: resolveCharacter as never,
      walkKeyFrame: walkKeyFrame as never,
      remap,
    };
    // 3 looks (hair1, top-polo, top-polo-b); the prefix keeps the two top looks
    expect(contactSheet(o).h).toBe(16 + 3 * 4 * 192);
    expect(contactSheet({ ...o, looks: ["top-"] }).h).toBe(16 + 2 * 4 * 192);
    expect(contactSheet({ ...o, looks: ["top-", "hair"] }).h).toBe(16 + 3 * 4 * 192);
    const small = contactSheet({ ...o, looks: ["hair"], scale: 1 });
    expect(small.w).toBe(194 + 12 * 32);
    expect(small.h).toBe(16 + 4 * 48);
  });

  it("contactSheet size = 12 pose columns x (looks x 4 directions) rows at 4x with label strips; walk poses use walkKeyFrame", () => {
    const m = manifest({ "avatar.body.stand.s": frame(0), "avatar.hair.1.s": frame(0) });
    const seen: number[] = [];
    const sheet = contactSheet({
      atlas: atlas(),
      manifest: m,
      resolve: resolveCharacter as never,
      walkKeyFrame: (mm: unknown, d: string, f: number) => (
        seen.push(f),
        walkKeyFrame(mm as never, d as never, f)
      ),
      remap,
    });
    expect(CONTACT_POSES).toHaveLength(12);
    expect(sheet.w).toBe(194 + 12 * 128);
    expect(sheet.h).toBe(16 + 1 * 4 * 192);
    expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]);
  });

  // Spawns node and renders the whole committed atlas: about 6-7 s on CI, over the 5 s default.
  it("CLI renders the committed atlas into --out", () => {
    const out = join(mkdtempSync(join(tmpdir(), "contact-")), "c.png");
    const r = spawnSync(
      process.execPath,
      [
        "--experimental-strip-types",
        "--disable-warning=ExperimentalWarning",
        "scripts/sprites/contact-sheet.mjs",
        "--out",
        out,
      ],
      { cwd: join(__dirname, "../.."), encoding: "utf8" },
    );
    expect(r.status, r.stderr).toBe(0);
    expect(decodePng(readFileSync(out)).w).toBeGreaterThan(0);
    expect(existsSync(out)).toBe(true);
  }, 30_000);
});
