import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  HAIR_STYLES,
  WALK_DIRS,
  WALK_STEPS,
  avatarFrames,
  avatarWalkFrames,
  type AvatarLook,
} from "./avatar";
import {
  SLOTS,
  characterOps,
  fromAvatarLook,
  hasTransition,
  hasWave,
  resolveCharacter,
  restPose,
  toFrameOps,
  walkKeyFrame,
  viewPose,
  withLoadedItems,
  type CharacterLook,
  type Pose,
} from "./character";
import type { SpriteFrame, SpriteManifest } from "./types";
import { DRAFT_SHEET_ID, parseUploadedItemKey } from "./wardrobe";

type F = Partial<SpriteFrame>;
const frame = (f: F = {}): SpriteFrame => ({
  x: 0,
  y: 0,
  w: 24,
  h: 24,
  anchor: [0, 0],
  tiles: [1, 1],
  blocks: false,
  ...f,
});
const mf = (frames: Record<string, F>): SpriteManifest => ({
  tile: 32,
  layers: ["floor", "wall", "shadow", "furniture", "avatar", "overlay"],
  frames: Object.fromEntries(Object.entries(frames).map(([k, v]) => [k, frame(v)])),
});

const FULL: CharacterLook = {
  skin: "#s",
  hair: "#h",
  style: 2,
  top: { item: "tee", colour: "#t" },
  pants: { item: "jeans", colour: "#p" },
  face: "smile",
  headwear: { item: "cap", hairMode: "full" },
  hand: "mug",
};
const SIT_S: Pose = { anim: "sit", dir: "s", frame: 0 };
const BASE: CharacterLook = {
  ...FULL,
  pants: null,
  face: null,
  headwear: null,
  hand: null,
  top: null,
};

const FULL_FRAMES: Record<string, F> = {
  "avatar.shadow": {},
  "avatar.body.sit.s": {},
  "avatar.pants.jeans.sit.s": {},
  "avatar.top.tee.sit.s": {},
  "avatar.head.s": {},
  "avatar.face.smile.s": {},
  "avatar.hair.2.s": {},
  "avatar.headwear.cap.s": {},
  "avatar.hand.mug.sit.s": {},
};

const keys = (m: SpriteManifest, look: CharacterLook, pose: Pose) =>
  characterOps(look, pose, m).map((o) => o.key);

