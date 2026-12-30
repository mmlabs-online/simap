import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FRAME_KEYS, REGISTRY } from "../../src/lib/sprites/registry";
import { HAIR_STYLE_IDS } from "./metrocity.mjs";
import { PET_KEYS } from "./pets.mjs";
import { WARDROBE_KEYS } from "./wardrobe.mjs";

// Style guide section 7 keys; directional groups are listed by their base key.
const SECTION_7 = [
  "floor.carpet",
  "floor.tet.blossom",
  "floor.tet.red",
  "decor.tet.banhchung",
  "decor.tet.caudoi",
  "decor.tet.lantern",
  "floor.carpet.alt",
  "floor.lavender",
  "floor.wood",
  "floor.mint",
  "floor.sky",
  "floor.sand",
  "floor.peach",
  "floor.grey",
  "floor.xmas.plaid",
  "floor.xmas.snow",
  "floor.xmas.candycane",
  "floor.xmas.pine",
  "floor.newyear.night",
  "floor.newyear.confetti",
  "floor.newyear.gold2027",
  "floor.xmas.holly",
  "floor.xmas.holly.sparse",
  "floor.winter.frost",
  "floor.newyear.frost2027",
  "floor.xmas.gingerbread",
  "floor.xmas.gingerbread.house",
  "wall.top",
  "wall.face",
  "wall.face.shade",
  "wall.base",
  "wall.corner.nw",
  "wall.corner.ne",
  "wall.corner.sw",
  "wall.corner.se",
  "door",
  "window.double",
  "partition.glass",
  "desk.single",
  "desk.pair",
  "chair.office",
  "device.monitor",
  "device.monitor.dual",
  "device.pc",
  "device.laptop",
  "device.phone",
  "device.other",
  "prop.keyboard",
  "prop.mouse",
  "prop.mug",
  "prop.papers",
  "cabinet.filing",
  "shelf.books",
  "rack.server",
  "table.meeting",
  "table.coffee",
  "sofa",
  "whiteboard",
  "lamp.floor",
  "plant.small",
  "plant.large",
  "plant.cactus",
  "plant.tall",
  "rug",
  "picture.wall",
  "counter.coffee",
  "decor.tet.dao",
  "decor.tet.goat",
  "decor.tet.mai",
  "decor.tet.mam",
  "decor.tet.phao",
  "decor.tet.quat",
  "decor.xmas.santa",
  "decor.xmas.snowman",
  "decor.xmas.snowqueen",
  "decor.xmas.tree",
  "scene.tet",
  "scene.tet.bench",
  "stairs",
  "elevator",
  "marker.blocked",
  "label.sign",
  "state.cannot",
  "state.pending",
  "state.mine.tint",
  "avatar.body.front",
  "avatar.body.back",
  "avatar.hair.1.front",
  "avatar.hair.2.front",
  "avatar.hair.3.front",
  "avatar.hair.1.back",
  "avatar.hair.2.back",
  "avatar.hair.3.back",
  "avatar.shirt.front",
  "avatar.shirt.back",
];

