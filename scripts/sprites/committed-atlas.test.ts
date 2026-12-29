import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FRAME_KEYS, REGISTRY, REQUIRED_FRAME_KEYS } from "../../src/lib/sprites/registry";
import { validateSpriteManifest } from "../../src/lib/validate/sprite-manifest";
import { footprintBlocks } from "../../src/lib/sprites/xidach";
import { INDEX } from "./palette.mjs";
import {
  BLINK_KEYS,
  DIRS,
  DIR_COLUMNS,
  FIXED_COLOURS,
  HAIR_STYLE_IDS,
  HEAD_BOX,
  METROCITY_KEYS,
  NECK_Y,
  SHADOW_COLOUR,
  SIT_WAVE_KEYS,
  SIT_WAVE_RECT,
  SKIN_MAP,
  SKIN_ROW,
  SOURCES,
  STAND_SRC,
  TRANS_CUT,
  TRANS_DROP,
  TRANS_KEYS,
  TRANS_LIFT,
  WAVE_KEYS,
  WAVE_RECT,
} from "./metrocity.mjs";
import { SEASONAL_FLOORS } from "./floors.mjs";
import { frameDigest, pack } from "./pack.mjs";
import { drawArena } from "./arena.mjs";
import { drawXidachLargeSet, drawXidachParts, drawXidachTable } from "./xidach.mjs";
import { drawMachine } from "./tug.mjs";
import { PET_KEYS } from "./pets.mjs";
import { TET_KEYS } from "./tet.mjs";
import { drawTetBench } from "./tet-bench.mjs";
import { drawTetScene } from "./tet-scene.mjs";
import { SOFA_VERTICAL_KEYS } from "./sofa-vertical.mjs";
import { decodePng, readPngSize } from "./png.mjs";
import { blit, create, crop, flipX } from "./raster.mjs";
import { WARDROBE_KEYS } from "./wardrobe.mjs";
import { XMAS_KEYS } from "./xmas.mjs";