describe("characterOps", () => {
  it("draws slots in VIS-01 order", () => {
    const ops = characterOps(FULL, SIT_S, mf(FULL_FRAMES));
    expect(ops.map((o) => o.slot)).toEqual([...SLOTS]);
  });

  it("an empty slot or a slot with no frame draws nothing", () => {
    const m = mf(FULL_FRAMES);
    const r = resolveCharacter(
      { ...FULL, pants: null, face: null, headwear: null, hand: null },
      SIT_S,
      m,
    );
    expect(r.ops.map((o) => o.slot)).toEqual(["shadow", "body", "top", "head", "hair"]);
    delete m.frames["avatar.head.s"];
    const r2 = resolveCharacter(BASE, SIT_S, m);
    expect(r2.ops.map((o) => o.slot)).not.toContain("head");
    expect(r2.missing).toEqual([]);
  });

  it("head layers sit at body top-left + head anchor", () => {
    const m = mf({
      ...FULL_FRAMES,
      "avatar.body.sit.s": { anchor: [2, 1], w: 24, head: [5, -3] },
      "avatar.head.s": { anchor: [9, 9] },
      "avatar.face.smile.s": { anchor: [8, 8] },
      "avatar.hair.2.s": { anchor: [7, 7] },
      "avatar.headwear.cap.s": { anchor: [6, 6] },
    });
    const ops = characterOps(FULL, SIT_S, m);
    for (const slot of ["head", "face", "hair", "headwear"]) {
      const o = ops.find((x) => x.slot === slot)!;
      expect([o.dx, o.dy], slot).toEqual([7, -2]);
    }
  });

  it("no head anchor keeps each layer's own anchor (today's full-cell art)", () => {
    const m = mf({
      ...FULL_FRAMES,
      "avatar.body.sit.s": { anchor: [2, 1] },
      "avatar.head.s": { anchor: [9, 4] },
      "avatar.hair.2.s": { anchor: [7, 3] },
    });
    const ops = characterOps(FULL, SIT_S, m);
    expect(ops.find((o) => o.slot === "head")).toMatchObject({ dx: 9, dy: 4 });
    expect(ops.find((o) => o.slot === "hair")).toMatchObject({ dx: 7, dy: 3 });
  });

  it("w mirrors e (flip, x = 32 - x - w)", () => {
    const m = mf({ "avatar.body.walk.e.1": { anchor: [2, 2], w: 24 } });
    const ops = characterOps(BASE, { anim: "walk", dir: "w", frame: 1 }, m);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ key: "avatar.body.walk.e.1", flip: true, dx: 6, dy: 2 });
    const e = characterOps(BASE, { anim: "walk", dir: "e", frame: 1 }, m);
    expect(e[0]).toMatchObject({ flip: false, dx: 2 });
  });

  it("mirrored head anchor", () => {
    const m = mf({
      "avatar.body.walk.e.1": { anchor: [2, 2], w: 24, head: [6, 1] },
      "avatar.hair.2.e": { w: 12 },
    });
    const at = (dir: "e" | "w") =>
      characterOps(BASE, { anim: "walk", dir, frame: 1 }, m).map((o) => [o.slot, o.dx, o.flip]);
    expect(at("e")).toEqual([
      ["body", 2, false],
      ["hair", 8, false],
    ]);
    expect(at("w")).toEqual([
      ["body", 6, true],
      ["hair", 12, true],
    ]);
  });

  it("a w override wins", () => {
    const m = mf({
      "avatar.body.walk.e.1": { anchor: [2, 2], w: 24, head: [6, 1] },
      "avatar.body.walk.w.1": { anchor: [4, 2], w: 24, head: [3, 1] },
      "avatar.hair.2.e": { w: 12 },
    });
    const ops = characterOps(BASE, { anim: "walk", dir: "w", frame: 1 }, m);
    expect(ops[0]).toMatchObject({ key: "avatar.body.walk.w.1", flip: false, dx: 4 });
    expect(ops[1]).toMatchObject({ key: "avatar.hair.2.e", flip: true, dx: 13 });
  });

  it("a flipped wide head layer on an unflipped body mirrors by its own width", () => {
    const m = mf({
      "avatar.body.stand.e": { anchor: [0, 0], w: 32, head: [8, 1] },
      "avatar.body.stand.w": { anchor: [0, 0], w: 32, head: [8, 1] },
      "avatar.head.e": { w: 16 },
      "avatar.head.w": { w: 16 },
      "avatar.headwear.cap.e": { w: 19 },
    });
    const look: CharacterLook = { ...BASE, headwear: { item: "cap", hairMode: "full" } };
    const at = (dir: "e" | "w") =>
      resolveCharacter(look, { anim: "stand", dir, frame: 0 }, m).ops.filter(
        (o) => o.slot === "head" || o.slot === "headwear",
      );
    const [headE, hatE] = at("e");
    expect(headE).toMatchObject({ flip: false, dx: 8 });
    expect(hatE).toMatchObject({ key: "avatar.headwear.cap.e", flip: false, dx: 8, dy: 1 });
    const [headW, hatW] = at("w");
    expect(headW).toMatchObject({ key: "avatar.head.w", flip: false, dx: 8 });
    expect(hatW).toMatchObject({ key: "avatar.headwear.cap.e", flip: true, dx: 5, dy: 1 });
  });

  it("fallback chain: item pose -> item base pose -> base pose -> base stand", () => {
    const frames: Record<string, F> = {
      "avatar.top.tee.walk.e.1": {},
      "avatar.top.tee.stand.e": {},
      "avatar.shirt.walk.e.1": {},
      "avatar.shirt.stand.e": {},
    };
    const walk: Pose = { anim: "walk", dir: "e", frame: 1 };
    const top = (m: Record<string, F>) =>
      resolveCharacter({ ...BASE, top: { item: "tee", colour: "#t" } }, walk, mf(m)).ops[0]?.key;
    const order = Object.keys(frames);
    for (const k of order) {
      expect(top(frames)).toBe(k);
      delete frames[k];
    }
    expect(top(frames)).toBeUndefined();
  });

  it("sit.s/sit.n alias front/back; new key wins when present", () => {
    const m = mf({ "avatar.body.front": {}, "avatar.body.back": {} });
    expect(keys(m, BASE, SIT_S)).toEqual(["avatar.body.front"]);
    expect(keys(m, BASE, { anim: "sit", dir: "n", frame: 0 })).toEqual(["avatar.body.back"]);
    m.frames["avatar.body.sit.s"] = frame();
    expect(keys(m, BASE, SIT_S)).toEqual(["avatar.body.sit.s"]);
  });

  it("walk key missing falls back to stand, then to today's seated view (front, back for n)", () => {
    const m = mf({ "avatar.body.front": {}, "avatar.body.back": {} });
    const walk = (dir: "n" | "e" | "s"): Pose => ({ anim: "walk", dir, frame: 0 });
    expect(keys(m, BASE, walk("e"))).toEqual(["avatar.body.front"]);
    expect(keys(m, BASE, walk("n"))).toEqual(["avatar.body.back"]);
    m.frames["avatar.body.stand.e"] = frame();
    expect(keys(m, BASE, walk("e"))).toEqual(["avatar.body.stand.e"]);
  });

  it("direction-only hair: dir key -> legacy walk key -> front/back", () => {
    const m = mf({ "avatar.hair.2.front": {}, "avatar.hair.2.back": {} });
    const walk: Pose = { anim: "walk", dir: "e", frame: 1 };
    const hair = (p: Pose) => characterOps(BASE, p, m).find((o) => o.slot === "hair")?.key;
    expect(hair(walk)).toBe("avatar.hair.2.front");
    expect(hair({ ...walk, dir: "n" })).toBe("avatar.hair.2.back");
    m.frames["avatar.hair.2.walk.e.1"] = frame();
    expect(hair(walk)).toBe("avatar.hair.2.walk.e.1");
    m.frames["avatar.hair.2.e"] = frame();
    expect(hair(walk)).toBe("avatar.hair.2.e");
  });

  it("exhausted body chain: no body op, missing = [avatar.body.sit.s], no throw", () => {
    const look = { ...BASE, top: { item: null, colour: "#t" } };
    const r = resolveCharacter(look, SIT_S, mf({ "avatar.shirt.sit.s": {} }));
    expect(r.ops.map((o) => o.slot)).toEqual(["top"]);
    expect(r.missing).toEqual(["avatar.body.sit.s", "avatar.hair.2.s"]);
  });

  it("an empty manifest returns no ops and never throws", () => {
    const r = resolveCharacter(FULL, SIT_S, mf({}));
    expect(r.ops).toEqual([]);
    const bare = resolveCharacter(FULL, SIT_S, {} as SpriteManifest);
    expect(bare.ops).toEqual([]);
    expect(
      characterOps(FULL, SIT_S, { tile: 32, frames: { constructor: frame() } } as never),
    ).toEqual([]);
  });

  it("hair mode: full draws hair, trim draws the trim key, trim without a trim key draws no hair (not missing), hidden draws no hair", () => {
    const m = mf({ "avatar.body.sit.s": {}, "avatar.hair.2.s": {}, "avatar.hair.2.trim.s": {} });
    const mode = (hairMode: "full" | "trim" | "hidden") => ({
      ...BASE,
      headwear: { item: "cap", hairMode },
    });
    const hair = (look: CharacterLook, mm = m) =>
      resolveCharacter(look, SIT_S, mm)
        .ops.filter((o) => o.slot === "hair")
        .map((o) => o.key);
    expect(hair(mode("full"))).toEqual(["avatar.hair.2.s"]);
    expect(hair(mode("trim"))).toEqual(["avatar.hair.2.trim.s"]);
    delete m.frames["avatar.hair.2.trim.s"];
    expect(hair(mode("trim"))).toEqual([]);
    expect(resolveCharacter(mode("trim"), SIT_S, m).missing).not.toContain("avatar.hair.2.trim.s");
    expect(hair(mode("hidden"))).toEqual([]);
    expect(resolveCharacter(mode("hidden"), SIT_S, m).missing.some((k) => k.includes("hair"))).toBe(
      false,
    );
  });

  it("tints: skin on body/head, hair on hair, shirt on top, pants colour on pants; null on shadow/face/headwear/hand", () => {
    const tints = Object.fromEntries(
      characterOps(FULL, SIT_S, mf(FULL_FRAMES)).map((o) => [o.slot, o.tint]),
    );
    expect(tints).toEqual({
      shadow: null,
      body: "#s",
      pants: "#p",
      top: "#t",
      head: "#s",
      face: null,
      hair: "#h",
      headwear: null,
      hand: null,
    });
  });

  it("toFrameOps places ops at the pixel position and sets flip only when mirrored", () => {
    const m = mf({ "avatar.body.walk.e.0": { anchor: [2, 3], w: 20, h: 10 } });
    const ops = toFrameOps(characterOps(BASE, { anim: "walk", dir: "e", frame: 0 }, m), 64, 32);
    expect(ops).toEqual([
      {
        type: "frame",
        layer: "avatar",
        key: "avatar.body.walk.e.0",
        tint: "#s",
        x: 66,
        y: 35,
        w: 20,
        h: 10,
      },
    ]);
    const w = toFrameOps(characterOps(BASE, { anim: "walk", dir: "w", frame: 0 }, m), 0, 0);
    expect(w[0].flip).toBe(true);
  });
});

