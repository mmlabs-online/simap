import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FRAME_KEYS, REGISTRY } from "../../src/lib/sprites/registry";
import { validateSpriteManifest } from "../../src/lib/validate/sprite-manifest";
import { exportAnchor, mapAnchor, pack, selfCheck, shelfPack } from "./pack.mjs";
import { HAIR_STYLE_IDS } from "./metrocity.mjs";
import { decodePng, encodePng, readPngSize } from "./png.mjs";
import { crop, create, fillRect } from "./raster.mjs";

const SHEET = "assets/art/sources/t/sheet.png";

function solid(w: number, h: number, hex: string) {
  const img = create(w, h);
  fillRect(img, 0, 0, w, h, hex);
  return encodePng(img);
}

function write(root: string, rel: string, data: Buffer | string) {
  const path = join(root, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, data);
}

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "sprites-"));
}

/** A map with one cut: sofa (2x1) from a 4x4 sheet at scale 2, plus whiteboard from a sheet that does not exist. */
function writeMap(root: string) {
  write(
    root,
    "assets/art/sprite-map.json",
    JSON.stringify({
      sources: { t: { files: { s: SHEET, gone: "assets/art/sources/t/gone.png" } } },
      sprites: {
        sofa: {
          source: "t",
          sheet: "s",
          rect: [0, 0, 4, 4],
          scale: 2,
          tiles: [2, 1],
          anchor: [1, 3],
        },
        whiteboard: { source: "t", sheet: "gone", rect: [0, 0, 4, 4], scale: 1, tiles: [2, 1] },
      },
    }),
  );
}

const readManifest = (dir: string) => JSON.parse(readFileSync(join(dir, "office.json"), "utf8"));

