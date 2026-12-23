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
import { decodePng } from "../../../scripts/sprites/png.mjs";
import { ATTACK_STYLES, type AttackStyle } from "@/lib/pet-battle/attack-style";
import { HAND_SHAPES } from "@/lib/pet-battle/hands";
import { sortPainters, type DepthPainter, type Occluder } from "./depth";
import { TILE } from "./placement";
import { frontProfile, type Front } from "./silhouette";
import type { SpriteFrame, SpriteManifest } from "./types";
import { PET_IDS } from "./wardrobe";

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
/** The body of `arena:left` or `arena:right`, which is `arena:up:<side>` while it attacks. */
const body = (list: DepthPainter[], id: string) =>
  [...ops(list, id), ...ops(list, id.replace("arena:", "arena:up:"))].find(
    (op) => op.key !== "pet.shadow",
  )!;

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
      reveal: { moves: { challenger: "attack", opponent: "guard" }, t0: 0, style: "dash" },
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
    reveal: { moves: { challenger, opponent: "guard" as const }, t0: 1000, style: "dash" as const },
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
    reveal: { moves: { challenger: "attack", opponent: "guard" }, t0: 1000, style: "dash" },
  });
  const keys = (s: ArenaStage | null, still = false) =>
    new Set(
      Array.from({ length: 200 }, (_, i) =>
        arenaFrameKey(s, { now: 1000 + i * 20, clock: i * 20, still }),
      ),
    );

  it("at most 13 repaints in a reveal", () => {
    const hands = ["attack", "guard", "special", null] as const;
    /** Changes after the first paint: a set of keys would miss a pose that comes back. */
    const repaints = (s: ArenaStage) => {
      const all = Array.from({ length: 200 }, (_, i) =>
        arenaFrameKey(s, { now: 1000 + i * 20, clock: i * 20, still: false }),
      );
      return all.filter((k, i) => i > 0 && k !== all[i - 1]).length;
    };
    for (const style of ATTACK_STYLES) {
      for (const challenger of hands) {
        for (const opponent of hands) {
          const s = stage("pet.cat_black", "pet.shiba", {
            reveal: { moves: { challenger, opponent }, t0: 1000, style },
          });
          expect(repaints(s), `${style} ${challenger} ${opponent}`).toBeLessThanOrEqual(13);
        }
      }
    }
    expect(repaints(revealing)).toBe(13);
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
const revealStage = (
  challenger: Move,
  opponent: Move,
  a?: string,
  b?: string,
  style: AttackStyle = "headbutt",
) => stage(a, b, { reveal: { moves: { challenger, opponent }, t0: 0, style } });
/** The painters in step `n` of the reveal. */
const step = (s: ArenaStage, n: number, o: Partial<Parameters<typeof arenaPainters>[1]> = {}) =>
  run(s, { now: n * EFFECT_STEP_MS, ...o });
/** How far a pet is from its resting place, towards the middle. */
const moved = (s: ArenaStage, n: number, side: "left" | "right") => {
  const at = (list: DepthPainter[]) => body(list, `arena:${side}`).x;
  const d = at(step(s, n)) - at(run({ ...s, reveal: null }));
  return side === "left" ? d : 0 - d;
};

/** The committed atlas, and two made-up uploads on their own pixels: 4 px wide in a wide margin, and 5 rows high. */
const atlas = decodePng(
  readFileSync(new URL("../../../public/sprites/office.png", import.meta.url)),
);
type Pixels = { w: number; h: number; on: (x: number, y: number) => boolean };
const atlasPixels = (f: SpriteFrame): Pixels => ({
  w: f.w,
  h: f.h,
  on: (x, y) => atlas.data[((f.y + y) * atlas.w + f.x + x) * 4 + 3]! >= 128,
});
const THIN = "pet.u-thin";
const LOW = "pet.u-low";
const made: Record<string, Pixels> = {
  [THIN]: { w: 16, h: 16, on: (x, y) => x >= 6 && x < 10 && y >= 4 },
  [LOW]: { w: 16, h: 16, on: (x, y) => x >= 2 && x < 14 && y >= 11 },
};
const withMade: SpriteManifest = {
  ...manifest,
  frames: {
    ...manifest.frames,
    [`${THIN}.sit.e`]: { ...manifest.frames["pet.shiba.sit.e"]!, x: 0, y: 0 },
    [`${LOW}.sit.e`]: { ...manifest.frames["pet.shiba.sit.e"]!, x: 0, y: 0 },
  },
};
const read = new Map<string, Pixels>();
const pixelsOf = (key: string): Pixels => {
  let p = read.get(key);
  if (!p) {
    p = made[key.replace(".sit.e", "")] ?? atlasPixels(manifest.frames[key]!);
    read.set(key, p);
  }
  return p;
};
const fronts = new Map<string, Front>();
const front = (key: string): Front => {
  let f = fronts.get(key);
  if (!f) {
    const p = pixelsOf(key);
    const rgba = new Uint8Array(p.w * p.h * 4);
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) rgba[(y * p.w + x) * 4 + 3] = p.on(x, y) ? 255 : 0;
    f = frontProfile(rgba, p.w, p.h);
    fronts.set(key, f);
  }
  return f;
};
/** The visible pixels of a pet's body as drawn, by row. */
function raster(op: Op): Map<number, Set<number>> {
  const p = pixelsOf(op.key!);
  const rows = new Map<number, Set<number>>();
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!p.on(op.flip ? p.w - 1 - x : x, y)) continue;
      let row = rows.get(op.y + y);
      if (!row) rows.set(op.y + y, (row = new Set()));
      row.add(op.x + x);
    }
  return rows;
}
/** The rows both pets have, and the most pixels they share in one of them. */
function contact(out: DepthPainter[]) {
  const l = raster(body(out, "arena:left"));
  const r = raster(body(out, "arena:right"));
  let rows = 0;
  let over = 0;
  for (const [y, xs] of l) {
    const other = r.get(y);
    if (!other) continue;
    rows++;
    over = Math.max(over, [...xs].filter((x) => other.has(x)).length);
  }
  return { rows, over };
}