describe("with the committed manifest", () => {
  const committed = JSON.parse(
    readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
  ) as SpriteManifest;
  const look: AvatarLook = { skin: "#1", hair: "#2", shirt: "#3", style: 1 };

  it("the wrappers return the committed shadow, body, shirt, head and hair ops at their positions", () => {
    const check = (
      ops: ReturnType<typeof avatarFrames>,
      suffix: string,
      dir: string,
      style: number,
    ) => {
      const want = [
        ["avatar.shadow", null],
        [`avatar.body.${suffix}`, "#1"],
        [`avatar.shirt.${suffix}`, "#3"],
        [`avatar.head.${dir}`, "#1"],
        [`avatar.hair.${style}.${dir}`, "#2"],
      ];
      expect(ops.map((o) => [o.key, o.tint])).toEqual(want);
      const body = committed.frames[ops[1].key];
      for (const o of ops) {
        const f = committed.frames[o.key];
        const grouped = o.key.startsWith("avatar.head.") || o.key.startsWith("avatar.hair.");
        const at =
          grouped && body.head
            ? [body.anchor[0] + body.head[0], body.anchor[1] + body.head[1]]
            : f.anchor;
        expect([o.dx, o.dy, o.w, o.h, o.flip]).toEqual([at[0], at[1], f.w, f.h, false]);
      }
    };
    for (const style of HAIR_STYLES) {
      const l = { ...look, style };
      check(avatarFrames(l, "front", committed), "sit.s", "s", style);
      check(avatarFrames(l, "back", committed), "sit.n", "n", style);
      for (const dir of WALK_DIRS)
        for (let step = 0; step < WALK_STEPS; step++)
          check(avatarWalkFrames(l, { dir, step }, committed), `walk.${dir}.${step}`, dir, style);
    }
    expect(viewPose("front")).toEqual({ anim: "sit", dir: "s", frame: 0 });
    expect(fromAvatarLook(look).top).toEqual({ item: null, colour: "#3" });
  });
});