describe("sprite packer", () => {
  it("anchor conversion", () => {
    expect(mapAnchor([2, 21], 1)).toEqual([-2, -21]);
    expect(mapAnchor([1, 3], 2)).toEqual([-2, -6]);
    expect(mapAnchor(undefined, 1)).toEqual([0, 0]);
  });

  it("export anchor from canvas size", () => {
    const two = REGISTRY["desk.single.s"];
    expect(exportAnchor(two, 64, 32)).toEqual({ anchor: [0, 0] });
    expect(exportAnchor(two, 64, 48)).toEqual({ anchor: [0, -16] });
    expect(exportAnchor(two, 64, 40)).toHaveProperty("error");
    expect(exportAnchor(REGISTRY["prop.mug"], 10, 12)).toEqual({ anchor: [11, 20] });
    // SIM-250: a key with `headroom` accepts exactly footprint + headroom.
    const tree = REGISTRY["decor.xmas.tree"];
    expect(exportAnchor(tree, 64, 128)).toEqual({ anchor: [0, -64] });
    expect(exportAnchor(tree, 64, 80)).toHaveProperty("error");
    expect(exportAnchor(tree, 64, 64)).toHaveProperty("error");
  });

  it("priority export > map > placeholder", () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    write(root, "assets/art/export/sofa.png", solid(64, 32, "#00ff00"));
    write(root, "assets/art/export/plant.small.png", solid(32, 48, "#00ff00"));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.errors).toEqual([]);
    expect(r.sources.sofa).toBe("export");
    expect(r.sources["plant.small"]).toBe("export");
    expect(r.sources.whiteboard).toBe("placeholder");
    expect(r.warnings).toHaveLength(1);
    expect(readManifest(out).frames["plant.small"].anchor).toEqual([0, -16]);
    // Without the export file the map wins and the anchor comes from the map.
    const root2 = tempRoot();
    writeMap(root2);
    write(root2, SHEET, solid(4, 4, "#ff0000"));
    const r2 = pack({ root: root2, outDir: join(root2, "out") });
    expect(r2.sources.sofa).toBe("map");
    const f = readManifest(join(root2, "out")).frames.sofa;
    expect(f.anchor).toEqual([-2, -6]);
    expect([f.w, f.h]).toEqual([8, 8]);
  });

  it("applies recolour-map.json to map frames only", () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    write(root, "assets/art/export/plant.small.png", solid(32, 48, "#ff0000"));
    write(root, "assets/art/recolour-map.json", JSON.stringify({ t: { "#ff0000": "#2a3140" } }));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.errors).toEqual([]);
    const atlas = decodePng(readFileSync(join(out, "office.png")));
    const m = readManifest(out).frames;
    expect([...crop(atlas, m.sofa.x, m.sofa.y, 1, 1).data]).toEqual([0x2a, 0x31, 0x40, 255]);
    expect([...crop(atlas, m["plant.small"].x, m["plant.small"].y, 1, 1).data]).toEqual([
      255, 0, 0, 255,
    ]);
  });

  it("fails on a map colour missing from recolour-map.json", () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    write(root, "assets/art/recolour-map.json", JSON.stringify({ t: {} }));
    const r = pack({ root, outDir: join(root, "out") });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain('recolour "sofa": unmapped #ff0000');
  });

  it("an export PNG for an avatar walk key replaces its placeholder", () => {
    const root = tempRoot();
    write(root, "assets/art/export/avatar.body.walk.e.0.png", solid(32, 32, "#e6e6e6"));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.errors).toEqual([]);
    expect(r.sources["avatar.body.walk.e.0"]).toBe("export");
    expect(r.sources["avatar.body.walk.e.1"]).toBe("placeholder");
    expect(readManifest(out).frames["avatar.body.walk.e.0"].anchor).toEqual([0, 0]);
  });

  it("packs a 16 px second source at scale 2 next to a scale-1 source, both as map", () => {
    const root = tempRoot();
    const a = "assets/art/sources/imersa/s.png";
    const b = "assets/art/sources/cc0/s.png";
    write(
      root,
      "assets/art/sprite-map.json",
      JSON.stringify({
        sources: { imersa: { files: { s: a } }, cc0: { files: { s: b }, tile: 16 } },
        sprites: {
          sofa: { source: "imersa", sheet: "s", rect: [0, 0, 64, 32], scale: 1, tiles: [2, 1] },
          "table.coffee": {
            source: "cc0",
            sheet: "s",
            rect: [0, 0, 26, 16],
            anchor: [-3, 0],
            scale: 2,
            tiles: [2, 1],
          },
        },
      }),
    );
    write(root, a, solid(64, 32, "#00ff00"));
    write(root, b, solid(26, 16, "#ff8800"));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.errors).toEqual([]);
    expect(r.sources.sofa).toBe("map");
    expect(r.sources["table.coffee"]).toBe("map");
    const frames = readManifest(out).frames;
    expect([frames.sofa.w, frames.sofa.h]).toEqual([64, 32]);
    expect([frames["table.coffee"].w, frames["table.coffee"].h]).toEqual([52, 32]);
    expect(frames["table.coffee"].anchor).toEqual([6, 0]);
  });

  it("packs placeholders only when sheets are missing", () => {
    const root = tempRoot();
    mkdirSync(join(root, "assets/art"), { recursive: true });
    copyFileSync("assets/art/sprite-map.json", join(root, "assets/art/sprite-map.json"));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.ok).toBe(true);
    expect(r.warnings).toHaveLength(23); // 18 + the four wardrobe-* sheets (GAME-016) + metrocity-wave (SIM-090.2)
    const png = readFileSync(join(out, "office.png"));
    const manifest = readManifest(out);
    const v = validateSpriteManifest(manifest, readPngSize(png));
    expect(v.ok ? [] : v.errors).toEqual([]);
    expect(Object.keys(manifest.frames).sort()).toEqual(
      FRAME_KEYS.filter((k) => !REGISTRY[k].variantOf && !REGISTRY[k].artOf),
    );
    expect(manifest.frames["chair.public.s"]).toBeUndefined(); // artOf keys without art get no frame (GAME-026)
    expect(new Set(Object.values(manifest.meta.sources))).toEqual(new Set(["placeholder"]));
  });

  it("rejects unknown export key", () => {
    const root = tempRoot();
    write(root, "assets/art/export/desk.bogus.png", solid(32, 32, "#ffffff"));
    write(root, "assets/art/export/.gitkeep", "");
    const r = pack({ root, outDir: join(root, "out") });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain('unknown key "desk.bogus"');
  });

  it("rejects wrong export canvas size", () => {
    const root = tempRoot();
    write(root, "assets/art/export/sofa.png", solid(64, 40, "#ffffff"));
    const r = pack({ root, outDir: join(root, "out") });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain("sofa.png: canvas 64x40");
  });

  it("fails on an undecodable sheet", () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, "not a png");
    const r = pack({ root, outDir: join(root, "out") });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain(SHEET);
  });

  it("shelf packer leaves a 1 px gap and no overlaps", () => {
    const frames = Array.from({ length: 40 }, (_, i) => ({
      key: `k${i}`,
      w: 10 + (i % 7) * 9,
      h: 8 + (i % 5) * 6,
    }));
    const { pos, w, h } = shelfPack(frames, 100);
    const boxes = frames.map((f) => ({ ...pos[f.key], w: f.w, h: f.h }));
    for (const b of boxes) {
      expect(b.x + b.w).toBeLessThanOrEqual(w);
      expect(b.y + b.h).toBeLessThanOrEqual(h);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        // Expanding one box by 1 px on every side must still not touch the other.
        const apart =
          a.x + a.w + 1 <= b.x ||
          b.x + b.w + 1 <= a.x ||
          a.y + a.h + 1 <= b.y ||
          b.y + b.h + 1 <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it("output is byte-stable", () => {
    const root = tempRoot();
    const a = join(root, "a");
    const b = join(root, "b");
    expect(pack({ root, outDir: a }).ok).toBe(true);
    expect(pack({ root, outDir: b }).ok).toBe(true);
    for (const f of ["office.png", "office.json"]) {
      expect(readFileSync(join(a, f)).equals(readFileSync(join(b, f)))).toBe(true);
    }
    expect(decodePng(readFileSync(join(a, "office.png"))).w).toBe(1024);
  });

  it('overwrite guard refuses to turn "map" sources into "placeholder" without --force; --no-map bypasses it', () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    const out = join(root, "out");
    expect(pack({ root, outDir: out }).sources.sofa).toBe("map");
    // The sheet disappears: sofa would fall back to a placeholder.
    write(root, SHEET, solid(4, 4, "#ff0000"));
    writeMap(root);
    const gone = JSON.parse(readFileSync(join(root, "assets/art/sprite-map.json"), "utf8"));
    gone.sources.t.files.s = "assets/art/sources/t/missing.png";
    write(root, "assets/art/sprite-map.json", JSON.stringify(gone));
    const refused = pack({ root, outDir: out });
    expect(refused.ok).toBe(false);
    expect(refused.errors.join("\n")).toContain("--force");
    expect(readManifest(out).meta.sources.sofa).toBe("map");
    expect(pack({ root, outDir: out, force: true }).ok).toBe(true);
    expect(readManifest(out).meta.sources.sofa).toBe("placeholder");
    // --no-map on a fresh map build is allowed.
    const root2 = tempRoot();
    writeMap(root2);
    write(root2, SHEET, solid(4, 4, "#ff0000"));
    const out2 = join(root2, "out");
    pack({ root: root2, outDir: out2 });
    expect(pack({ root: root2, outDir: out2, useMap: false }).ok).toBe(true);
  });

  it("a sprite-map head is scaled by m.scale and written on the frame; frames without head have no head field", () => {
    const root = tempRoot();
    write(
      root,
      "assets/art/sprite-map.json",
      JSON.stringify({
        sources: { t: { files: { s: SHEET } } },
        sprites: {
          "avatar.body.front": {
            source: "t",
            sheet: "s",
            rect: [0, 0, 4, 4],
            scale: 2,
            tiles: [1, 1],
            head: [1, -2],
          },
          "avatar.body.back": {
            source: "t",
            sheet: "s",
            rect: [0, 0, 4, 4],
            scale: 2,
            tiles: [1, 1],
          },
        },
      }),
    );
    write(root, SHEET, solid(4, 4, "#ff0000"));
    const out = join(root, "out");
    const r = pack({ root, outDir: out });
    expect(r.errors).toEqual([]);
    const frames = readManifest(out).frames;
    expect(frames["avatar.body.front"].head).toEqual([2, -4]);
    expect("head" in frames["avatar.body.back"]).toBe(false);
  });

  it("placeholders for the new optional keys equal the legacy pixels", () => {
    const root = tempRoot();
    const out = join(root, "out");
    expect(pack({ root, outDir: out, useMap: false }).ok).toBe(true);
    const atlas = decodePng(readFileSync(join(out, "office.png")));
    const frames = readManifest(out).frames;
    const px = (key: string) => {
      const f = frames[key];
      return crop(atlas, f.x, f.y, f.w, f.h);
    };
    const same = (a: string, b: string) => expect(px(a), `${a} = ${b}`).toEqual(px(b));
    for (const l of ["body", "shirt"]) {
      same(`avatar.${l}.sit.s`, `avatar.${l}.front`);
      same(`avatar.${l}.sit.n`, `avatar.${l}.back`);
      same(`avatar.${l}.sit.e`, `avatar.${l}.walk.e.0`);
      for (const d of "nes") same(`avatar.${l}.stand.${d}`, `avatar.${l}.walk.${d}.0`);
      same(`avatar.${l}.stand.w`, `avatar.${l}.walk.w.0`);
      same(`avatar.${l}.sit.w`, `avatar.${l}.walk.w.0`);
      for (const d of "nesw") same(`avatar.${l}.type.${d}.1`, `avatar.${l}.sit.${d}`);
      for (const d of "nesw") {
        same(`avatar.${l}.walk.${d}.2`, `avatar.${l}.walk.${d}.0`);
        same(`avatar.${l}.walk.${d}.3`, `avatar.${l}.walk.${d}.1`);
      }
    }
    for (const d of "nesw") {
      const f = frames[`avatar.head.${d}`];
      expect(
        px(`avatar.head.${d}`).data.every((v: number) => v === 0),
        `head.${d}`,
      ).toBe(true);
      expect(f.w * f.h).toBeGreaterThan(0);
    }
    expect(px("avatar.shadow").data.every((v: number) => v === 0)).toBe(true);
    for (const d of "nesw") {
      const f = frames[`avatar.head.blink.${d}`];
      expect(
        px(`avatar.head.blink.${d}`).data.every((v: number) => v === 0),
        `head.blink.${d}`,
      ).toBe(true);
      expect(f.w * f.h).toBeGreaterThan(0);
    }
    for (const s of HAIR_STYLE_IDS.filter((i) => i > 3))
      for (const d of "nesw")
        expect(frames[`avatar.hair.${s}.${d}`], `hair.${s}.${d}`).toBeDefined();
    for (const s of [1, 2, 3]) {
      same(`avatar.hair.${s}.s`, `avatar.hair.${s}.front`);
      same(`avatar.hair.${s}.n`, `avatar.hair.${s}.back`);
      same(`avatar.hair.${s}.e`, `avatar.hair.${s}.walk.e.0`);
      same(`avatar.hair.${s}.w`, `avatar.hair.${s}.walk.w.0`);
    }
  });
});