const json = JSON.parse(readFileSync("public/sprites/office.json", "utf8"));
// 13 seasonal tiles (floors.mjs) + 5 pastel floors (FLOORS in placeholders.mjs).
// SIM-153 adds the jukebox placeholder frame.
const SIM_153_KEYS = ["jukebox"];
// SIM-178 adds the rug, the four wall picture views, two plants and the coffee counter (drawn placeholders).
const SIM_167_KEYS = [
  "rug",
  "picture.wall.e",
  "picture.wall.n",
  "picture.wall.s",
  "picture.wall.w",
  "plant.cactus",
  "plant.tall",
  "counter.coffee",
];
// GAME-050 adds the 16 snake_white frames (the snake shape with a white palette).
const GAME_050_KEYS = PET_KEYS.filter((k) => k.startsWith("pet.snake_white."));
// GAME-052 adds the 16 chibi_girl frames.
const GAME_052_KEYS = PET_KEYS.filter((k) => k.startsWith("pet.chibi_girl."));
// GAME-054 adds the 16 dress_girl and the 16 suit_boy frames.
const GAME_054_KEYS = PET_KEYS.filter((k) => /^pet\.(dress_girl|suit_boy)\./.test(k));
// GAME-055 adds the 96 dino, bell_cat, bear_kid, kungfu_kid, detective_kid and magician frames.
const GAME_055_KEYS = PET_KEYS.filter((k) =>
  /^pet\.(dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./.test(k),
);
// SIM-218 adds the SiLoteri kiosk placeholder frame; SIM-220 replaced it with the drawn export.
const SIM_218_KEYS = ["kiosk.lottery"];
// SIM-260 adds the pet arena placeholder frame.
const SIM_260_KEYS = ["arena.pet"];
// SIM-280 adds the xì dách table placeholder frame; SIM-281 replaced it with the drawn export.
const SIM_280_KEYS = ["table.xidach"];
// SIM-290 adds the tug-of-war machine placeholder frame.
const SIM_290_KEYS = ["machine.tug"];
// SIM-291 draws machine.tug (art from tug.mjs) and adds its five busy frames.
const SIM_291_KEYS = ["buffalo", "cat", "dragon", "elephant", "monkey"].map(
  (o) => `machine.tug.on.${o}`,
);
// SIM-252 adds the vertical sofa export frames (art from sofa-vertical.mjs).
const SIM_252_KEYS = ["sofa.e", "sofa.w"];
// SIM-255 adds the six Tết decor export frames (art from tet.mjs).
const SIM_255_KEYS = [
  "decor.tet.dao",
  "decor.tet.goat",
  "decor.tet.mai",
  "decor.tet.mam",
  "decor.tet.phao",
  "decor.tet.quat",
];
// SIM-255.1 adds the second Tết set: bánh chưng and the wall views (export, tet.mjs) and two floors (floors.mjs).
const SIM_255_1_EXPORTS = [
  "decor.tet.banhchung",
  "decor.tet.caudoi.e",
  "decor.tet.caudoi.n",
  "decor.tet.caudoi.s",
  "decor.tet.caudoi.w",
  "decor.tet.lantern.e",
  "decor.tet.lantern.n",
  "decor.tet.lantern.s",
  "decor.tet.lantern.w",
];
const SIM_255_1_KEYS = [...SIM_255_1_EXPORTS, "floor.tet.blossom", "floor.tet.red"];
// SIM-250 adds the four Christmas decor export frames (art from xmas.mjs).
const SIM_250_KEYS = [
  "decor.xmas.tree",
  "decor.xmas.snowman",
  "decor.xmas.santa",
  "decor.xmas.snowqueen",
];
// SIM-297 adds the Tết corner export frame (art from tet-scene.mjs).
const SIM_297_KEYS = ["scene.tet"];
// SIM-300 adds the Tết bamboo bench export frame (art from tet-bench.mjs).
const SIM_300_KEYS = ["scene.tet.bench"];
// SIM-302 adds the 7 x 5 xì dách set placeholder frame; SIM-302.1 replaces it with drawn art.
const SIM_302_KEYS = ["table.xidach.large"];
// SIM-302.1 adds the parts of that set as variants of it (art from xidach.mjs).
const SIM_302_1_KEYS = ["top", "chair-s", "chair-e", "chair-w", "chair-n", "chair-n-back"].map(
  (part) => `table.xidach.large.${part}`,
);
// 13 seasonal floors of SIM-135 (floors.mjs, without the later Tết ones) and 5 pastels.
const SIM_135_FLOORS = 18;
// GAME-057 adds the áo dài outfits (32 frames each, plus 32 trouser frames of ao-dai-colour) and two headpieces.
const GAME_057_KEYS = WARDROBE_KEYS.filter((k) => /\.(ao-dai|khan)-/.test(k));
// Keys that older frame-count tests leave out: everything added after them.
const LATER_KEYS = [
  ...SIM_255_KEYS,
  ...SIM_260_KEYS,
  ...SIM_255_1_KEYS,
  ...GAME_057_KEYS,
  ...SIM_280_KEYS,
  ...SIM_290_KEYS,
  ...SIM_291_KEYS,
  ...SIM_297_KEYS,
  ...SIM_300_KEYS,
  ...SIM_302_KEYS,
  ...SIM_302_1_KEYS,
];

const size = readPngSize(readFileSync("public/sprites/office.png"));

// BUG-043 re-cut the `w` hair frames (plain and trim) of styles 2, 3 and 5 (now the mirror of `e`); older pinned
// digests of those frames are skipped, their size and anchor are still checked.
const BUG_043_RECUT = /^avatar\.hair\.(2|3|5)(\.trim)?\.w$/;

describe("committed atlas", () => {
  it("committed manifest validates against the PNG size", () => {
    const r = validateSpriteManifest(json, size);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it("kiosk.lottery is an export frame 64x48 with anchor [0,-16]", () => {
    const f = json.frames["kiosk.lottery"];
    expect([f.w, f.h, ...f.anchor]).toEqual([64, 48, 0, -16]);
    expect(
      (json as unknown as { meta: { sources: Record<string, string> } }).meta.sources[
        "kiosk.lottery"
      ],
    ).toBe("export");
  });

  it("committed manifest has every required key and only registry keys", () => {
    const keys = Object.keys(json.frames);
    for (const k of REQUIRED_FRAME_KEYS) expect(keys, k).toContain(k);
    for (const k of keys) expect(FRAME_KEYS, k).toContain(k);
  });

  it("committed manifest blocks equal the registry", () => {
    // The server validates with the registry, the client draws with the manifest (placement.ts).
    for (const [key, frame] of Object.entries<{ blocks: boolean }>(json.frames)) {
      expect(frame.blocks, key).toBe(REGISTRY[key].blocks);
    }
  });

  it("meta.version is the sha256 of office.png (first 12 hex)", () => {
    const hash = createHash("sha256")
      .update(readFileSync("public/sprites/office.png"))
      .digest("hex");
    expect(json.meta.version).toBe(hash.slice(0, 12));
  });

  it("every sprite-map key is a map frame; every other key is placeholder or export", () => {
    const map = JSON.parse(readFileSync("assets/art/sprite-map.json", "utf8"));
    const mapKeys = new Set(Object.keys(map.sprites));
    expect(mapKeys.size).toBeGreaterThan(0);
    for (const [key, source] of Object.entries<string>(json.meta.sources)) {
      if (mapKeys.has(key)) expect(source, key).toBe("map");
      else expect(["placeholder", "export"], key).toContain(source);
    }
    for (const key of mapKeys) expect(json.meta.sources[key], key).toBe("map");
  });

  const atlas = decodePng(readFileSync("public/sprites/office.png"));
  type Frame = { x: number; y: number; w: number; h: number; anchor: number[]; head?: number[] };
  const frames = json.frames as Record<string, Frame>;
  const cut = (key: string) =>
    crop(atlas, frames[key].x, frames[key].y, frames[key].w, frames[key].h);
  const hex = (d: Uint8Array | Uint8ClampedArray, p: number) =>
    `#${[d[p], d[p + 1], d[p + 2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const colours = (img: { data: Uint8Array }) => {
    const set = new Set<string>();
    for (let p = 0; p < img.data.length; p += 4) if (img.data[p + 3] > 0) set.add(hex(img.data, p));
    return set;
  };
  const indexSet = new Set(Object.values(INDEX));

  it("pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte", () => {
    const out = mkdtempSync(join(tmpdir(), "keep-"));
    const r = pack({ outDir: out, keepAtlas: "public/sprites" });
    expect(r.errors).toEqual([]);
    for (const f of ["office.png", "office.json"])
      expect(readFileSync(join(out, f)).equals(readFileSync(join("public/sprites", f)))).toBe(true);
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-005) with `frameDigest`
  // of pack.mjs over every key not in METROCITY_KEYS. A later art ticket that changes these frames regenerates it.
  it("every pre-GAME-005 frame that GAME-005 does not re-cut is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-005.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before).length).toBeGreaterThan(100);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-006) with `frameDigest`
  // of pack.mjs over every key except the six placeholder `avatar.{body,shirt}.sit.{s,e,n}` that GAME-006 re-cut
  // (see work/tickets/GAME-006/impl-log.md, Commands). A later art ticket that changes these frames regenerates it.
  it("every pre-GAME-006 frame except the re-cut seated keys is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-006.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(202);
    const recut = ["body", "shirt"].flatMap((l) =>
      ["s", "e", "n"].map((d) => `avatar.${l}.sit.${d}`),
    );
    for (const k of recut) expect(before[k], k).toBeUndefined();
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-007) with `frameDigest` of
  // pack.mjs over every key (none excluded; work/tickets/GAME-007/impl-log.md, Commands). This ticket re-cuts no frame.
  it("every pre-GAME-007 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-007.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(218);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-009) with `frameDigest` of
  // pack.mjs over every key (none excluded; work/tickets/GAME-009/impl-log.md, Commands). This ticket adds frames only.
  it("every pre-GAME-009 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-009.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(238);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-011) with `frameDigest` of
  // pack.mjs over every key (work/tickets/GAME-011/impl-log.md, Commands). This ticket adds frames only.
  it("every pre-GAME-011 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-011.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(241);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the base atlas (origin/feature/change-game-ui before GAME-016) with `frameDigest` of
  // pack.mjs over every key (work/tickets/GAME-016/impl-log.md, Commands). This ticket adds frames only.
  it("every pre-GAME-016 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-016.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(249);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        249 +
        (WARDROBE_KEYS.length - GAME_057_KEYS.length) +
        SIM_135_FLOORS +
        SIM_153_KEYS.length +
        SIM_167_KEYS.length +
        SIM_218_KEYS.length +
        WAVE_KEYS.length +
        SIT_WAVE_KEYS.length +
        PET_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
  });

  // Fixture generated once from the committed atlas before SIM-135 with `frameDigest` of pack.mjs over every frame
  // (work/tickets/SIM-135/impl-log.md, Commands). This ticket adds the 18 new floor frames only.
  it("every pre-SIM-135 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-135.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(387);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        387 +
        SIM_135_FLOORS +
        SIM_153_KEYS.length +
        SIM_167_KEYS.length +
        SIM_218_KEYS.length +
        WAVE_KEYS.length +
        SIT_WAVE_KEYS.length +
        PET_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (
        !(k in before) &&
        !SIM_153_KEYS.includes(k) &&
        !SIM_167_KEYS.includes(k) &&
        !SIM_218_KEYS.includes(k) &&
        !WAVE_KEYS.includes(k) &&
        !SIT_WAVE_KEYS.includes(k) &&
        !PET_KEYS.includes(k) &&
        !SIM_250_KEYS.includes(k) &&
        !SIM_252_KEYS.includes(k)
      )
        expect(k, k).toMatch(/^floor\./);
    }
  });

  // Fixture generated once from the committed atlas before SIM-178 with `frameDigest` of pack.mjs over every frame
  // (work/tickets/SIM-178/impl-log.md, Commands). This ticket adds the 8 new decor frames only.
  it("every pre-SIM-178 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-178.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(406);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        406 +
        SIM_167_KEYS.length +
        SIM_218_KEYS.length +
        WAVE_KEYS.length +
        SIT_WAVE_KEYS.length +
        PET_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (
        !(k in before) &&
        !SIM_218_KEYS.includes(k) &&
        !WAVE_KEYS.includes(k) &&
        !SIT_WAVE_KEYS.includes(k) &&
        !PET_KEYS.includes(k) &&
        !SIM_250_KEYS.includes(k) &&
        !SIM_252_KEYS.includes(k)
      )
        expect(SIM_167_KEYS, k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before SIM-090.2 with `frameDigest` of pack.mjs over every frame
  // (work/tickets/SIM-090.2/impl-log.md, Commands). This ticket adds the 4 wave frames only.
  it("every pre-SIM-090.2 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-090-2.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(414);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        414 +
        SIM_218_KEYS.length +
        WAVE_KEYS.length +
        SIT_WAVE_KEYS.length +
        PET_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(
          [
            ...SIM_218_KEYS,
            ...WAVE_KEYS,
            ...SIT_WAVE_KEYS,
            ...PET_KEYS,
            ...SIM_250_KEYS,
            ...SIM_252_KEYS,
          ],
          k,
        ).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before SIM-090.3 with `frameDigest` of pack.mjs over every frame
  // (work/tickets/SIM-090.3/impl-log.md, Commands). This ticket adds the 4 seated wave frames only.
  it("every pre-SIM-090.3 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-090-3.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(418);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        418 +
        SIM_218_KEYS.length +
        SIT_WAVE_KEYS.length +
        PET_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(
          [...SIM_218_KEYS, ...SIT_WAVE_KEYS, ...PET_KEYS, ...SIM_250_KEYS, ...SIM_252_KEYS],
          k,
        ).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-038 with `frameDigest` of pack.mjs over every frame
  // (work/tickets/GAME-038/impl-log.md, Commands). This ticket adds the 65 pet frames only.
  it("every pre-GAME-038 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-038.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(423);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length + 423 + PET_KEYS.length + SIM_250_KEYS.length + SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before)) expect([...PET_KEYS, ...SIM_250_KEYS, ...SIM_252_KEYS], k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas (origin/main) before GAME-044 with `frameDigest` of pack.mjs over
  // every frame (work/tickets/GAME-044/impl-log.md, Commands). This ticket adds the 48 butterfly, snake and snowman frames only.
  it("every pre-GAME-044 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-044.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(488);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    // GAME-047 adds the 16 chibi_boy frames, GAME-049 the 16 coat_boy frames, on top.
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        488 +
        48 +
        16 +
        16 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before) && [...SIM_250_KEYS, ...SIM_252_KEYS].includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(butterfly|snake|snowman|chibi_boy|coat_boy|snake_white|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before)) expect(PET_KEYS, k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas (origin/main) before GAME-047 (536 frames, atlas 1024 x 560).
  // This ticket adds the 16 chibi_boy frames only.
  it("every pre-GAME-047 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-047.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(536);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        536 +
        16 +
        16 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before) && [...SIM_250_KEYS, ...SIM_252_KEYS].includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(chibi_boy|coat_boy|snake_white|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before)) expect(PET_KEYS, k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-049 (552 frames incl. chibi_boy, atlas 1024 x 587).
  // This ticket adds the 16 coat_boy frames only.
  it("every pre-GAME-049 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-049.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(552);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        552 +
        16 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before) && [...SIM_250_KEYS, ...SIM_252_KEYS].includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(coat_boy|snake_white|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before)) expect(PET_KEYS, k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before SIM-250 (568 frames) with `frameDigest` of pack.mjs.
  // This ticket adds the four decor.xmas frames only.
  it("every pre-SIM-250 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-250.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(568);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        568 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length +
        SIM_250_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(
          [
            ...GAME_050_KEYS,
            ...GAME_052_KEYS,
            ...GAME_054_KEYS,
            ...GAME_055_KEYS,
            ...SIM_250_KEYS,
            ...SIM_252_KEYS,
          ],
          k,
        ).toContain(k);
    }
  });

  it("the four decor.xmas frames are export frames: tree 64x128 anchor [0,-64] tiles [2,2]; figures 32x48 anchor [0,-16] tiles [1,1]; pixels equal xmas.mjs", () => {
    for (const key of SIM_250_KEYS) {
      const f = json.frames[key];
      const tree = key === "decor.xmas.tree";
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual(
        tree ? [64, 128, [0, -64], [2, 2], true] : [32, 48, [0, -16], [1, 1], true],
      );
      expect(json.meta.sources[key], key).toBe("export");
      const art = XMAS_KEYS[key as keyof typeof XMAS_KEYS]();
      expect([...cut(key).data], key).toEqual([...art.data]);
    }
  });

  it("every pre-SIM-252 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-252.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(572);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        572 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length +
        SIM_252_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(
          [...GAME_050_KEYS, ...GAME_052_KEYS, ...GAME_054_KEYS, ...GAME_055_KEYS, ...SIM_252_KEYS],
          k,
        ).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-050 (574 frames, atlas 1024 x 635).
  // This ticket adds the 16 snake_white frames only.
  it("every pre-GAME-050 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-050.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(574);
    expect(GAME_050_KEYS).toHaveLength(16);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length +
        574 +
        GAME_050_KEYS.length +
        GAME_052_KEYS.length +
        GAME_054_KEYS.length +
        GAME_055_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(snake_white|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before))
        expect(
          [...GAME_050_KEYS, ...GAME_052_KEYS, ...GAME_054_KEYS, ...GAME_055_KEYS],
          k,
        ).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-052 (590 frames).
  // This ticket adds the 16 chibi_girl frames only.
  it("every pre-GAME-052 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-052.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(590);
    expect(GAME_052_KEYS).toHaveLength(16);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length + 590 + GAME_052_KEYS.length + GAME_054_KEYS.length + GAME_055_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before))
        expect([...GAME_052_KEYS, ...GAME_054_KEYS, ...GAME_055_KEYS], k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-054 (606 frames).
  // This ticket adds the 16 dress_girl and the 16 suit_boy frames only.
  it("every pre-GAME-054 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-054.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(606);
    expect(GAME_054_KEYS).toHaveLength(32);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(
      LATER_KEYS.length + 606 + GAME_054_KEYS.length + GAME_055_KEYS.length,
    );
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(
          /^pet\.(dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./,
        );
      if (!(k in before)) expect([...GAME_054_KEYS, ...GAME_055_KEYS], k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before GAME-055 (638 frames).
  // This ticket adds the 96 dino, bell_cat, bear_kid, kungfu_kid, detective_kid and magician frames only.
  it("every pre-GAME-055 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-055.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(638);
    expect(GAME_055_KEYS).toHaveLength(96);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      if (!BUG_043_RECUT.test(key)) expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(Object.keys(json.frames)).toHaveLength(LATER_KEYS.length + 638 + GAME_055_KEYS.length);
    for (const k of Object.keys(json.frames)) {
      if (LATER_KEYS.includes(k)) continue;
      if (!(k in before))
        expect(k, k).toMatch(/^pet\.(dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./);
      if (!(k in before)) expect(GAME_055_KEYS, k).toContain(k);
    }
  });

  // Fixture generated once from the committed atlas before SIM-255 (734 frames).
  // This ticket adds the six decor.tet frames only.
  it("every pre-SIM-255 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-255.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(734);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            !(k in before) &&
            ![
              ...SIM_260_KEYS,
              ...SIM_255_1_KEYS,
              ...GAME_057_KEYS,
              ...SIM_280_KEYS,
              ...SIM_290_KEYS,
              ...SIM_291_KEYS,
              ...SIM_297_KEYS,
              ...SIM_300_KEYS,
              ...SIM_302_KEYS,
              ...SIM_302_1_KEYS,
            ].includes(k),
        )
        .sort(),
    ).toEqual(SIM_255_KEYS);
  });

  it("the six decor.tet frames are export frames: mai and dao 64x128 anchor [0,-64] tiles [2,2]; the others 32x48 anchor [0,-16] tiles [1,1]; pixels equal tet.mjs", () => {
    expect(Object.keys(TET_KEYS).sort()).toEqual([...SIM_255_KEYS, ...SIM_255_1_EXPORTS].sort());
    for (const key of SIM_255_KEYS) {
      const f = json.frames[key];
      const tree = key === "decor.tet.mai" || key === "decor.tet.dao";
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual(
        tree ? [64, 128, [0, -64], [2, 2], true] : [32, 48, [0, -16], [1, 1], true],
      );
      expect(json.meta.sources[key], key).toBe("export");
      const art = TET_KEYS[key as keyof typeof TET_KEYS]();
      expect([...cut(key).data], key).toEqual([...art.data]);
    }
  });

  it("sofa.e and sofa.w are export frames 32x64, anchor [0,0], tiles [1,2], blocks true; pixels equal sofa-vertical.mjs", () => {
    for (const key of SIM_252_KEYS) {
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual([32, 64, [0, 0], [1, 2], true]);
      expect(json.meta.sources[key], key).toBe("export");
      const art = SOFA_VERTICAL_KEYS[key as keyof typeof SOFA_VERTICAL_KEYS]();
      expect([...cut(key).data], key).toEqual([...art.data]);
    }
  });

  it("the 4 wave frames are 32x32 with the stand anchor (body head = stand head); only pixels inside WAVE_RECT differ from stand.s, and the frames and stand all differ there", () => {
    expect(WAVE_KEYS).toHaveLength(4);
    const px = (f: Frame, x: number, y: number) => {
      const i = ((f.y + y) * atlas.w + f.x + x) * 4;
      return [...atlas.data.slice(i, i + 4)];
    };
    const [rx, ry, rw, rh] = WAVE_RECT;
    for (const l of ["body", "shirt"]) {
      const stand = frames[`avatar.${l}.stand.s`];
      const inside = (t: Frame) => {
        const out: string[] = [];
        for (let y = ry; y < ry + rh; y++)
          for (let x = rx; x < rx + rw; x++) out.push(px(t, x, y).join());
        return out.join("|");
      };
      const seen = new Set([inside(stand)]);
      for (const f of [0, 1]) {
        const t = frames[`avatar.${l}.wave.s.${f}`];
        expect([t.w, t.h, t.anchor], `${l}.${f}`).toEqual([32, 32, stand.anchor]);
        expect(t.head, `${l}.${f}`).toEqual(stand.head);
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++) {
            if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) continue;
            expect(px(t, x, y), `${l}.${f} ${x},${y}`).toEqual(px(stand, x, y));
          }
        seen.add(inside(t));
      }
      // Each wave frame differs from stand; the two hand positions also differ from each other on the body layer.
      expect(seen.size, l).toBe(l === "body" ? 3 : 2);
    }
  });

  it("the 4 seated wave frames have the size, anchor and head of sit.s; only pixels inside SIT_WAVE_RECT differ from sit.s, and the frames and sit all differ there", () => {
    expect(SIT_WAVE_KEYS).toHaveLength(4);
    const px = (f: Frame, x: number, y: number) => {
      const i = ((f.y + y) * atlas.w + f.x + x) * 4;
      return [...atlas.data.slice(i, i + 4)];
    };
    const [rx, ry, rw, rh] = SIT_WAVE_RECT;
    for (const l of ["body", "shirt"]) {
      const sit = frames[`avatar.${l}.sit.s`];
      const inside = (t: Frame) => {
        const out: string[] = [];
        for (let y = ry; y < ry + rh; y++)
          for (let x = rx; x < rx + rw; x++) out.push(px(t, x, y).join());
        return out.join("|");
      };
      const seen = new Set([inside(sit)]);
      for (const f of [0, 1]) {
        const t = frames[`avatar.${l}.sitwave.s.${f}`];
        expect([t.w, t.h, t.anchor], `${l}.${f}`).toEqual([sit.w, sit.h, sit.anchor]);
        expect(t.head, `${l}.${f}`).toEqual(sit.head);
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++) {
            if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) continue;
            expect(px(t, x, y), `${l}.${f} ${x},${y}`).toEqual(px(sit, x, y));
          }
        seen.add(inside(t));
      }
      expect(seen.size, l).toBe(l === "body" ? 3 : 2);
    }
  });

  it("the 8 trans frames exist, each the size of its sit frame, with the head and lift anchors; each is the stand frame with the thigh band closed up", () => {
    const px = (f: Frame, x: number, y: number) => {
      const i = ((f.y + y) * atlas.w + f.x + x) * 4;
      return [...atlas.data.slice(i, i + 4)];
    };
    expect(TRANS_KEYS).toHaveLength(8);
    for (const l of ["body", "shirt"])
      for (const d of DIRS) {
        const t = frames[`avatar.${l}.trans.${d}`];
        const sit = frames[`avatar.${l}.sit.${d}`];
        const stand = frames[`avatar.${l}.stand.${d}`];
        expect([t.w, t.h], `${l}.${d}`).toEqual([sit.w, sit.h]);
        expect(t.anchor, `${l}.${d}`).toEqual([0, -TRANS_LIFT[d]]);
        if (l === "body") expect(t.head).toEqual([HEAD_BOX[0], HEAD_BOX[1] + TRANS_DROP]);
        else expect(t.head).toBeUndefined();
        const cutY = TRANS_CUT[d][1];
        // Below the head: rows above the cut are the stand rows lowered by TRANS_DROP, rows from cutY + TRANS_DROP are unchanged.
        const top = l === "body" ? NECK_Y[d] + TRANS_DROP : TRANS_DROP;
        for (let y = top; y < 32; y++) {
          const src = y < cutY + TRANS_DROP ? y - TRANS_DROP : y;
          for (let x = 0; x < 32; x++)
            expect(px(t, x, y), `${l}.${d} ${x},${y}`).toEqual(px(stand, x, src));
        }
      }
  });

  it("prop.mug carries anim over fx.steam.0..2 (export); no device.monitor.*.on frame and no states in the committed manifest", () => {
    expect(json.frames["prop.mug"].anim).toMatchObject({
      mode: "over",
      frames: ["fx.steam.0", "fx.steam.1", "fx.steam.2"],
      ms: 250,
    });
    for (const i of [0, 1, 2]) expect(json.meta.sources[`fx.steam.${i}`]).toBe("export");
    expect(Object.keys(json.frames).filter((k) => k.endsWith(".on"))).toEqual([]);
    expect(Object.values(json.frames).some((f: any) => f.states)).toBe(false);
  });

  it("every avatar.hair.<n>.w and .trim.w frame is the pixel mirror of its .e frame", () => {
    for (const s of HAIR_STYLE_IDS)
      for (const k of [`avatar.hair.${s}`, `avatar.hair.${s}.trim`]) {
        const e = frames[`${k}.e`];
        const w = frames[`${k}.w`];
        expect([w.w, w.h, w.anchor], k).toEqual([e.w, e.h, e.anchor]);
        const ce = cut(`${k}.e`);
        expect(
          ce.data.some((v, i) => i % 4 === 3 && v > 0),
          `${k}.e is empty`,
        ).toBe(true);
        expect(Array.from(cut(`${k}.w`).data), `${k}.w`).toEqual(Array.from(flipX(ce).data));
      }
  });

  it("blink keys are sized like the head of their direction", () => {
    for (const [i, k] of BLINK_KEYS.entries()) {
      const head = frames[`avatar.head.${DIRS[i]}`];
      expect(k).toBe(`avatar.head.blink.${DIRS[i]}`);
      expect([frames[k].w, frames[k].h, frames[k].anchor], k).toEqual([
        head.w,
        head.h,
        head.anchor,
      ]);
    }
  });

  it("every MetroCity key is a map frame of the derived source at scale 1, at most 32x32", () => {
    const map = JSON.parse(readFileSync("assets/art/sprite-map.json", "utf8"));
    expect(METROCITY_KEYS).toHaveLength(73 + 8 + 4 + 4 + 4 + 4 * (HAIR_STYLE_IDS.length - 3));
    for (const key of METROCITY_KEYS) {
      expect(json.meta.sources[key], key).toBe("map");
      expect(map.sprites[key].source, key).toBe("derived");
      expect(map.sprites[key].scale, key).toBe(1);
      expect(frames[key].w, key).toBeLessThanOrEqual(32);
      expect(frames[key].h, key).toBeLessThanOrEqual(32);
    }
    for (const l of ["body", "shirt"])
      for (const d of DIRS) {
        expect([frames[`avatar.${l}.stand.${d}`].w, frames[`avatar.${l}.stand.${d}`].h]).toEqual([
          32, 32,
        ]);
        for (let i = 0; i < 4; i++) expect(frames[`avatar.${l}.walk.${d}.${i}`].w).toBe(32);
        for (const k of [`avatar.${l}.sit.${d}`, `avatar.${l}.type.${d}.1`])
          expect([frames[k].w, frames[k].h], k).toEqual([32, 32]);
      }
  });

  it("MetroCity layers use only the index colours plus the generator's fixed colours", () => {
    const allowed = new Set([...indexSet, ...FIXED_COLOURS]);
    for (const key of METROCITY_KEYS) {
      const cs = colours(cut(key));
      if (key === "avatar.shadow") {
        expect([...cs], key).toEqual([SHADOW_COLOUR]);
        continue;
      }
      for (const c of cs) expect(allowed.has(c), `${key} ${c}`).toBe(true);
      expect(
        [...cs].some((c) => indexSet.has(c)),
        `${key} has an index colour`,
      ).toBe(true);
    }
  });

  /** Body with its head laid on a 32x32 canvas at body.head (the renderer's rule). */
  const composed = (dir: string, name: string) => {
    const body = frames[`avatar.body.${name}`];
    const out = create(32, 32);
    blit(out, cut(`avatar.body.${name}`), 0, 0);
    blit(out, cut(`avatar.head.${dir}`), body.head![0], body.head![1]);
    return out;
  };
  const names = (d: string) => [
    `stand.${d}`,
    ...[0, 1, 2, 3].map((i) => `walk.${d}.${i}`),
    `sit.${d}`,
    `type.${d}.1`,
    ...(d === "s" ? ["sitwave.s.0"] : []),
  ];

  it("head attaches to every stand/walk/sit/type body frame without a gap", () => {
    for (const d of DIRS)
      for (const name of names(d)) {
        const body = cut(`avatar.body.${name}`);
        const head = cut(`avatar.head.${d}`);
        const at = [frames[`avatar.body.${name}`].head![0], frames[`avatar.body.${name}`].head![1]];
        const img = composed(d, name);
        const op = (im: { w: number; data: Uint8Array }, x: number, y: number) =>
          im.data[(y * im.w + x) * 4 + 3] > 0;
        // The head's last row touches the body: some column has both head and body pixels, and no row is empty between.
        const last = at[1] + head.h - 1;
        let touching = 0;
        for (let x = 0; x < head.w; x++)
          if (op(head, x, head.h - 1) && op(body, at[0] + x, last + 1)) touching++;
        expect(touching, `${name} touching columns`).toBeGreaterThan(2);
        // The composed figure is one 8-connected piece (a floating head would be a second one).
        const seen = new Set<number>();
        const start = [...Array(32 * 32).keys()].find((i) => img.data[i * 4 + 3] > 0)!;
        const stack = [start];
        seen.add(start);
        while (stack.length > 0) {
          const i = stack.pop()!;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const x = (i % 32) + dx;
              const y = Math.floor(i / 32) + dy;
              if (x < 0 || y < 0 || x > 31 || y > 31 || !op(img, x, y) || seen.has(y * 32 + x))
                continue;
              seen.add(y * 32 + x);
              stack.push(y * 32 + x);
            }
        }
        let total = 0;
        for (let i = 0; i < 1024; i++) if (img.data[i * 4 + 3] > 0) total++;
        expect(seen.size, `${name} is one piece`).toBe(total);
      }
  });

  it("stand frames recompose the colour-mapped source cell exactly (body + head at body.head)", () => {
    const sheet = decodePng(readFileSync(SOURCES.body));
    for (const d of DIRS) {
      const src = crop(sheet, (DIR_COLUMNS[d] + STAND_SRC) * 32, SKIN_ROW * 32, 32, 32);
      for (let p = 0; p < src.data.length; p += 4) {
        if (src.data[p + 3] === 0) continue;
        const to = (SKIN_MAP as Record<string, string>)[hex(src.data, p)];
        const rgb = to in INDEX ? INDEX[to as keyof typeof INDEX] : to;
        src.data.set(
          [1, 3, 5].map((i) => parseInt(rgb.slice(i, i + 2), 16)),
          p,
        );
      }
      expect([...composed(d, `stand.${d}`).data]).toEqual([...src.data]);
    }
  });

  it("arena.pet is the export frame: 96x80, anchor [0,-16], tiles [3,2], blocks; pixels equal arena.mjs", () => {
    const f = json.frames["arena.pet"];
    expect([f.w, f.h, f.anchor, f.tiles, f.blocks]).toEqual([96, 80, [0, -16], [3, 2], true]);
    expect(json.meta.sources["arena.pet"]).toBe("export");
    expect([...cut("arena.pet").data]).toEqual([...drawArena().data]);
  });

  it("table.xidach is the export frame: 96x80, anchor [0,-16], tiles [3,2], blocks; pixels equal xidach.mjs", () => {
    const f = json.frames["table.xidach"];
    expect([f.w, f.h, f.anchor, f.tiles, f.blocks]).toEqual([96, 80, [0, -16], [3, 2], true]);
    expect(json.meta.sources["table.xidach"]).toBe("export");
    expect([...cut("table.xidach").data]).toEqual([...drawXidachTable().data]);
  });

  it("machine.tug and its busy frames are export frames: 64x48, anchor [0,-16], tiles [2,1], blocks; pixels equal tug.mjs", () => {
    for (const key of [...SIM_290_KEYS, ...SIM_291_KEYS]) {
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual([
        64,
        48,
        [0, -16],
        [2, 1],
        true,
      ]);
      expect(json.meta.sources[key], key).toBe("export");
      const opponent = key.split(".on.")[1] ?? null;
      expect([...cut(key).data], key).toEqual([...drawMachine(opponent).data]);
    }
  });

  // Fixture generated once from the committed atlas before SIM-291 (888 frames) with `frameDigest` of pack.mjs.
  // SIM-291 replaces the machine.tug placeholder and adds its busy frames, nothing else.
  it("every pre-SIM-291 frame except machine.tug is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-291.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(888);
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            !(k in before) &&
            ![...SIM_297_KEYS, ...SIM_300_KEYS, ...SIM_302_KEYS, ...SIM_302_1_KEYS].includes(k),
        )
        .sort(),
    ).toEqual(SIM_291_KEYS);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      if (key === "machine.tug") continue;
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the committed atlas before SIM-281 (887 frames) with `frameDigest` of pack.mjs.
  // SIM-281 replaces the table.xidach placeholder and nothing else.
  it("every pre-SIM-281 frame except table.xidach is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-281.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(887);
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            ![
              ...SIM_290_KEYS,
              ...SIM_291_KEYS,
              ...SIM_297_KEYS,
              ...SIM_300_KEYS,
              ...SIM_302_KEYS,
              ...SIM_302_1_KEYS,
            ].includes(k),
        )
        .sort(),
    ).toEqual(Object.keys(before).sort());
    for (const [key, b] of Object.entries(before)) {
      if (key === "table.xidach") continue;
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the committed atlas before SIM-262 (741 frames) with `frameDigest` of pack.mjs.
  // This ticket replaces the arena.pet placeholder and nothing else.
  it("every pre-SIM-262 frame except arena.pet is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-262.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(741);
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            ![
              ...SIM_255_1_KEYS,
              ...GAME_057_KEYS,
              ...SIM_280_KEYS,
              ...SIM_290_KEYS,
              ...SIM_291_KEYS,
              ...SIM_297_KEYS,
              ...SIM_300_KEYS,
              ...SIM_302_KEYS,
              ...SIM_302_1_KEYS,
            ].includes(k),
        )
        .sort(),
    ).toEqual(Object.keys(before).sort());
    for (const [key, b] of Object.entries(before)) {
      if (key === "arena.pet") continue;
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  // Fixture generated once from the committed atlas before SIM-255.1 (741 frames) with `frameDigest` of pack.mjs.
  // This ticket adds nine decor.tet frames and two floor.tet frames only.
  it("every pre-SIM-255.1 frame is unchanged", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-255-1.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(741);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            !(k in before) &&
            ![
              ...GAME_057_KEYS,
              ...SIM_280_KEYS,
              ...SIM_290_KEYS,
              ...SIM_291_KEYS,
              ...SIM_297_KEYS,
              ...SIM_300_KEYS,
              ...SIM_302_KEYS,
              ...SIM_302_1_KEYS,
            ].includes(k),
        )
        .sort(),
    ).toEqual(SIM_255_1_KEYS);
  });

  // Fixture generated once from the committed atlas before GAME-057 (752 frames) with `frameDigest` of pack.mjs.
  it("every pre-GAME-057 frame is unchanged and only the 134 Tết clothing frames are added", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-game-057.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(752);
    expect(GAME_057_KEYS).toHaveLength(3 * 32 + 32 + 2 * 3);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            !(k in before) &&
            ![
              ...SIM_280_KEYS,
              ...SIM_290_KEYS,
              ...SIM_291_KEYS,
              ...SIM_297_KEYS,
              ...SIM_300_KEYS,
              ...SIM_302_KEYS,
              ...SIM_302_1_KEYS,
            ].includes(k),
        )
        .sort(),
    ).toEqual([...GAME_057_KEYS].sort());
  });

  it("the SIM-255.1 frames: banhchung 32x48 anchor [0,-16] blocks; wall views 32x32 anchor [0,0], not blocking; these nine are export frames equal to tet.mjs; the floors equal floors.mjs", () => {
    for (const key of SIM_255_1_EXPORTS) {
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual(
        key === "decor.tet.banhchung"
          ? [32, 48, [0, -16], [1, 1], true]
          : [32, 32, [0, 0], [1, 1], false],
      );
      expect(json.meta.sources[key], key).toBe("export");
      const art = TET_KEYS[key as keyof typeof TET_KEYS]();
      expect([...cut(key).data], key).toEqual([...art.data]);
    }
    for (const key of ["floor.tet.blossom", "floor.tet.red"]) {
      const f = json.frames[key];
      expect([f.w, f.h, f.anchor, f.tiles, f.blocks], key).toEqual([32, 32, [0, 0], [1, 1], false]);
      expect(json.meta.sources[key], key).toBe("placeholder");
      const art = create(32, 32);
      SEASONAL_FLOORS[key as keyof typeof SEASONAL_FLOORS]!(art);
      expect([...cut(key).data], key).toEqual([...art.data]);
    }
  });

  // Fixture generated once from the committed atlas before SIM-297 (893 frames) with `frameDigest` of pack.mjs.
  // SIM-297 adds the Tết corner only.
  it("every pre-SIM-297 frame is unchanged and only scene.tet is added", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-297.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(893);
    expect(
      Object.keys(json.frames)
        .filter(
          (k) =>
            !(k in before) && ![...SIM_300_KEYS, ...SIM_302_KEYS, ...SIM_302_1_KEYS].includes(k),
        )
        .sort(),
    ).toEqual(SIM_297_KEYS);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  it("scene.tet is an export frame 96x128, anchor [0,-64], tiles [3,2], blocks true; pixels equal tet-scene.mjs", () => {
    const f = json.frames["scene.tet"];
    expect([f.w, f.h, f.anchor, f.tiles, f.blocks]).toEqual([96, 128, [0, -64], [3, 2], true]);
    expect((json as { meta: { sources: Record<string, string> } }).meta.sources["scene.tet"]).toBe(
      "export",
    );
    expect([...cut("scene.tet").data]).toEqual([...drawTetScene().data]);
  });

  // SIM-300 adds the Tết bamboo bench only.
  it("every pre-SIM-300 frame is unchanged and only scene.tet.bench is added", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-300.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(894);
    expect(
      Object.keys(json.frames).filter(
        (k) => !(k in before) && ![...SIM_302_KEYS, ...SIM_302_1_KEYS].includes(k),
      ),
    ).toEqual(SIM_300_KEYS);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  it("scene.tet.bench is an export frame 96x128, anchor [0,-64], tiles [3,2]; pixels equal tet-bench.mjs", () => {
    const f = json.frames["scene.tet.bench"];
    expect([f.w, f.h, f.anchor, f.tiles, f.blocks]).toEqual([96, 128, [0, -64], [3, 2], true]);
    expect(
      (json as { meta: { sources: Record<string, string> } }).meta.sources["scene.tet.bench"],
    ).toBe("export");
    expect([...cut("scene.tet.bench").data]).toEqual([...drawTetBench().data]);
  });

  // SIM-302 adds the large xì dách set only.
  it("every pre-SIM-302 frame is unchanged and only the large set is added", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-302.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(Object.keys(before)).toHaveLength(895);
    expect(
      Object.keys(json.frames).filter((k) => !(k in before) && !SIM_302_1_KEYS.includes(k)),
    ).toEqual(SIM_302_KEYS);
    for (const [key, b] of Object.entries(before)) {
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });

  it("table.xidach.large is the export frame and is clear on the 13 open tiles of the set", () => {
    const f = json.frames["table.xidach.large"];
    expect([f.w, f.h, f.anchor, f.tiles, f.blocks]).toEqual([224, 176, [0, -16], [7, 5], true]);
    const img = cut("table.xidach.large");
    expect([...img.data]).toEqual([...drawXidachLargeSet().data]);
    const solid = (dx: number, dy: number) => {
      for (let y = 16 + dy * 32; y < 16 + (dy + 1) * 32; y++) {
        for (let x = dx * 32; x < (dx + 1) * 32; x++) {
          if (img.data[(y * img.w + x) * 4 + 3] !== 0) return true;
        }
      }
      return false;
    };
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 7; dx++) {
        expect(solid(dx, dy), `${dx},${dy}`).toBe(footprintBlocks("table.xidach.large", dx, dy));
      }
    }
  });

  // SIM-302.1: the packer leaves out a variant without art silently (pack.mjs), so every part is named here.
  it("every part of the large set is the export frame, pixel equal to xidach.mjs", () => {
    const sources = (json as { meta: { sources: Record<string, string> } }).meta.sources;
    const parts = Object.entries(drawXidachParts());
    expect(parts.map(([part]) => `table.xidach.large.${part}`)).toEqual(SIM_302_1_KEYS);
    for (const [part, img] of parts) {
      const key = `table.xidach.large.${part}`;
      expect(json.frames[key], key).toBeDefined();
      expect(sources[key], key).toBe("export");
      expect([...cut(key).data], key).toEqual([...img.data]);
    }
  });

  it("every pre-SIM-302.1 frame is unchanged, but the large set that got its art", () => {
    const before = JSON.parse(
      readFileSync("scripts/sprites/fixtures/atlas-before-sim-302-1.json", "utf8"),
    ) as Record<string, Frame & { tiles: number[]; blocks: boolean; source: string; sha: string }>;
    expect(
      Object.keys(json.frames)
        .filter((k) => !(k in before))
        .sort(),
    ).toEqual([...SIM_302_1_KEYS].sort());
    for (const [key, b] of Object.entries(before)) {
      if (key === "table.xidach.large") continue;
      const f = json.frames[key];
      expect(f, key).toBeDefined();
      expect([f.w, f.h, f.anchor, f.head, f.tiles, f.blocks], key).toEqual([
        b.w,
        b.h,
        b.anchor,
        b.head,
        b.tiles,
        b.blocks,
      ]);
      expect(json.meta.sources[key], key).toBe(b.source);
      expect(frameDigest(atlas, f), key).toBe(b.sha);
    }
  });
});