describe("VIS-02 poses: type, blink, side sit, stand", () => {
  const keysOf = (frames: Record<string, F>, look: CharacterLook, pose: Pose) =>
    characterOps(look, pose, mf(frames)).map((o) => `${o.slot}:${o.key}${o.flip ? ":flip" : ""}`);
  const SIT_FRAMES: Record<string, F> = {
    "avatar.body.sit.e": {},
    "avatar.head.e": {},
    "avatar.hair.2.e": {},
  };

  it("type frame 0 resolves exactly like sit", () => {
    const frames = { ...FULL_FRAMES, ...SIT_FRAMES, "avatar.body.type.e.1": {} };
    for (const dir of ["n", "e", "s", "w"] as const) {
      expect(keysOf(frames, FULL, { anim: "type", dir, frame: 0 })).toEqual(
        keysOf(frames, FULL, { anim: "sit", dir, frame: 0 }),
      );
    }
  });

  it("type frame 1: base type key when present, else the sit chain; an item without type falls back to the base type key; w mirrors e", () => {
    const sit = { anim: "sit", dir: "e", frame: 0 } as const;
    const type1 = { anim: "type", dir: "e", frame: 1 } as const;
    const base = { "avatar.body.sit.e": {}, "avatar.body.type.e.1": {} };
    expect(keysOf(base, BASE, type1)).toContain("body:avatar.body.type.e.1");
    expect(keysOf({ "avatar.body.sit.e": {} }, BASE, type1)).toEqual(
      keysOf({ "avatar.body.sit.e": {} }, BASE, sit),
    );
    const tee = { "avatar.shirt.type.e.1": {}, "avatar.shirt.sit.e": {} };
    const look: CharacterLook = { ...BASE, top: { item: "tee", colour: "#t" } };
    expect(keysOf(tee, look, type1)).toContain("top:avatar.shirt.type.e.1");
    expect(keysOf(base, look, type1)).toEqual(keysOf(base, BASE, type1));
    expect(keysOf(base, BASE, { anim: "type", dir: "w", frame: 1 })).toContain(
      "body:avatar.body.type.e.1:flip",
    );
  });

  it("blink: the head slot uses avatar.head.blink.<d> when present, else avatar.head.<d>; body keys unchanged", () => {
    const frames = { "avatar.body.sit.e": {}, "avatar.head.e": {}, "avatar.head.blink.e": {} };
    const pose: Pose = { anim: "sit", dir: "e", frame: 0 };
    expect(keysOf(frames, BASE, { ...pose, blink: true })).toContain("head:avatar.head.blink.e");
    expect(keysOf(frames, BASE, pose)).toContain("head:avatar.head.e");
    const noBlink = { "avatar.body.sit.e": {}, "avatar.head.e": {} };
    expect(keysOf(noBlink, BASE, { ...pose, blink: true })).toContain("head:avatar.head.e");
    const r = resolveCharacter(BASE, { ...pose, blink: true }, mf({ "avatar.body.sit.e": {} }));
    expect(r.missing.some((k) => k.includes("head"))).toBe(false);
    expect(keysOf(frames, BASE, { ...pose, blink: true })[0]).toBe(keysOf(frames, BASE, pose)[0]);
  });

  it("sit e/w: sit.<d>, then base stand, then legacy stand walk.<d>.0, then front; w mirrors e", () => {
    const sitE: Pose = { anim: "sit", dir: "e", frame: 0 };
    const chain = ["avatar.body.sit.e", "avatar.body.stand.e", "avatar.body.walk.e.0"];
    const all = Object.fromEntries([...chain, "avatar.body.front"].map((k) => [k, {}]));
    for (let n = 0; n < chain.length; n++) {
      const left = { ...all };
      for (const k of chain.slice(0, n)) delete left[k];
      expect(keysOf(left, BASE, sitE)).toEqual([`body:${chain[n]}`]);
    }
    const front = { "avatar.body.front": {} };
    expect(keysOf(front, BASE, sitE)).toEqual(["body:avatar.body.front"]);
    expect(keysOf({ "avatar.body.walk.e.0": {} }, BASE, { ...sitE, dir: "w" })).toEqual([
      "body:avatar.body.walk.e.0:flip",
    ]);
    expect(
      keysOf({ "avatar.body.walk.e.0": {}, "avatar.hair.2.walk.e.0": {} }, BASE, sitE),
    ).toEqual(["body:avatar.body.walk.e.0", "hair:avatar.hair.2.walk.e.0"]);
  });

  it("stand <d>: stand key, then legacy stand walk.<d>.0, for body and hair", () => {
    const stand: Pose = { anim: "stand", dir: "s", frame: 0 };
    expect(keysOf({ "avatar.body.stand.s": {}, "avatar.body.walk.s.0": {} }, BASE, stand)).toEqual([
      "body:avatar.body.stand.s",
    ]);
    expect(
      keysOf(
        { "avatar.body.walk.s.0": {}, "avatar.hair.2.walk.s.0": {}, "avatar.body.front": {} },
        BASE,
        stand,
      ),
    ).toEqual(["body:avatar.body.walk.s.0", "hair:avatar.hair.2.walk.s.0"]);
  });

  it("sit s/n keep their front/back aliases before any walk.<d>.0 step", () => {
    const frames = { "avatar.body.front": {}, "avatar.body.walk.s.0": {}, "avatar.body.back": {} };
    expect(keysOf(frames, BASE, { anim: "sit", dir: "s", frame: 0 })).toEqual([
      "body:avatar.body.front",
    ]);
    expect(keysOf(frames, BASE, { anim: "sit", dir: "n", frame: 0 })).toEqual([
      "body:avatar.body.back",
    ]);
  });

  it("walkKeyFrame: four-frame art uses the frame, 2-key art uses floor(frame / 2); w checks w then e", () => {
    const two = mf({ "avatar.body.walk.e.1": {} });
    const four = mf({ "avatar.body.walk.e.3": {}, "avatar.body.walk.w.3": {} });
    expect([0, 1, 2, 3].map((f) => walkKeyFrame(two, "e", f))).toEqual([0, 0, 1, 1]);
    expect([0, 1, 2, 3].map((f) => walkKeyFrame(four, "e", f))).toEqual([0, 1, 2, 3]);
    expect(walkKeyFrame(mf({ "avatar.body.walk.e.3": {} }), "w", 3)).toBe(3);
    expect(walkKeyFrame(four, "s", 3)).toBe(1);
    expect(walkKeyFrame(four, "e", -1)).toBe(3);
  });

  it("restPose({dir, pose}) = {anim: pose, dir, frame: 0}", () => {
    expect(restPose({ dir: "e", pose: "sit" })).toEqual({ anim: "sit", dir: "e", frame: 0 });
    expect(restPose({ dir: "n", pose: "stand" })).toEqual({ anim: "stand", dir: "n", frame: 0 });
  });
});

