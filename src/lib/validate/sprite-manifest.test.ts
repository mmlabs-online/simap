import { describe, expect, it } from "vitest";
import { FRAME_KEYS, LAYERS, REGISTRY, REQUIRED_FRAME_KEYS } from "@/lib/sprites/registry";
import { validateSpriteManifest } from "./sprite-manifest";

const ATLAS = { w: 1024, h: 1024 };

function build(): Record<string, any> {
  const frames: Record<string, unknown> = {};
  FRAME_KEYS.forEach((key, i) => {
    frames[key] = {
      x: (i % 500) * 2,
      y: Math.floor(i / 500) * 2,
      w: 1,
      h: 1,
      anchor: [0, 0],
      tiles: REGISTRY[key].tiles ?? [1, 1],
      blocks: REGISTRY[key].blocks,
    };
  });
  return { tile: 32, frames, layers: [...LAYERS] };
}

const errorsOf = (json: unknown) => {
  const r = validateSpriteManifest(json, ATLAS);
  return r.ok ? [] : r.errors;
};

describe("validateSpriteManifest", () => {
  it("accepts a minimal manifest with every registry frame", () => {
    expect(validateSpriteManifest(build(), ATLAS).ok).toBe(true);
  });

  it("optional keys may be absent or present", () => {
    const optional = FRAME_KEYS.filter((k) => REGISTRY[k].optional || REGISTRY[k].artOf);
    expect(optional.length).toBeGreaterThan(0);
    const m = build();
    for (const k of optional) delete m.frames[k];
    expect(Object.keys(m.frames).sort()).toEqual([...REQUIRED_FRAME_KEYS]);
    expect(validateSpriteManifest(m, ATLAS).ok).toBe(true);
    expect(validateSpriteManifest(build(), ATLAS).ok).toBe(true);
  });

  it("head is accepted on avatar.body.*, refused elsewhere and when not a pair of integers", () => {
    const m = build();
    m.frames["avatar.body.sit.s"].head = [5, -3];
    expect(validateSpriteManifest(m, ATLAS).ok).toBe(true);
    m.frames["avatar.shirt.front"].head = [1, 1];
    expect(errorsOf(m)).toEqual([
      { path: "frames.avatar.shirt.front.head", message: "head is only allowed on avatar.body.*" },
    ]);
    for (const bad of [[1], [1.5, 2], "1,2", [1, 2, 3]]) {
      const b = build();
      b.frames["avatar.body.front"].head = bad;
      expect(errorsOf(b)).toEqual([
        { path: "frames.avatar.body.front.head", message: "must be a pair of integers" },
      ]);
    }
  });

  it("rejects an unknown frame key", () => {
    const m = build();
    m.frames["desk.bogus.s"] = m.frames["desk.single.s"];
    expect(errorsOf(m)).toContainEqual({ path: "frames.desk.bogus.s", message: "unknown key" });
  });

  it("rejects a frame outside the atlas (x+w > atlas.w, y+h > atlas.h, negative x)", () => {
    const m = build();
    m.frames["sofa"].x = 1023;
    m.frames["sofa"].w = 2;
    m.frames["plant.large"].y = 1023;
    m.frames["plant.large"].h = 2;
    m.frames["plant.small"].x = -1;
    expect(errorsOf(m).map((e) => e.path)).toEqual(
      expect.arrayContaining(["frames.sofa", "frames.plant.large", "frames.plant.small.x"]),
    );
  });

  it("rejects a directional group missing one direction (desk.single.w removed)", () => {
    const m = build();
    delete m.frames["desk.single.w"];
    const e = errorsOf(m);
    expect(e).toHaveLength(1);
    expect(e[0].message).toContain('direction "w"');
  });

  it("rejects a missing non-directional frame", () => {
    const m = build();
    delete m.frames["sofa"];
    expect(errorsOf(m)).toEqual([{ path: "frames.sofa", message: "missing frame" }]);
  });

  it("rejects tile != 32, wrong or reordered layers, bad geometry and blocks", () => {
    const m = build();
    m.tile = 16;
    m.layers = [...LAYERS].reverse();
    expect(errorsOf(m).map((e) => e.path)).toEqual(["tile", "layers"]);
    const g = build();
    g.frames["sofa"].w = 0;
    g.frames["sofa"].h = 1.5;
    g.frames["sofa"].anchor = [0.5, 0];
    g.frames["sofa"].tiles = [0, 1];
    g.frames["sofa"].blocks = "yes";
    expect(errorsOf(g).map((e) => e.path)).toEqual(
      expect.arrayContaining([
        "frames.sofa.w",
        "frames.sofa.h",
        "frames.sofa.anchor",
        "frames.sofa.tiles",
        "frames.sofa.blocks",
      ]),
    );
  });

  it("rejects frame tiles that differ from the registry", () => {
    const m = build();
    m.frames["desk.single.s"].tiles = [1, 1];
    expect(errorsOf(m)).toEqual([
      { path: "frames.desk.single.s.tiles", message: "must match the registry footprint 2x1" },
    ]);
  });

  it("accepts negative anchors and an optional meta object; rejects unknown top-level fields", () => {
    const m = build();
    m.frames["sofa"].anchor = [-2, -21];
    m.meta = { generator: "x", version: "y", sources: {} };
    expect(validateSpriteManifest(m, ATLAS).ok).toBe(true);
    m.extra = 1;
    expect(errorsOf(m)).toContainEqual({ path: "extra", message: "unknown top-level field" });
  });

  it("returns all errors with paths, never throws on garbage input (null, array, string)", () => {
    for (const bad of [null, [], "x", 3, {}]) {
      expect(validateSpriteManifest(bad, ATLAS).ok).toBe(false);
    }
    expect(errorsOf({ tile: 32, frames: {}, layers: [] }).length).toBeGreaterThan(50);
  });

  describe("states and anim (GAME-009)", () => {
    const withAmbient = () => {
      const m = build();
      m.frames["device.monitor.s"].states = { on: "device.monitor.s.on" };
      m.frames["prop.mug"].anim = {
        mode: "over",
        frames: ["fx.steam.0", "fx.steam.1"],
        ms: 250,
        offset: [4, -8],
      };
      return m;
    };
    const paths = (m: unknown) => errorsOf(m).map((e) => e.path);

    it("a manifest without states/anim validates as before", () => {
      expect(errorsOf(build())).toEqual([]);
    });

    it("valid states/anim validate", () => {
      expect(errorsOf(withAmbient())).toEqual([]);
      const m = withAmbient();
      m.frames["prop.mug"].anim = {
        mode: "replace",
        frames: ["prop.mug", "fx.steam.0"],
        ms: 10000,
      };
      expect(errorsOf(m)).toEqual([]);
    });

    const badAnim = (name: string, patch: Record<string, unknown>) =>
      it(`rejects anim: ${name}`, () => {
        const m = withAmbient();
        Object.assign(m.frames["prop.mug"].anim, patch);
        expect(paths(m).length).toBeGreaterThan(0);
        expect(paths(m).every((p) => p.startsWith("frames.prop.mug.anim"))).toBe(true);
      });
    badAnim("unknown field", { speed: 1 });
    badAnim("mode", { mode: "loop" });
    badAnim("one frame", { frames: ["fx.steam.0"] });
    badAnim("nine frames", { frames: Array(9).fill("fx.steam.0") });
    badAnim("frame not in frames", { frames: ["fx.steam.0", "fx.nope"] });
    badAnim("frame of another base", { frames: ["fx.steam.0", "device.monitor.s.on"] });
    badAnim("over frame 0 = base", { frames: ["prop.mug", "fx.steam.0"] });
    badAnim("ms not an integer", { ms: 250.5 });
    badAnim("ms below 125", { ms: 100 });
    badAnim("ms not a multiple of 125", { ms: 200 });
    badAnim("ms above 10000", { ms: 10125 });
    badAnim("offset not a pair", { offset: [1] });
    badAnim("offset not integers", { offset: [1.5, 0] });
    badAnim("offset out of range", { offset: [65, 0] });

    it("rejects states.on missing or not a variant of the base, and extra fields", () => {
      for (const states of [{}, { on: "fx.steam.0" }, { on: "device.monitor.n.on" }, { on: "x" }]) {
        const m = withAmbient();
        m.frames["device.monitor.s"].states = states;
        expect(paths(m)).toContain("frames.device.monitor.s.states.on");
      }
      const m = withAmbient();
      m.frames["device.monitor.s"].states = { on: "device.monitor.s.on", off: "x" };
      expect(paths(m)).toEqual(["frames.device.monitor.s.states.off"]);
    });

    it("rejects states/anim on a variant and on avatar.*", () => {
      for (const key of ["fx.steam.0", "avatar.body.stand.s"]) {
        const m = withAmbient();
        m.frames[key].anim = m.frames["prop.mug"].anim;
        expect(paths(m)).toContain(`frames.${key}`);
      }
    });
  });
});