describe("sprite registry", () => {
  it("every directional group has exactly n/e/s/w and e/w tiles are s/n tiles swapped", () => {
    const groups = new Map<string, Record<string, string>>();
    for (const key of FRAME_KEYS) {
      const d = REGISTRY[key].dir;
      if (!d) continue;
      expect(key.endsWith(`.${d}`)).toBe(true);
      const base = key.slice(0, -2);
      groups.set(base, { ...groups.get(base), [d]: key });
    }
    expect(groups.size).toBeGreaterThan(0);
    for (const [base, dirs] of groups) {
      if (base === "sofa") {
        // SIM-252: the sofa is the one exception. Plain `sofa` is the south art (dir null); only e/w are directional.
        expect(Object.keys(dirs).sort(), base).toEqual(["e", "w"]);
        expect(REGISTRY.sofa.dir).toBeNull();
        const s = REGISTRY.sofa.tiles!;
        expect(REGISTRY[dirs.e].tiles).toEqual([s[1], s[0]]);
        expect(REGISTRY[dirs.w].tiles).toEqual([s[1], s[0]]);
        continue;
      }
      expect(Object.keys(dirs).sort(), base).toEqual(["e", "n", "s", "w"]);
      const s = REGISTRY[dirs.s].tiles;
      expect(REGISTRY[dirs.n].tiles).toEqual(s);
      if (s) {
        expect(REGISTRY[dirs.e].tiles).toEqual([s[1], s[0]]);
        expect(REGISTRY[dirs.w].tiles).toEqual([s[1], s[0]]);
      }
    }
  });

  it("registry contains every §7 key (list quoted in the test) except scene.signin", () => {
    for (const key of SECTION_7) {
      expect(REGISTRY[key] ?? REGISTRY[`${key}.s`], key).toBeDefined();
    }
    expect(FRAME_KEYS).not.toContain("scene.signin");
  });

  it("headroom is set only on decor.tet.dao, decor.tet.mai, decor.xmas.tree and the two scenes (64)", () => {
    const set = FRAME_KEYS.filter((k) => REGISTRY[k].headroom !== undefined);
    expect(set).toEqual([
      "decor.tet.dao",
      "decor.tet.mai",
      "decor.xmas.tree",
      "scene.tet",
      "scene.tet.bench",
    ]);
    for (const k of set) expect(REGISTRY[k].headroom, k).toBe(64);
  });

  it("sprite-map keys and footprints match the registry", () => {
    const map = JSON.parse(readFileSync("assets/art/sprite-map.json", "utf8"));
    const keys = Object.keys(map.sprites);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(REGISTRY[key], key).toBeDefined();
      expect(map.sprites[key].tiles, key).toEqual(REGISTRY[key].tiles ?? [1, 1]);
    }
  });

  it("optional keys are exactly the VIS-01, GAME-005, GAME-006, GAME-007, GAME-011, GAME-016, SIM-090.2, SIM-090.3 and GAME-038 keys, dir null, layer avatar", () => {
    const want: string[] = ["avatar.shadow"];
    for (const l of ["body", "shirt"]) {
      want.push(`avatar.${l}.stand.w`);
      for (const d of "nesw") for (const f of [2, 3]) want.push(`avatar.${l}.walk.${d}.${f}`);
    }
    for (const d of "nesw") want.push(`avatar.head.${d}`, `avatar.head.blink.${d}`);
    for (const s of [1, 2, 3]) want.push(`avatar.hair.${s}.w`);
    for (const s of HAIR_STYLE_IDS.filter((i) => i > 3))
      for (const d of "nesw") want.push(`avatar.hair.${s}.${d}`);
    for (const l of ["body", "shirt"])
      for (const a of ["sit", "stand"]) for (const d of "nes") want.push(`avatar.${l}.${a}.${d}`);
    for (const s of [1, 2, 3]) for (const d of "nes") want.push(`avatar.hair.${s}.${d}`);
    for (const l of ["body", "shirt"]) {
      want.push(`avatar.${l}.sit.w`);
      for (const d of "nesw") want.push(`avatar.${l}.type.${d}.1`, `avatar.${l}.trans.${d}`);
    }
    for (const l of ["body", "shirt"])
      for (const f of [0, 1]) want.push(`avatar.${l}.wave.s.${f}`, `avatar.${l}.sitwave.s.${f}`);
    want.push(...WARDROBE_KEYS, ...PET_KEYS);
    const variants = FRAME_KEYS.filter((k) => REGISTRY[k].variantOf);
    want.push(...variants);
    const optional = FRAME_KEYS.filter((k) => REGISTRY[k].optional);
    expect(optional).toEqual(want.sort());
    for (const k of optional) {
      expect(REGISTRY[k].dir, k).toBeNull();
      if (!REGISTRY[k].variantOf) expect(REGISTRY[k].layer, k).toBe("avatar");
    }
  });

  it("variant keys: variantOf names a non-variant key, optional, dir null, same layer and tiles as the base; base states/anim reference only its own variants", () => {
    const variants = FRAME_KEYS.filter((k) => REGISTRY[k].variantOf);
    expect(variants).toEqual([
      "device.monitor.e.on",
      "device.monitor.n.on",
      "device.monitor.s.on",
      "device.monitor.w.on",
      "fx.steam.0",
      "fx.steam.1",
      "fx.steam.2",
      "machine.tug.on.buffalo",
      "machine.tug.on.cat",
      "machine.tug.on.dragon",
      "machine.tug.on.elephant",
      "machine.tug.on.monkey",
      // SIM-302.1: the parts of the 7 x 5 set, each with its own footprint inside it.
      "table.xidach.large.chair-e",
      "table.xidach.large.chair-n",
      "table.xidach.large.chair-n-back",
      "table.xidach.large.chair-s",
      "table.xidach.large.chair-w",
      "table.xidach.large.top",
    ]);
    for (const k of variants) {
      const v = REGISTRY[k];
      const base = REGISTRY[v.variantOf!];
      expect(base, k).toBeDefined();
      expect(base.variantOf, k).toBeUndefined();
      expect([v.optional, v.dir, v.layer], k).toEqual([true, null, base.layer]);
      const part = v.variantOf === "table.xidach.large";
      if (!part) expect(v.tiles, k).toEqual(base.tiles);
      else expect(v.tiles![0] <= base.tiles![0] && v.tiles![1] <= base.tiles![1], k).toBe(true);
      expect(v.states ?? v.anim, k).toBeUndefined();
    }
    for (const [k, e] of Object.entries(REGISTRY)) {
      const named = [...(e.states ? [e.states.on] : []), ...(e.anim?.frames ?? [])];
      for (const n of named) {
        if (e.anim?.mode === "replace" && n === k) continue;
        expect(REGISTRY[n]?.variantOf, `${k} -> ${n}`).toBe(k);
      }
    }
  });

  it("artOf keys are exactly chair.public.{e,n,s,w}, each borrowing an existing plain key of the same dir and size (GAME-026)", () => {
    const keys = FRAME_KEYS.filter((k) => REGISTRY[k].artOf);
    expect(keys).toEqual(["e", "n", "s", "w"].map((d) => `chair.public.${d}`));
    for (const k of keys) {
      const e = REGISTRY[k];
      const src = REGISTRY[e.artOf!];
      expect(src, k).toBeDefined();
      expect(src.artOf, k).toBeUndefined();
      expect([src.dir, src.tiles], k).toEqual([e.dir, e.tiles]);
      expect(e.optional, k).toBeUndefined();
    }
  });
});