const PETS = PET_IDS.map((id) => `pet.${id}`);
const SOME = ["pet.cat_black", "pet.snake", "pet.butterfly", "pet.dino", "pet.magician", THIN, LOW];
/** A win of each side per style, and a tie. */
const FIGHTS = [
  ...ATTACK_STYLES.flatMap((style) => [
    ["attack", "special", style] as const,
    ["special", "attack", style] as const,
  ]),
  ["guard", "guard", "headbutt"] as const,
];
const real = { front, manifest: withMade };

describe("the fight", () => {
  const hands = ["attack", "guard", "special", null] as const;
  /** Rows: the challenger's move; columns: the opponent's. L and R attack and the other is thrown; T is a tie. */
  const table = ["T R L L", "L T R L", "R L T L", "R R R -"].map((row) => row.split(" "));

  it("who attacks and who is thrown in all 16 pairs", () => {
    const expected = { L: [1, 0], R: [0, 1], T: [0.5, 0.5], "-": [0, 0] } as const;
    for (const style of ATTACK_STYLES) {
      for (const [i, a] of hands.entries()) {
        for (const [j, b] of hands.entries()) {
          const moves = { challenger: a, opponent: b };
          const cell = table[i]![j] as keyof typeof expected;
          const hit = revealPose(10, moves, style);
          expect([hit.challenger.part, hit.opponent.part], `${a} ${b}`).toEqual(expected[cell]);
          const after = revealPose(11, moves, style);
          if (cell === "L") expect(after.opponent).toMatchObject({ px: -6, lift: 10 });
          if (cell === "R") expect(after.challenger).toMatchObject({ px: -6, lift: 10 });
          if (cell === "-") expect(after).toEqual(revealPose(0, moves, style));
        }
      }
    }
  });

  it("steps: each style, the loser and a tie; still from 1750 ms", () => {
    expect(HIT_MS).toBe(10 * EFFECT_STEP_MS);
    const track = (style: AttackStyle, side: "challenger" | "opponent", b: Move = "special") =>
      [3, 4, 7, 8, 9, 10, 11, 12, 13, 14, 20].map((n) => {
        const p = revealPose(n, { challenger: "attack", opponent: b }, style)[side];
        return `${p.px || p.part.toFixed(2)},${p.lift},${p.frame}${p.turn ? "t" : ""}`;
      });
    const rest = "0.00,0,0";
    expect(track("headbutt", "challenger")).toEqual([
      ...[rest, "-4,0,1", "-8,0,0", "0.33,0,1", "0.67,0,3", "1.00,0,2"],
      ...["1.00,0,2", "0.50,0,3", "0.25,0,1", rest, rest],
    ]);
    expect(track("pounce", "challenger")).toEqual([
      ...[rest, "-4,0,0", "0.25,12,1", "0.50,18,1", "0.75,16,1", "1.00,8,2"],
      ...["0.67,8,1", "0.33,0,3", "0.17,0,1", rest, rest],
    ]);
    expect(track("dash", "challenger")).toEqual([
      ...[rest, "0.33,0,1", "0.25,0,1t", "-6,0,0", "0.50,0,1", "1.00,0,2"],
      ...["0.67,0,0", "0.33,0,1t", "0.13,0,3t", rest, rest],
    ]);
    for (const style of ATTACK_STYLES) {
      expect(track(style, "opponent")).toEqual([
        ...[rest, rest, rest, rest, rest, rest],
        ...["-6,10,0", "-12,0,0", "-6,2,1", rest, rest],
      ]);
      expect(track(style, "challenger", "attack")).toEqual([
        ...[rest, "-4,0,0", "-4,0,0", "0.17,0,1", "0.33,0,3", "0.50,0,2"],
        ...["0.17,6,2", "-4,0,0", "-2,0,0", rest, rest],
      ]);
    }
  });

  it("at the hit the visible pixels touch, for every pair of pets", () => {
    const fights = [
      ...ATTACK_STYLES.map((style) => ["attack", "special", style] as const),
      ...ATTACK_STYLES.map((style) => ["special", "attack", style] as const),
      ["guard", "guard", "headbutt"] as const,
    ];
    const missed: string[] = [];
    for (const a of PETS) {
      for (const b of PETS) {
        for (const [x, y, style] of fights) {
          const s = revealStage(x, y, a, b, style);
          // The wing frames only matter to a flier.
          const clocks = [a, b].includes("pet.butterfly") ? [0, 1, 2, 3] : [0];
          for (const n of clocks) {
            const c = contact(step(s, 10, { front, clock: n * 125 }));
            if (c.over < 1 || c.rows < 4) missed.push(`${a} ${b} ${x} ${style} ${n}`);
          }
        }
      }
    }
    expect(missed).toEqual([]);
  });

  it("never more than 1 px over each other in any step", () => {
    const deep: string[] = [];
    for (const a of SOME) {
      for (const b of SOME) {
        for (const [x, y, style] of FIGHTS) {
          const s = revealStage(x, y, a, b, style);
          for (let n = 4; n <= 13; n++) {
            const { over } = contact(step(s, n, real));
            if (over > 1) deep.push(`${a} ${b} ${x} ${style} step ${n}: ${over}`);
          }
        }
      }
    }
    expect(deep).toEqual([]);
  });

  it("stays inside the arena and below the hearts", () => {
    const out: string[] = [];
    for (const a of SOME) {
      for (const b of SOME) {
        for (const [x, y, style] of FIGHTS) {
          const s = revealStage(x, y, a, b, style);
          for (let n = 4; n <= 13; n++) {
            const list = step(s, n, real);
            for (const side of ["left", "right"]) {
              const rows = raster(body(list, `arena:${side}`));
              const xs = [...rows.values()].flatMap((r) => [...r]);
              const shadow = [
                ...ops(list, `arena:${side}`),
                ...ops(list, `arena:down:${side}`),
              ].find((op) => op.key === "pet.shadow")!;
              const ok =
                Math.min(...xs) >= rect.x &&
                Math.max(...xs) < rect.x + rect.w &&
                Math.min(...rows.keys()) >= rect.y - 3 &&
                shadow.y + shadow.h === rect.y + 45;
              if (!ok) out.push(`${a} ${b} ${x} ${style} step ${n} ${side}`);
            }
          }
        }
      }
    }
    expect(out).toEqual([]);
  });

  it("without readable pixels the pets still close in", () => {
    const s = revealStage("attack", "special", "pet.chibi_girl", "pet.chibi_girl");
    // 3/4 of each 32 px cell counts as visible: 48 - 24 + 1.
    for (const o of [{}, { front: () => null }]) {
      const at = (n: number) => body(step(s, n, o), "arena:left");
      expect(at(10).x - at(0).x).toBe(25);
    }
  });

  it("the attacker is in front, its shadow and the spark behind both pets", () => {
    const order = (s: ArenaStage, n: number) => sortPainters(step(s, n, real)).map((p) => p.id);
    const fx = ["arena:fx:left", "arena:fx:right"];
    expect(order(revealStage("attack", "special"), 10)).toEqual([
      ...["arena:down:left", ...fx, "arena:hit", "arena:right", "arena:up:left"],
    ]);
    expect(order(revealStage("special", "attack"), 10)).toEqual([
      ...["arena:down:right", ...fx, "arena:hit", "arena:left", "arena:up:right"],
    ]);
    expect(order(revealStage("guard", "guard"), 10)).toEqual([
      ...["arena:down:right", ...fx, "arena:hit", "arena:left", "arena:up:right"],
    ]);
    for (const n of [0, 3, 14]) {
      expect(order(revealStage("attack", "special"), n)).toEqual([
        ...fx,
        "arena:left",
        "arena:right",
      ]);
    }
  });

  it("the spark shows once, in steps 10 and 11, and can be seen", () => {
    const steps = (s: ArenaStage, still = false) =>
      Array.from({ length: 20 }, (_, n) => n).filter((n) =>
        step(s, n, { ...real, still }).some((p) => p.id === "arena:hit"),
      );
    expect(steps(revealStage("attack", "special"))).toEqual([10, 11]);
    expect(steps(revealStage(null, null))).toEqual([]);
    expect(steps(revealStage("attack", "special"), true)).toEqual([]);

    const hidden: string[] = [];
    for (const a of SOME) {
      for (const b of SOME) {
        for (const [x, y, style] of FIGHTS) {
          for (const n of [10, 11]) {
            const list = step(revealStage(x, y, a, b, style), n, real);
            const pets = ["arena:left", "arena:right"].map((id) => raster(body(list, id)));
            const seen = new Set<string>();
            // The last op on a pixel wins.
            const tone = new Map<string, string>();
            for (const op of ops(list, "arena:hit") as (Op & { tone: string })[])
              for (let py = op.y; py < op.y + op.h; py++)
                for (let px = op.x; px < op.x + op.w; px++) tone.set(`${px},${py}`, op.tone);
            for (const [key, t] of tone) {
              const [px, py] = key.split(",").map(Number) as [number, number];
              if (t === "ink" && !pets.some((p) => p.get(py)?.has(px))) seen.add(key);
            }
            if (seen.size < 8) hidden.push(`${a} ${b} ${x} ${style} step ${n}: ${seen.size}`);
          }
        }
      }
    }
    expect(hidden).toEqual([]);
  });

  it("the hands stay above a 16 px pet and below the hearts", () => {
    // Both sides with sparks.
    const s = revealStage("guard", "guard", "pet.magician", "pet.snowman");
    for (const move of ["attack", "guard", "special"] as const) {
      const out = step(revealStage(move, move, "pet.magician", "pet.snowman"), 10);
      for (const side of ["left", "right"]) {
        for (const op of ops(out, `arena:fx:${side}`)) {
          expect(op.y).toBeGreaterThanOrEqual(rect.y - 4);
          // A standing 16 px pet starts on row 29: the hand's ink ends above it, its light outline on it at most.
          const tone = (op as unknown as { tone: string }).tone;
          expect(op.y + op.h).toBeLessThanOrEqual(rect.y + (tone === "ink" ? 45 - 16 : 45 - 15));
        }
      }
    }
    expect(moved(s, 10, "left")).toBeGreaterThan(0);
  });

  it("reduced motion: the end pose at every moment, one frame key", () => {
    const s = revealStage("attack", "special");
    const rest = ops(run({ ...s, reveal: null }, { still: true }), "arena:left");
    for (let n = 0; n <= 15; n++) {
      expect(ops(step(s, n, { still: true }), "arena:left")).toEqual(rest);
      expect(arenaFrameKey(s, { now: n * EFFECT_STEP_MS, clock: 0, still: true })).toBe("");
    }
  });

  it('a large pet is thrown lower, so the "-1" leaves its face free', () => {
    const up = (pet: string, side: "left" | "right") => {
      // The side that loses the round.
      const [a, b]: [Move, Move] = side === "left" ? ["special", "attack"] : ["attack", "special"];
      const s = revealStage(a, b, pet, pet);
      const y = (n: number) => body(step(s, n, real), `arena:${side}`).y;
      return y(14) - y(11);
    };
    for (const side of ["left", "right"] as const) {
      expect(up("pet.chibi_girl", side)).toBe(4);
      expect(up("pet.magician", side)).toBe(4);
      expect(up("pet.cat_black", side)).toBe(10);
    }
  });

  it("the shadow follows the body sideways", () => {
    const s = revealStage("attack", "special");
    const gap = (n: number) => {
      const out = step(s, n, real);
      const shadow = [...ops(out, "arena:left"), ...ops(out, "arena:down:left")].find(
        (op) => op.key === "pet.shadow",
      )!;
      return body(out, "arena:left").x - shadow.x;
    };
    expect(new Set([0, 4, 9, 10].map(gap)).size).toBe(1);
  });

  it("a Butterfly keeps its hover during a reveal", () => {
    const s = revealStage("attack", "special", "pet.butterfly");
    for (const n of [4, 9]) {
      const b = body(step(s, n, real), "arena:left");
      expect(b.y + b.h).toBe(rect.y + 45 - 6);
    }
  });

  it("a Butterfly and a pet with only a sit frame touch and are thrown", () => {
    const s = revealStage("attack", "special", "pet.butterfly", THIN);
    expect(contact(step(s, 10, real)).over).toBe(1);
    const x = (n: number) => body(step(s, n, real), "arena:right").x;
    expect(x(12) - x(10)).toBe(12);
  });
});