describe("trans pose (GAME-011)", () => {
  const keysOf = (frames: Record<string, F>, pose: Pose) =>
    characterOps(BASE, pose, mf(frames)).map((o) => `${o.slot}:${o.key}${o.flip ? ":flip" : ""}`);
  const all = (d: string) => ({
    [`avatar.body.trans.${d}`]: {
      head: [8, 3] as [number, number],
      anchor: [0, -4] as [number, number],
    },
    [`avatar.shirt.trans.${d}`]: {},
    [`avatar.head.${d}`]: {},
    [`avatar.hair.2.${d}`]: {},
    "avatar.body.stand.e": {},
  });

  it("trans resolves body and shirt trans.<d>; w uses its own key, else mirrors e; head and hair follow the body head anchor", () => {
    const look: CharacterLook = { ...BASE, top: { item: null, colour: "#t" } };
    const frames = { ...all("s"), "avatar.shirt.trans.s": {} };
    const k = characterOps(look, { anim: "trans", dir: "s", frame: 0 }, mf(frames));
    expect(k.map((o) => o.key)).toEqual(
      expect.arrayContaining(["avatar.body.trans.s", "avatar.shirt.trans.s"]),
    );
    const body = k.find((o) => o.slot === "body")!;
    for (const slot of ["head", "hair"])
      expect(
        k.find((o) => o.slot === slot),
        slot,
      ).toMatchObject({
        dx: body.dx + 8,
        dy: body.dy + 3,
      });
    const e = keysOf(all("e"), { anim: "trans", dir: "w", frame: 0 });
    expect(e).toContain("body:avatar.body.trans.e:flip");
    const own = keysOf(
      { ...all("e"), "avatar.body.trans.w": {} },
      { anim: "trans", dir: "w", frame: 0 },
    );
    expect(own).toContain("body:avatar.body.trans.w");
  });

  it("hasTransition is false for a manifest without the keys, true for the committed one", () => {
    const committed = JSON.parse(
      readFileSync("public/sprites/office.json", "utf8"),
    ) as SpriteManifest;
    expect(hasTransition(committed)).toBe(true);
    expect(hasTransition(undefined)).toBe(false);
    expect(hasTransition(mf({}))).toBe(false);
    const part = Object.fromEntries(
      Object.entries(committed.frames).filter(([k]) => k !== "avatar.shirt.trans.n"),
    );
    expect(hasTransition({ ...committed, frames: part })).toBe(false);
    const noW = Object.fromEntries(
      Object.entries(committed.frames).filter(([k]) => !k.endsWith(".trans.w")),
    );
    expect(hasTransition({ ...committed, frames: noW })).toBe(true);
  });

  const WAVE_ALL = Object.fromEntries(
    ["avatar.body", "avatar.shirt"].flatMap((p) =>
      [0, 1].map((f) => [`${p}.wave.s.${f}`, {}] as const),
    ),
  );
  const SHIRTED: CharacterLook = { ...BASE, top: { item: null, colour: "#t" } };
  const WAVE_S = (f: number): Pose => ({ anim: "wave", dir: "s", frame: f });

  it("wave pose resolves avatar.body.wave.s.<f> and avatar.shirt.wave.s.<f>, head at the stand head spot", () => {
    const m = mf({
      ...WAVE_ALL,
      "avatar.body.wave.s.1": { head: [8, 1] },
      "avatar.head.s": { w: 16 },
      "avatar.body.stand.s": {},
    });
    for (const f of [0, 1]) {
      const ops = characterOps(SHIRTED, WAVE_S(f), m);
      expect(ops.map((o) => o.key)).toContain(`avatar.body.wave.s.${f}`);
      expect(ops.map((o) => o.key)).toContain(`avatar.shirt.wave.s.${f}`);
    }
    const head = characterOps(SHIRTED, WAVE_S(1), m).find((o) => o.slot === "head")!;
    expect([head.dx, head.dy]).toEqual([8, 1]);
  });

  it("wave pose falls back to stand.s keys when the manifest has no wave keys", () => {
    const m = mf({ "avatar.body.stand.s": {}, "avatar.shirt.stand.s": {} });
    expect(keys(m, SHIRTED, WAVE_S(1))).toEqual(["avatar.body.stand.s", "avatar.shirt.stand.s"]);
  });

  const SIT_WAVE_ALL = Object.fromEntries(
    ["avatar.body", "avatar.shirt"].flatMap((p) =>
      [0, 1].map((f) => [`${p}.sitwave.s.${f}`, {}] as const),
    ),
  );
  const SITWAVE_S = (f: number): Pose => ({ anim: "sitwave", dir: "s", frame: f });

  it("sitwave pose resolves avatar.body.sitwave.s.<f> and avatar.shirt.sitwave.s.<f>, head at the sit.s head spot", () => {
    const m = mf({
      ...SIT_WAVE_ALL,
      "avatar.body.sitwave.s.1": { head: [8, 4] },
      "avatar.head.s": { w: 16 },
      "avatar.body.sit.s": {},
    });
    for (const f of [0, 1]) {
      const ks = keys(m, SHIRTED, SITWAVE_S(f));
      expect(ks).toContain(`avatar.body.sitwave.s.${f}`);
      expect(ks).toContain(`avatar.shirt.sitwave.s.${f}`);
    }
    const head = characterOps(SHIRTED, SITWAVE_S(1), m).find((o) => o.slot === "head")!;
    expect([head.dx, head.dy]).toEqual([8, 4]);
  });

  it("sitwave pose falls back to sit.s keys (never stand) when the manifest has no sitwave keys; pants resolve to sit keys", () => {
    const m = mf({
      "avatar.body.sit.s": {},
      "avatar.shirt.sit.s": {},
      "avatar.pants.jeans.sit.s": {},
      "avatar.body.stand.s": {},
      "avatar.shirt.stand.s": {},
    });
    expect(keys(m, SHIRTED, SITWAVE_S(1))).toEqual(["avatar.body.sit.s", "avatar.shirt.sit.s"]);
    const pants: CharacterLook = { ...SHIRTED, pants: { item: "jeans", colour: "#p" } };
    expect(keys(m, pants, SITWAVE_S(0))).toContain("avatar.pants.jeans.sit.s");
  });

  it("hasWave(look, m, 'sitwave'): committed manifest and base look, wardrobe top, hand item, empty manifest; the default is the standing wave", () => {
    const committed = JSON.parse(
      readFileSync("public/sprites/office.json", "utf8"),
    ) as SpriteManifest;
    expect(hasWave(SHIRTED, committed, "sitwave")).toBe(true);
    expect(hasWave(BASE, committed, "sitwave")).toBe(true);
    expect(hasWave({ ...BASE, top: { item: "casual", colour: "#t" } }, committed, "sitwave")).toBe(
      false,
    );
    expect(hasWave({ ...BASE, hand: "mug" }, committed, "sitwave")).toBe(false);
    expect(hasWave(SHIRTED, mf({}), "sitwave")).toBe(false);
    expect(hasWave(SHIRTED, undefined, "sitwave")).toBe(false);
    expect(hasWave(SHIRTED, mf(WAVE_ALL), "sitwave")).toBe(false);
    expect(hasWave(SHIRTED, mf(SIT_WAVE_ALL))).toBe(false);
  });

  it("hasWave: committed manifest and base look, wardrobe top, hand item, empty and unloaded uploads", () => {
    const committed = JSON.parse(
      readFileSync("public/sprites/office.json", "utf8"),
    ) as SpriteManifest;
    expect(hasWave(SHIRTED, committed)).toBe(true);
    expect(hasWave(BASE, committed)).toBe(true);
    expect(hasWave({ ...BASE, top: { item: "casual", colour: "#t" } }, committed)).toBe(false);
    expect(hasWave({ ...BASE, hand: "mug" }, committed)).toBe(false);
    expect(hasWave(SHIRTED, mf({}))).toBe(false);
    expect(hasWave(SHIRTED, undefined)).toBe(false);
    const m = mf({ ...WAVE_ALL, "avatar.top.tee.wave.s.0": {}, "avatar.top.tee.wave.s.1": {} });
    expect(hasWave({ ...BASE, top: { item: "tee", colour: "#t" } }, m)).toBe(true);
    const up = "u-00000000-0000-4000-8000-000000000001-3";
    expect(hasWave({ ...BASE, top: { item: up, colour: "#t" } }, m)).toBe(true);
  });
});

