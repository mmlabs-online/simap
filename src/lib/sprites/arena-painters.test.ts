import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  arenaFrameKey,
  arenaMoves,
  arenaPainters,
  EFFECT_STEP_MS,
  HIT_MS,
  revealPose,
  type ArenaStage,
} from "./arena-painters";
import { HAND_SHAPES } from "@/lib/pet-battle/hands";
import { sortPainters, type DepthPainter, type Occluder } from "./depth";
import { TILE } from "./placement";
import type { SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const rect = { x: 96, y: 64, w: 96, h: 64 };
const stage = (a = "pet.cat_black", b = "pet.shiba", o: Partial<ArenaStage> = {}): ArenaStage => ({
  rect,
  pets: { challenger: { prefix: a, seed: "m-lan" }, opponent: { prefix: b, seed: "m-minh" } },
  loser: null,
  reveal: null,
  ...o,
});
const run = (s: ArenaStage, o: Partial<Parameters<typeof arenaPainters>[1]> = {}): DepthPainter[] =>
  arenaPainters(s, { manifest, occluders: [], now: 0, clock: 0, still: false, ...o });
type Op = {
  type: string;
  key?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  flip?: boolean;
};
const ops = (list: DepthPainter[], id: string) =>
  (list.find((p) => p.id === id)?.ops ?? []) as unknown as Op[];
const body = (list: DepthPainter[], id: string) =>
  ops(list, id).find((op) => op.key !== "pet.shadow")!;

describe("arenaPainters: place", () => {
  it.each([
    ["pet.shiba", 16, 16],
    ["pet.chibi_girl", 32, 48],
  ])("%s sits bottom-centre in its box; the right one is mirrored", (pet, w, h) => {
    const out = run(stage(pet, pet));
    const left = body(out, "arena:left");
    const right = body(out, "arena:right");
    expect([left.w, left.h]).toEqual([w, h]);
    expect(left.x + left.w / 2).toBe(rect.x + 8 + 16);
    expect(right.x + right.w / 2).toBe(rect.x + 56 + 16);
    expect(left.y + left.h).toBe(rect.y - 3 + 48);
    expect(right.y + right.h).toBe(rect.y - 3 + 48);
    expect(left.key).toBe(`${pet}.walk.e.0`);
    expect(left.flip).toBeUndefined();
    expect(right.flip).toBe(true);
  });

  it("the 32 x 16 sleep frame sits on the same floor line", () => {
    const out = run(stage("pet.chibi_girl", "pet.shiba", { loser: "challenger" }));
    const b = body(out, "arena:left");
    expect(b).toMatchObject({ key: "pet.chibi_girl.sleep", w: 32, h: 16, x: rect.x + 8 });
    expect(b.y + b.h).toBe(rect.y + 45);
    expect(b.flip).toBeUndefined();
  });
});

describe("arenaPainters: Butterfly", () => {
  const fly = stage("pet.butterfly");

  it("hovers above its shadow and flaps", () => {
    const out = run(fly);
    const b = body(out, "arena:left");
    const shadow = ops(out, "arena:left").find((op) => op.key === "pet.shadow")!;
    expect(b.y + b.h).toBe(rect.y + 45 - 6);
    expect(shadow.y + shadow.h).toBe(rect.y + 45);
    const keys = new Set(
      [0, 1, 2, 3].map((n) => body(run(fly, { clock: n * 125 }), "arena:left").key),
    );
    expect(keys.size).toBe(4);
  });

  it("is still when reduced, and sleeps on the floor when it loses", () => {
    const keys = new Set(
      [0, 1, 2, 3].map((n) => body(run(fly, { clock: n * 125, still: true }), "arena:left").key),
    );
    expect([...keys]).toEqual(["pet.butterfly.walk.e.0"]);
    const lost = body(
      run(stage("pet.butterfly", "pet.shiba", { loser: "challenger" })),
      "arena:left",
    );
    expect(lost.key).toBe("pet.butterfly.sleep");
    expect(lost.y + lost.h).toBe(rect.y + 45);
  });
});

describe("arenaPainters: uploaded pet", () => {
  const key = "pet.u-00000000-0000-4000-8000-0000000000c1-1";
  const sit = { ...manifest.frames["pet.shiba.sit.e"]!, x: 0, y: 0 };

  it("draws its sit frame when walk frames are missing", () => {
    const withSheet = { ...manifest, frames: { ...manifest.frames, [`${key}.sit.e`]: sit } };
    const out = run(stage(key), { manifest: withSheet });
    expect(body(out, "arena:left").key).toBe(`${key}.sit.e`);
  });

  it("draws nothing before its sheet is there", () => {
    expect(run(stage(key)).map((p) => p.id)).toEqual(["arena:right"]);
  });
});

describe("arenaPainters: loser", () => {
  it("sleeps only when there is a loser; both stand otherwise", () => {
    const keys = (s: ArenaStage) => ["arena:left", "arena:right"].map((id) => body(run(s), id).key);
    expect(keys(stage())).toEqual(["pet.cat_black.walk.e.0", "pet.shiba.walk.e.0"]);
    expect(keys(stage("pet.cat_black", "pet.shiba", { loser: "opponent" }))).toEqual([
      "pet.cat_black.walk.e.0",
      "pet.shiba.sleep",
    ]);
  });
});

describe("arenaPainters: depth", () => {
  const occluder = (baseY: number): Occluder => ({
    baseY,
    op: { type: "placeholder", layer: "furniture", x: 96, y: 64, w: 96, h: baseY - 64 },
  });

  it("the arena does not mask its pets; furniture in front does", () => {
    const arenaItself = occluder(rect.y + rect.h);
    const front = occluder(rect.y + rect.h + TILE);
    const out = run(stage(), { occluders: [arenaItself, front] });
    for (const p of out) expect(p.mask).toEqual([front.op]);
  });

  it("the hands are behind both pets; furniture masks them and a character in front sorts after", () => {
    const front = occluder(rect.y + rect.h + TILE);
    const s = stage("pet.cat_black", "pet.shiba", {
      reveal: { moves: { challenger: "attack", opponent: "guard" }, t0: 0 },
    });
    const out = run(s, { occluders: [front], now: 5000 });
    for (const p of out) expect(p.mask).toEqual([front.op]);
    const at = (id: string, baseY: number) => ({ id, kind: "character" as const, baseY });
    const sorted = sortPainters([
      at("front", rect.y + rect.h + TILE),
      at("same", rect.y + rect.h),
      ...out,
    ]).map((p) => p.id);
    expect(sorted).toEqual([
      "arena:fx:left",
      "arena:fx:right",
      "arena:left",
      "arena:right",
      "same",
      "front",
    ]);
  });

  it("a character in front sorts after them", () => {
    const character = (id: string, baseY: number) => ({ id, kind: "character" as const, baseY });
    const sorted = sortPainters([
      character("front", rect.y + rect.h + TILE),
      character("same", rect.y + rect.h),
      character("behind", rect.y),
      ...run(stage()),
    ]).map((p) => p.id);
    expect(sorted).toEqual(["behind", "arena:left", "arena:right", "same", "front"]);
  });
});

describe("arenaPainters: effects", () => {
  const reveal = (challenger: "attack" | "guard" | "special" | null) => ({
    reveal: { moves: { challenger, opponent: "guard" as const }, t0: 1000 },
  });
  const late = { now: 5000 };

  it("only in the reveal, and none for a missed choice", () => {
    expect(run(stage()).map((p) => p.id)).toEqual(["arena:left", "arena:right"]);
    const ids = run(stage("pet.cat_black", "pet.shiba", reveal(null)), late).map((p) => p.id);
    expect(ids).toContain("arena:fx:right");
    expect(ids).not.toContain("arena:fx:left");
  });

  it("the two sides are mirrored, the left one higher", () => {
    const s = stage("pet.cat_black", "pet.shiba", reveal("guard"));
    const out = run(s, late);
    const centre = rect.x + rect.w / 2;
    const xs = (id: string) => ops(out, id).map((op) => [op.x - centre, op.w]);
    const mirrored = xs("arena:fx:right").map(([x, w]) => [-x - w, w]);
    expect(mirrored).toEqual(xs("arena:fx:left"));
    expect(ops(out, "arena:fx:left")[0]!.y).toBeLessThan(ops(out, "arena:fx:right")[0]!.y);
  });

  it("listed pets only get the extra sparks", () => {
    const s = stage("pet.magician", "pet.shiba", reveal("attack"));
    const out = run(s, late);
    expect(ops(out, "arena:fx:left")).toHaveLength((HAND_SHAPES.attack.length + 4) * 2);
    expect(ops(out, "arena:fx:right")).toHaveLength(HAND_SHAPES.guard.length * 2);
  });

  it("travel in steps and then stay; reduced motion starts at the end", () => {
    const s = stage("pet.cat_black", "pet.shiba", reveal("attack"));
    const x = (now: number, still = false) => ops(run(s, { now, still }), "arena:fx:left")[0]!.x;
    expect(x(1000)).toBeLessThan(x(1000 + EFFECT_STEP_MS));
    expect(x(1000 + 3 * EFFECT_STEP_MS)).toBe(x(9000));
    expect(x(1000, true)).toBe(x(9000));
  });
});

describe("arenaFrameKey", () => {
  const revealing = stage("pet.cat_black", "pet.shiba", {
    reveal: { moves: { challenger: "attack", opponent: "guard" }, t0: 1000 },
  });
  const keys = (s: ArenaStage | null, still = false) =>
    new Set(
      Array.from({ length: 200 }, (_, i) =>
        arenaFrameKey(s, { now: 1000 + i * 20, clock: i * 20, still }),
      ),
    );

  it("at most 10 frames in a reveal", () => {
    const hands = ["attack", "guard", "special", null] as const;
    for (const challenger of hands) {
      for (const opponent of hands) {
        const s = stage("pet.cat_black", "pet.shiba", {
          reveal: { moves: { challenger, opponent }, t0: 1000 },
        });
        expect(keys(s).size, `${challenger} ${opponent}`).toBeLessThanOrEqual(10);
      }
    }
    expect(keys(revealing).size).toBe(10);
  });

  it("is constant while choosing without a Butterfly, when reduced and without a stage", () => {
    expect(keys(stage()).size).toBe(1);
    expect(keys(revealing, true).size).toBe(1);
    expect(keys(stage("pet.butterfly"), true).size).toBe(1);
    expect(keys(null).size).toBe(1);
    expect(keys(stage("pet.butterfly")).size).toBeGreaterThan(4);
    expect(arenaMoves(stage())).toBe(false);
    expect(arenaMoves(revealing)).toBe(true);
    expect(arenaMoves(stage("pet.butterfly"))).toBe(true);
    expect(arenaMoves(stage("pet.butterfly", "pet.shiba", { loser: "challenger" }))).toBe(false);
  });
});

type Move = "attack" | "guard" | "special" | null;
const revealStage = (challenger: Move, opponent: Move, a?: string, b?: string) =>
  stage(a, b, { reveal: { moves: { challenger, opponent }, t0: 0 } });
/** The painters in step `n` of the reveal. */
const step = (s: ArenaStage, n: number, o: Partial<Parameters<typeof arenaPainters>[1]> = {}) =>
  run(s, { now: n * EFFECT_STEP_MS, ...o });
/** How far a pet is from its resting place, towards the middle. */
const moved = (s: ArenaStage, n: number, side: "left" | "right") => {
  const at = (list: DepthPainter[]) => body(list, `arena:${side}`).x;
  const d = at(step(s, n)) - at(run({ ...s, reveal: null }));
  return side === "left" ? d : 0 - d;
};

describe("the fight", () => {
  const hands = ["attack", "guard", "special", null] as const;
  /** Rows: the challenger's move; columns: the opponent's. L and R lunge and the other recoils; T is a tie. */
  const table = ["T R L L", "L T R L", "R L T L", "R R R -"].map((row) => row.split(" "));

  it("who lunges and who recoils in all 16 pairs", () => {
    const expected = { L: [16, -8], R: [-8, 16], T: [8, 8], "-": [0, 0] } as const;
    for (const [i, a] of hands.entries()) {
      for (const [j, b] of hands.entries()) {
        const pose = revealPose(10, { challenger: a, opponent: b });
        expect([pose.challenger.dx, pose.opponent.dx], `${a} ${b}`).toEqual(
          expected[table[i]![j] as keyof typeof expected],
        );
      }
    }
  });

  it("steps: pull back, lunge, hit at 1250 ms, recoil, still from 1625 ms", () => {
    expect(HIT_MS).toBe(10 * EFFECT_STEP_MS);
    const s = revealStage("attack", "special");
    const steps = [0, 3, 4, 7, 8, 9, 10, 11, 12, 13, 15];
    expect(steps.map((n) => moved(s, n, "left"))).toEqual([0, 0, -3, -3, 8, 16, 16, 8, 0, 0, 0]);
    expect(steps.map((n) => moved(s, n, "right"))).toEqual([0, 0, 0, 0, 0, 0, -8, -8, -4, 0, 0]);
    const frames = [8, 9, 11].map((n) => body(step(s, n), "arena:left").key);
    expect(frames).toEqual([1, 2, 3].map((n) => `pet.cat_black.walk.e.${n}`));
    // Body and shadow move together.
    const gap = (n: number) => {
      const out = step(s, n);
      const shadow = ops(out, "arena:left").find((op) => op.key === "pet.shadow")!;
      return body(out, "arena:left").x - shadow.x;
    };
    expect(new Set([0, 4, 9].map(gap)).size).toBe(1);
  });

  it("two 32 px pets touch and never overlap; a recoil stays on the arena", () => {
    for (const a of hands) {
      for (const b of hands) {
        const s = revealStage(a, b, "pet.chibi_girl", "pet.chibi_girl");
        for (let n = 0; n <= 13; n++) {
          const out = step(s, n);
          const l = body(out, "arena:left");
          const r = body(out, "arena:right");
          expect(l.x + l.w, `${a} ${b} ${n}`).toBeLessThanOrEqual(r.x);
          expect(l.x).toBeGreaterThanOrEqual(rect.x);
          expect(r.x + r.w).toBeLessThanOrEqual(rect.x + rect.w);
        }
      }
    }
    const win = step(revealStage("attack", "special", "pet.chibi_girl", "pet.chibi_girl"), 9);
    const tie = step(revealStage("guard", "guard", "pet.chibi_girl", "pet.chibi_girl"), 9);
    const gap = (out: DepthPainter[]) =>
      body(out, "arena:right").x - body(out, "arena:left").x - body(out, "arena:left").w;
    expect([gap(win), gap(tie)]).toEqual([0, 0]);
  });

  it("the hands stay above a 16 px pet at full lunge and below the hearts", () => {
    for (const move of ["attack", "guard", "special"] as const) {
      // Both sides with sparks.
      const s = revealStage(move, move, "pet.magician", "pet.snowman");
      const out = step(s, 10);
      for (const side of ["left", "right"]) {
        for (const op of ops(out, `arena:fx:${side}`)) {
          expect(op.y).toBeGreaterThanOrEqual(rect.y - 4);
          // A standing 16 px pet starts on row 29: the hand's ink ends above it, its light outline on it at most.
          const tone = (op as unknown as { tone: string }).tone;
          expect(op.y + op.h).toBeLessThanOrEqual(rect.y + (tone === "ink" ? 45 - 16 : 45 - 15));
        }
      }
    }
  });

  it("reduced motion: the end pose at every moment, one frame key", () => {
    const s = revealStage("attack", "special");
    const rest = ops(run({ ...s, reveal: null }, { still: true }), "arena:left");
    for (let n = 0; n <= 15; n++) {
      expect(ops(step(s, n, { still: true }), "arena:left")).toEqual(rest);
      expect(arenaFrameKey(s, { now: n * EFFECT_STEP_MS, clock: 0, still: true })).toBe("");
    }
  });

  it("a Butterfly and a pet with only a sit frame move the same distance", () => {
    const upload = "pet.u-00000000-0000-4000-8000-0000000000c1-1";
    const sit = { ...manifest.frames["pet.shiba.sit.e"]!, x: 0, y: 0 };
    const withSheet = { ...manifest, frames: { ...manifest.frames, [`${upload}.sit.e`]: sit } };
    const s = revealStage("attack", "special", "pet.butterfly", upload);
    const x = (n: number, id: string) => body(step(s, n, { manifest: withSheet }), id).x;
    expect(x(9, "arena:left") - x(0, "arena:left")).toBe(16);
    expect(x(10, "arena:right") - x(0, "arena:right")).toBe(8);
    const fly = body(step(s, 9, { manifest: withSheet }), "arena:left");
    expect(fly.y + fly.h).toBe(rect.y + 45 - 6);
  });
});