describe("pack --keep-atlas", () => {
  const GONE = "assets/art/sources/t/gone.png";
  /** A root with both sheets and a pack of it in <root>/old. */
  function oldPack() {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    write(root, GONE, solid(4, 4, "#00ff00"));
    const old = join(root, "old");
    expect(pack({ root, outDir: old }).ok).toBe(true);
    return { root, old };
  }
  const frame = (dir: string, key: string) => {
    const m = readManifest(dir);
    const f = m.frames[key];
    return {
      f,
      source: m.meta.sources[key],
      px: crop(decodePng(readFileSync(join(dir, "office.png"))), f.x, f.y, f.w, f.h),
    };
  };

  it("keepAtlas: a map frame whose sheet is missing is cropped from the old atlas byte for byte, with anchor and head, after the layout shifts", () => {
    const { root, old } = oldPack();
    const oldMap = JSON.parse(readFileSync(join(root, "assets/art/sprite-map.json"), "utf8"));
    oldMap.sprites.whiteboard.anchor = [1, 2];
    oldMap.sprites["avatar.body.walk.e.0"] = {
      source: "t",
      sheet: "gone",
      rect: [0, 0, 4, 4],
      scale: 1,
      tiles: [1, 1],
      head: [2, 3],
    };
    write(root, "assets/art/sprite-map.json", JSON.stringify(oldMap));
    expect(pack({ root, outDir: old }).ok).toBe(true);
    const before = frame(old, "whiteboard");
    const beforeBody = frame(old, "avatar.body.walk.e.0");
    rmSync(join(root, GONE));
    oldMap.sprites.sofa.scale = 4; // a taller frame: every position moves
    write(root, "assets/art/sprite-map.json", JSON.stringify(oldMap));
    // A recolour that would reject the kept colour is present and must not be applied to kept frames.
    write(root, "assets/art/recolour-map.json", JSON.stringify({ t: { "#ff0000": "#2a3140" } }));
    const out = join(root, "out");
    const r = pack({ root, outDir: out, keepAtlas: old });
    expect(r.errors).toEqual([]);
    const after = frame(out, "whiteboard");
    expect([after.f.x, after.f.y]).not.toEqual([before.f.x, before.f.y]);
    expect(after.px).toEqual(before.px);
    expect(after.f.anchor).toEqual([-1, -2]);
    expect(after.source).toBe("map");
    const body = frame(out, "avatar.body.walk.e.0");
    expect(body.px).toEqual(beforeBody.px);
    expect(body.f.head).toEqual([2, 3]);
    expect(r.warnings.join("\n")).toContain("kept 2 map frames");
  });

  it("keepAtlas keeps only old map frames: an old placeholder stays a placeholder, an undecodable sheet is still an error", () => {
    const root = tempRoot();
    writeMap(root);
    write(root, SHEET, solid(4, 4, "#ff0000"));
    const old = join(root, "old");
    expect(pack({ root, outDir: old }).ok).toBe(true);
    expect(frame(old, "whiteboard").source).toBe("placeholder");
    const r = pack({ root, outDir: join(root, "out"), keepAtlas: old });
    expect(r.sources.whiteboard).toBe("placeholder");
    expect(r.sources.sofa).toBe("map");
    write(root, SHEET, "not a png");
    const bad = pack({ root, outDir: join(root, "out2"), keepAtlas: old });
    expect(bad.ok).toBe(false);
  });

  it("keepAtlas fails when the old office.png or office.json is missing", () => {
    const { root, old } = oldPack();
    rmSync(join(old, "office.png"));
    const r = pack({ root, outDir: join(root, "out"), keepAtlas: old });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain("keep-atlas");
  });

  it("without keepAtlas a missing sheet still trips the overwrite guard", () => {
    const { root, old } = oldPack();
    rmSync(join(root, GONE));
    const r = pack({ root, outDir: old });
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain("refusing to overwrite");
  });

  describe("ambient frames (GAME-009)", () => {
    const entry = (extra: Record<string, unknown> = {}) => ({
      group: "prop",
      dir: null,
      layer: "furniture",
      tiles: null,
      blocks: false,
      shadow: false,
      ...extra,
    });
    const variant = (of: string) => entry({ optional: true, variantOf: of });
    const anim = (a: string) => ({
      mode: "over",
      frames: [`${a}.0`, `${a}.1`],
      ms: 250,
      offset: [1, -2],
    });
    const registry = () => ({
      "prop.mug": entry({ anim: anim("fx.a"), states: { on: "prop.mug.on" } }),
      "fx.a.0": variant("prop.mug"),
      "fx.a.1": variant("prop.mug"),
      "prop.mug.on": variant("prop.mug"),
      "prop.papers": entry({ anim: anim("fx.b"), states: { on: "prop.papers.on" } }),
      "fx.b.0": variant("prop.papers"),
      "fx.b.1": variant("prop.papers"),
      "prop.papers.on": variant("prop.papers"),
    });
    const packed = () => {
      const root = tempRoot();
      for (const k of ["fx.a.0", "fx.a.1", "prop.mug.on"])
        write(root, `assets/art/export/${k}.png`, solid(6, 8, "#ffffff"));
      const out = join(root, "out");
      const r = pack({ root, outDir: out, registry: registry() });
      return { r, manifest: readManifest(out) };
    };

    it("a variant key without export or map art is skipped, not a placeholder", () => {
      const { r, manifest } = packed();
      expect(r.errors).toEqual([]);
      expect(Object.keys(manifest.frames).sort()).toEqual([
        "fx.a.0",
        "fx.a.1",
        "prop.mug",
        "prop.mug.on",
        "prop.papers",
      ]);
      expect(manifest.meta.sources["fx.a.0"]).toBe("export");
      expect(manifest.meta.sources["prop.papers"]).toBe("placeholder");
    });

    it("states/anim are copied to the base frame only when every referenced frame is map/export", () => {
      const { manifest } = packed();
      expect(manifest.frames["prop.mug"].anim).toEqual(anim("fx.a"));
      expect(manifest.frames["prop.mug"].states).toEqual({ on: "prop.mug.on" });
      expect(manifest.frames["prop.papers"]).not.toHaveProperty("anim");
      expect(manifest.frames["prop.papers"]).not.toHaveProperty("states");
    });

    it("selfCheck rejects an anim with ms 100, a frame from another base, and anim on a variant", () => {
      const reg = registry();
      const frame = { x: 0, y: 0, w: 1, h: 1, anchor: [0, 0], tiles: [1, 1], blocks: false };
      const frames = (patch: Record<string, unknown>) => ({
        frames: Object.fromEntries(
          Object.keys(reg).map((k) => [k, { ...frame, ...(patch[k] as object) }]),
        ),
      });
      const at = { w: 64, h: 64 };
      expect(selfCheck(frames({}), reg, at)).toEqual([]);
      const good = anim("fx.a");
      const bad = (a: object) => selfCheck(frames({ "prop.mug": { anim: a } }), reg, at);
      expect(bad({ ...good, ms: 100 }).join()).toContain("anim.ms");
      expect(bad({ ...good, frames: ["fx.a.0", "fx.b.0"] }).join()).toContain("anim frame 1");
      expect(selfCheck(frames({ "fx.a.0": { anim: good } }), reg, at).join()).toContain(
        "not allowed on a variant",
      );
    });
  });
});