describe("withLoadedItems (GAME-024)", () => {
  const UP = "u-00000000-0000-4000-8000-000000000001-3";
  const UPLOADED: CharacterLook = {
    ...FULL,
    top: { item: UP, colour: "#t" },
    pants: { item: UP, colour: "#p" },
    face: UP,
    headwear: { item: UP, hairMode: "trim" },
    hand: null,
  };
  const frames = (extra: Record<string, F> = {}) =>
    mf({
      "avatar.shadow": {},
      "avatar.body.sit.s": {},
      "avatar.shirt.sit.s": {},
      "avatar.head.s": {},
      "avatar.hair.2.s": {},
      "avatar.hair.2.trim.s": {},
      ...extra,
    });

  it("an uploaded key with no frames is dropped: face and headwear empty, top and pants base with colour kept", () => {
    const m = frames();
    const out = withLoadedItems(UPLOADED, m);
    expect(out.face).toBeNull();
    expect(out.headwear).toBeNull();
    expect(out.top).toEqual({ item: null, colour: "#t" });
    expect(out.pants).toEqual({ item: null, colour: "#p" });
    const r = resolveCharacter(UPLOADED, SIT_S, m);
    expect(r.missing.filter((k) => /face|headwear|hair/.test(k))).toEqual([]);
    expect(r.ops.map((o) => o.key)).toContain("avatar.shirt.sit.s");
    // headwear gone: the hair mode is full again, so full hair is looked for.
    expect(r.missing).not.toContain("avatar.headwear.s");
  });

  it("a key with frames in the merged manifest resolves to the sheet key; the e frame serves w, flipped", () => {
    const m = frames({
      [`avatar.top.${UP}.stand.s`]: {},
      [`avatar.top.${UP}.sit.s`]: {},
      [`avatar.face.${UP}.s`]: {},
      [`avatar.headwear.${UP}.e`]: {},
    });
    expect(withLoadedItems(UPLOADED, m)).toBe(UPLOADED);
    const r = resolveCharacter(UPLOADED, SIT_S, m);
    expect(r.ops.map((o) => o.key)).toEqual(
      expect.arrayContaining([`avatar.top.${UP}.sit.s`, `avatar.face.${UP}.s`]),
    );
    const w = resolveCharacter(UPLOADED, { anim: "stand", dir: "w", frame: 0 }, m);
    expect(w.ops.find((o) => o.slot === "headwear")).toMatchObject({
      key: `avatar.headwear.${UP}.e`,
      flip: true,
    });
  });

  it("builtin keys are untouched: a builtin face with no frame is still reported missing; same object when unchanged", () => {
    const m = frames();
    expect(withLoadedItems(FULL, m)).toBe(FULL);
    expect(resolveCharacter(FULL, SIT_S, m).missing).toContain("avatar.face.smile.s");
  });

  it("agrees with parseUploadedItemKey on what an uploaded key is", () => {
    expect(parseUploadedItemKey(UP)).not.toBeNull();
    const m = frames();
    expect(withLoadedItems({ ...BASE, face: "u-nope" }, m).face).toBe("u-nope");
    expect(withLoadedItems({ ...BASE, face: DRAFT_SHEET_ID }, m).face).toBe(DRAFT_SHEET_ID);
  });
});
