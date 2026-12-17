import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import {
  characterOps,
  fromAvatarLook,
  hasTransition,
  restPose,
  walkKeyFrame,
  type Pose,
} from "./character";
import type { RoomLayout, Rotation, SeatView } from "./layout";
import { buildDrawList, seatPetRests } from "./placement";
import { resolveLook } from "./pixel-look";
import type { SpriteManifest } from "./types";
import {
  diffPresence,
  drawPresence,
  FADE_MS,
  hiddenSeats,
  isSkipEvent,
  petBridge,
  petNode,
  planWalk,
  stampPet,
  walkProgress,
  type ActiveWalk,
  MAX_WALK_MS,
  MAX_WALKERS,
  NO_WALKS,
  presenceStep,
  skipAll,
  startWalks,
  STEP_MS,
  TRANSITION_MS,
  walkerOps,
  walkFrame,
  type Intent,
  type WalkState,
} from "./walk";
import { walkGrid } from "./walk-path";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { SeatShape } from "@/lib/seat-sets/shape";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const view = (seed: string | null): SeatView => ({
  state: seed ? "occupied" : "empty",
  avatarSeed: seed,
  name: seed,
  look: null,
});
const views = (m: Record<string, string | null>): Record<string, SeatView> =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, view(v)]));
type P = Record<string, SeatPresence>;

const desk = (id: string, x: number, y: number, rotation: Rotation = 0) => ({
  id,
  code: id,
  sprite: "desk.single",
  x,
  y,
  rotation,
});
const door = { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 as Rotation };
const layout = (over: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 7,
  h: 5,
  floors: [],
  seats: [desk("a", 4, 1), desk("b", 1, 3)],
  fixtures: [door],
  ...over,
});
const gridOf = (l: RoomLayout) => walkGrid(l, registrySpecs);
const plant = (id: string, x: number, y: number) => ({
  id,
  sprite: "plant.large",
  x,
  y,
  rotation: 0 as Rotation,
});

const V = views({ a: "m1", b: "m2" });
const who = (seed: string) => ({ seed, look: null });
const T0 = 1000;
const run = (intents: Intent[], l = layout(), reduced = false, state: WalkState = NO_WALKS) =>
  startWalks(state, intents, gridOf(l), T0, { reduced });

describe("walk timing", () => {
  it("timing constants are 357 ms per tile and a 4300 ms cap", () => {
    expect(STEP_MS).toBe(357);
    expect(MAX_WALK_MS).toBe(4300);
  });
});

describe("presenceStep", () => {
  it("the first answer is the baseline; an unknown answer keeps it; a room change resets it", () => {
    const first = presenceStep(null, { roomId: "r1", presence: { a: "away" } as P, views: V });
    expect(first.intents).toEqual([]);
    expect(first.baseline?.presence).toEqual({ a: "away" });
    const kept = presenceStep(first.baseline, { roomId: "r1", presence: undefined, views: V });
    expect(kept).toEqual({ baseline: first.baseline, intents: [] });
    const other = presenceStep(first.baseline, {
      roomId: "r2",
      presence: { a: "present" } as P,
      views: V,
    });
    expect(other.intents).toEqual([]);
    expect(other.baseline?.roomId).toBe("r2");
    expect(
      presenceStep(first.baseline, { roomId: "r2", presence: undefined, views: V }).baseline,
    ).toBeNull();
  });

  it("a member already present in the first answer does not walk in", () => {
    const first = presenceStep(null, { roomId: "r1", presence: { a: "present" } as P, views: V });
    expect(first.intents).toEqual([]);
    const same = presenceStep(first.baseline, {
      roomId: "r1",
      presence: { a: "present" } as P,
      views: V,
    });
    expect(same.intents).toEqual([]);
  });
});

describe("diffPresence", () => {
  const diff = (a: P, b: P, va = V, vb = V) =>
    diffPresence({ presence: a, views: va }, { presence: b, views: vb });

  it("away to present is an in, present to away an out", () => {
    expect(diff({ a: "away" }, { a: "present" })).toEqual([
      { kind: "in", seat: "a", who: who("m1") },
    ]);
    expect(diff({ a: "present" }, { a: "away" })).toEqual([
      { kind: "out", seat: "a", who: who("m1") },
    ]);
  });

  it("a seat released while present is an out with the look of the previous views", () => {
    const prev = { a: { ...view("m1"), look: { skin: 1, hair: 2, style: 3 as const, shirt: 4 } } };
    const out = diff({ a: "present" }, {}, prev, {});
    expect(out).toEqual([{ kind: "out", seat: "a", who: { seed: "m1", look: prev.a.look } }]);
  });

  it("the same member out of one seat and into another is one move", () => {
    const next = views({ a: null, b: "m1" });
    expect(diff({ a: "present", b: "away" }, { b: "present" }, V, next)).toEqual([
      { kind: "move", from: "a", to: "b", who: who("m1") },
    ]);
  });

  it("a new occupant on one seat is an out and an in", () => {
    const next = views({ a: "m3", b: "m2" });
    expect(diff({ a: "present" }, { a: "present" }, V, next)).toEqual([
      { kind: "out", seat: "a", who: who("m1") },
      { kind: "in", seat: "a", who: who("m3") },
    ]);
  });

  it("the same pairs in new view objects give nothing", () => {
    expect(diff({ a: "present" }, { a: "present" }, V, views({ a: "m1", b: "m2" }))).toEqual([]);
  });
});

describe("startWalks", () => {
  it("in: a walk from the door entry tile to the chair, hiding the seat until it ends", () => {
    const [w] = run([{ kind: "in", seat: "a", who: who("m1") }]).walks;
    expect(w).toMatchObject({
      kind: "walk",
      mode: "in",
      hideSeat: "a",
      endPose: { anim: "sit", dir: "n", frame: 0 },
    });
    expect(w.path[0].x).toBeLessThanOrEqual(1);
    expect(w.path.at(-1)).toEqual({ x: 4, y: 2 });
  });

  it("out: the reversed path, from the chair to the door; the seat is not hidden", () => {
    const [w] = run([{ kind: "out", seat: "a", who: who("m1") }]).walks;
    const [inWalk] = run([{ kind: "in", seat: "a", who: who("m1") }]).walks;
    expect(w.path).toEqual([...inWalk.path].reverse());
    expect(w).toMatchObject({
      mode: "out",
      hideSeat: null,
      startPose: { anim: "sit", dir: "n", frame: 0 },
    });
  });

  it("move: a path from chair to chair, hiding the new seat", () => {
    const [w] = run([{ kind: "move", from: "a", to: "b", who: who("m1") }]).walks;
    expect(w).toMatchObject({ kind: "walk", mode: "move", hideSeat: "b" });
    expect(w.path[0]).toEqual({ x: 4, y: 2 });
    expect(w.path.at(-1)).toEqual({ x: 1, y: 4 });
  });

  it("no door gives a fade at the chair, in and out", () => {
    const noDoor = layout({ fixtures: [] });
    const fade = run([{ kind: "in", seat: "a", who: who("m1") }], noDoor).walks;
    expect(fade).toHaveLength(1);
    expect(fade[0]).toMatchObject({ kind: "fade", mode: "in", hideSeat: "a" });
    const out = run([{ kind: "out", seat: "a", who: who("m1") }], noDoor).walks;
    expect(out[0]).toMatchObject({ kind: "fade", mode: "out", hideSeat: null });
  });

  it("a move with no chair-to-chair path becomes two fades", () => {
    const l = layout({
      seats: [desk("a", 4, 1), desk("b", 1, 2)],
      fixtures: [door, plant("p1", 0, 3), plant("p2", 2, 3), plant("p3", 1, 4)],
    });
    expect(gridOf(l).chairs.b).toMatchObject({ x: 1, y: 3 });
    const walks = run([{ kind: "move", from: "a", to: "b", who: who("m1") }], l).walks;
    expect(walks.map((w) => [w.kind, w.mode, w.hideSeat])).toEqual([
      ["fade", "out", null],
      ["fade", "in", "b"],
    ]);
  });

  it("reduced motion starts nothing and clears running walks", () => {
    const running = run([{ kind: "in", seat: "a", who: who("m1") }]);
    expect(run([{ kind: "out", seat: "b", who: who("m2") }], layout(), true, running)).toEqual(
      NO_WALKS,
    );
  });

  it("a new intent for a member already walking replaces that walk", () => {
    const first = run([{ kind: "in", seat: "a", who: who("m1") }]);
    const next = run([{ kind: "out", seat: "a", who: who("m1") }], layout(), false, first);
    expect(next.walks).toHaveLength(1);
    expect(next.walks[0].mode).toBe("out");
  });

  it("walks past MAX_WALKERS are not animated; a seat without a chair is dropped", () => {
    const intents: Intent[] = Array.from({ length: MAX_WALKERS + 3 }, (_, i) => ({
      kind: "in",
      seat: "a",
      who: who(`m${i}`),
    }));
    expect(run(intents).walks).toHaveLength(MAX_WALKERS);
    expect(run([{ kind: "in", seat: "nope", who: who("m1") }])).toEqual(NO_WALKS);
  });
});

describe("walkFrame", () => {
  const [w] = run([{ kind: "in", seat: "a", who: who("m1") }]).walks;
  const steps = w.path.length - 1;

  it("starts at the entry tile, ends at the chair in the seated view, and clamps late times", () => {
    expect(walkFrame(w, T0)).toMatchObject({ x: w.path[0].x, y: w.path[0].y, done: false, bob: 0 });
    const end = walkFrame(w, T0 + w.duration);
    expect(end).toMatchObject({
      x: 4,
      y: 2,
      pose: { anim: "sit", dir: "n", frame: 0 },
      done: true,
      bob: 0,
    });
    expect(walkFrame(w, T0 + 10 * w.duration)).toEqual(end);
    expect(walkFrame(w, T0 - 500)).toEqual(walkFrame(w, T0));
  });

  it("moves along the path, 250 ms per step, capped at 3 s", () => {
    expect(w.duration).toBe(Math.min(MAX_WALK_MS, STEP_MS * steps));
    const mid = walkFrame(w, T0 + STEP_MS / 2);
    const [a, b] = w.path;
    expect(mid.x).toBeCloseTo((a.x + b.x) / 2);
    expect(mid.y).toBeCloseTo((a.y + b.y) / 2);
    const long = layout({ w: 30, h: 30, seats: [desk("a", 28, 28)] });
    const [lw] = run([{ kind: "in", seat: "a", who: who("m1") }], long).walks;
    expect(lw.path.length - 1).toBeGreaterThan(MAX_WALK_MS / STEP_MS);
    expect(lw.duration).toBe(MAX_WALK_MS);
  });

  it("walks facing the direction of travel; bobs one pixel on alternate half steps", () => {
    const up = {
      ...w,
      path: [
        { x: 1, y: 3 },
        { x: 1, y: 2 },
      ],
      startPose: null,
      endPose: null,
      duration: 250,
    };
    expect(walkFrame(up, T0 + 100).pose).toMatchObject({ anim: "walk", dir: "n" });
    const down = {
      ...up,
      path: [
        { x: 1, y: 2 },
        { x: 1, y: 3 },
      ],
    };
    expect(walkFrame(down, T0 + 100).pose).toMatchObject({ anim: "walk", dir: "s" });
    expect(walkFrame(down, T0 + 50).bob).toBe(0);
    expect(walkFrame(down, T0 + 150).bob).toBe(1);
  });

  it("walkFrame starts and ends on stand: p <= 0 without startPose and done without endPose give {anim: stand, dir}; with poses the rest poses", () => {
    const path = [
      { x: 1, y: 3 },
      { x: 1, y: 2 },
    ];
    const bare = { ...w, path, startPose: null, endPose: null, duration: 250 };
    const stand: Pose = { anim: "stand", dir: "n", frame: 0 };
    expect(walkFrame(bare, T0).pose).toEqual(stand);
    expect(walkFrame(bare, T0 + 250).pose).toEqual(stand);
    const sit: Pose = { anim: "sit", dir: "e", frame: 0 };
    const posed = { ...bare, startPose: sit, endPose: restPose({ dir: "s", pose: "stand" }) };
    expect(walkFrame(posed, T0).pose).toEqual(sit);
    expect(walkFrame(posed, T0 + 250).pose).toEqual({ anim: "stand", dir: "s", frame: 0 });
    expect(walkFrame(posed, T0 + 100).pose.anim).toBe("walk");
  });

  it("the frame index is 0 in the first and last eighth of a tile and cycles 0,1,2,3 per tile in n/e/s/w (STEP_MS stays 357)", () => {
    expect(STEP_MS).toBe(357);
    const path = [
      { x: 1, y: 3 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 1, y: 3 },
    ];
    const base = { ...w, path, startPose: null, endPose: null, duration: 1000 };
    // Segment i covers t in [250 i, 250 (i + 1)); eighths of 31.25 ms.
    ["n", "e", "s", "w"].forEach((dir, i) => {
      const at = (f: number) => walkFrame(base, T0 + 250 * i + 250 * f).pose;
      expect(at(0.05)).toEqual({ anim: "walk", dir, frame: 0 });
      expect([0.25, 0.5, 0.75].map((f) => at(f).frame)).toEqual([1, 2, 3]);
      expect(at(0.95)).toEqual({ anim: "walk", dir, frame: 0 });
    });
    const noDoor = layout({ fixtures: [] });
    const [fin] = run([{ kind: "in", seat: "a", who: who("m1") }], noDoor).walks;
    expect(walkFrame(fin, T0 + 100).pose).toEqual({ anim: "sit", dir: "n", frame: 0 });
  });

  it("fades in from 0 to 1 and out from 1 to 0 over FADE_MS", () => {
    const noDoor = layout({ fixtures: [] });
    const [fin] = run([{ kind: "in", seat: "a", who: who("m1") }], noDoor).walks;
    const [fout] = run([{ kind: "out", seat: "a", who: who("m1") }], noDoor).walks;
    expect(fin.duration).toBe(FADE_MS);
    expect(walkFrame(fin, T0).alpha).toBe(0);
    expect(walkFrame(fin, T0 + FADE_MS / 2).alpha).toBeCloseTo(0.5);
    expect(walkFrame(fin, T0 + FADE_MS)).toMatchObject({ alpha: 1, done: true, x: 4, y: 2 });
    expect(walkFrame(fout, T0).alpha).toBe(1);
    expect(walkFrame(fout, T0 + FADE_MS)).toMatchObject({ alpha: 0, done: true });
  });
});

describe("walkerOps", () => {
  it("at the chair with the seated view equals the avatar ops buildDrawList emits for that seat", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const l: RoomLayout = {
        w: 8,
        h: 8,
        floors: [],
        seats: [desk("a", 3, 3, rotation)],
        fixtures: [],
      };
      const seatViews = {
        a: { ...view("m1"), look: { skin: 2, hair: 1, style: 2 as const, shirt: 3 } },
      };
      const drawn = buildDrawList(l, seatViews, manifest).ops.filter(
        (o) => o.type === "frame" && o.layer === "avatar",
      );
      const chair = gridOf(l).chairs.a;
      const ops = walkerOps(
        manifest,
        { seed: "m1", look: seatViews.a.look },
        restPose(gridOf(l).spots.a),
        chair.x,
        chair.y,
      );
      expect(drawn).toHaveLength(5);
      expect(ops).toEqual(drawn);
    }
  });

  it("walkerOps uses who.character; present() carries it", () => {
    const pose = restPose({ dir: "s", pose: "sit" });
    const character = {
      ...fromAvatarLook(resolveLook(null, "m1")),
      top: { item: "casual", colour: "#e05d5d" },
    };
    const ops = walkerOps(manifest, { seed: "m1", look: null, character }, pose, 2, 1);
    expect(ops.map((o) => o.key)).toEqual(
      characterOps(character, pose, manifest).map((o) => o.key),
    );
    expect(ops.some((o) => o.key.startsWith("avatar.top.casual"))).toBe(true);
    const v = { a: { ...view("m1"), character } };
    expect(
      diffPresence({ presence: { a: "away" }, views: v }, { presence: { a: "present" }, views: v }),
    ).toEqual([{ kind: "in", seat: "a", who: { seed: "m1", look: null, character } }]);
  });

  it("uses only avatar frame keys and lifts the character by the bob", () => {
    const pose = restPose({ dir: "s", pose: "sit" });
    const keys = characterOps(fromAvatarLook(resolveLook(null, "m1")), pose, manifest).map(
      (f) => f.key,
    );
    const ops = walkerOps(manifest, who("m1"), pose, 2.25, 1, 1);
    expect(ops.map((o) => o.key)).toEqual(keys);
    for (const o of ops)
      expect(o.key).toMatch(
        /^avatar\.(shadow|body\.sit\.[nes]|shirt\.sit\.[nes]|head\.[nesw]|hair\.\d\.[nesw])$/,
      );
    const still = walkerOps(manifest, who("m1"), pose, 2.25, 1, 0);
    expect(ops[0].y).toBe(still[0].y - 1);
    expect(Number.isInteger(ops[0].x) && Number.isInteger(ops[0].y)).toBe(true);
  });

  it("walkerOps with the committed manifest draws walk.e.<frame> for the four MetroCity frames", () => {
    const keysAt = (frame: number) =>
      walkerOps(manifest, who("m1"), { anim: "walk", dir: "e", frame }, 2, 1).map((o) => o.key);
    for (const f of [0, 1, 2, 3]) expect(keysAt(f)).toContain(`avatar.body.walk.e.${f}`);
    expect(walkKeyFrame(manifest, "e", 3)).toBe(3);
  });

  it("walkerOps with a 4-frame fixture draws walk.e.<frame>", () => {
    const four = structuredClone(manifest);
    for (const f of [2, 3]) {
      for (const k of ["body", "shirt"]) {
        four.frames[`avatar.${k}.walk.e.${f}`] = four.frames[`avatar.${k}.walk.e.0`];
      }
    }
    const keys = [0, 1, 2, 3].map((frame) =>
      walkerOps(four, who("m1"), { anim: "walk", dir: "e", frame }, 2, 1).map((o) => o.key),
    );
    expect(keys.map((k) => k.includes(`avatar.body.walk.e.${keys.indexOf(k)}`))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(walkKeyFrame(four, "w", 3)).toBe(3);
  });

  it("walker poses never blink", () => {
    for (let t = 0; t < 4300; t += 50) {
      const w0 = run([{ kind: "in", seat: "a", who: who("m1") }]).walks[0];
      expect(walkFrame(w0, T0 + t).pose.blink).toBeUndefined();
    }
  });
});

describe("hidden seats, skip", () => {
  it("hiddenSeats lists the destination of in and move walks; drawPresence marks them away", () => {
    const state = run([
      { kind: "in", seat: "a", who: who("m1") },
      { kind: "out", seat: "b", who: who("m2") },
    ]);
    const hidden = hiddenSeats(state);
    expect([...hidden]).toEqual(["a"]);
    const presence: P = { a: "present", b: "present" };
    expect(drawPresence(presence, hidden)).toEqual({ a: "away", b: "present" });
    expect(drawPresence(presence, new Set())).toBe(presence);
    expect(drawPresence(undefined, hidden)).toBeUndefined();
  });

  it("drawPresence marks present off-seat seats vacant; absent seats stay as they are", () => {
    const presence: P = { a: "present", b: "away" };
    expect(drawPresence(presence, new Set(), new Set(["a", "b", "zz"]))).toEqual({
      a: "vacant",
      b: "away",
    });
  });

  it("drawPresence: away (walk-in) wins over vacant; same object when both sets are empty; undefined stays undefined", () => {
    const presence: P = { a: "present", b: "present" };
    expect(drawPresence(presence, new Set(["a"]), new Set(["a", "b"]))).toEqual({
      a: "away",
      b: "vacant",
    });
    expect(drawPresence(presence, new Set(), new Set())).toBe(presence);
    expect(drawPresence(undefined, new Set(), new Set(["a"]))).toBeUndefined();
  });

  it("skipAll empties the walks", () => {
    const state = run([{ kind: "in", seat: "a", who: who("m1") }]);
    expect(skipAll(state).walks).toEqual([]);
    expect(hiddenSeats(skipAll(state)).size).toBe(0);
  });

  it("only Esc alone skips", () => {
    expect(isSkipEvent({ type: "keydown", key: "Escape" })).toBe(true);
    for (const m of ["shiftKey", "ctrlKey", "altKey", "metaKey"]) {
      expect(isSkipEvent({ type: "keydown", key: "Escape", [m]: true })).toBe(false);
    }
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(isSkipEvent({ type: "keydown", key: "Escape", target: { tagName } })).toBe(false);
    }
    expect(
      isSkipEvent({ type: "keydown", key: "Escape", target: { isContentEditable: true } }),
    ).toBe(false);
    expect(isSkipEvent({ type: "pointerdown" })).toBe(false);
    expect(isSkipEvent({ type: "click" })).toBe(false);
    for (const key of ["a", "Tab", " ", "Enter", "ArrowUp"]) {
      expect(isSkipEvent({ type: "keydown", key })).toBe(false);
    }
    expect(isSkipEvent({ type: "keyup", key: "Escape" })).toBe(false);
  });
});

describe("presenceStep layout change", () => {
  it("presence arriving before the new room's layout does not walk anyone in", () => {
    const l1 = layout();
    const l2 = layout();
    const first = presenceStep(null, {
      roomId: "r1",
      layout: l1,
      presence: { a: "away" } as P,
      views: V,
    });
    // room switch: new presence answer while the old layout is still current
    const mid = presenceStep(first.baseline, {
      roomId: "r2",
      layout: l1,
      presence: { a: "present" } as P,
      views: V,
    });
    expect(mid.intents).toEqual([]);
    // the new layout arrives with the same answer
    const done = presenceStep(mid.baseline, {
      roomId: "r2",
      layout: l2,
      presence: { a: "present" } as P,
      views: V,
    });
    expect(done.intents).toEqual([]);
    expect(done.baseline?.layout).toBe(l2);
    const next = presenceStep(done.baseline, {
      roomId: "r2",
      layout: l2,
      presence: { a: "away" } as P,
      views: V,
    });
    expect(next.intents).toHaveLength(1);
  });

  it("the same-room layout object keeps the baseline", () => {
    const l = layout();
    const first = presenceStep(null, {
      roomId: "r1",
      layout: l,
      presence: { a: "away" } as P,
      views: V,
    });
    const next = presenceStep(first.baseline, {
      roomId: "r1",
      layout: l,
      presence: { a: "present" } as P,
      views: V,
    });
    expect(next.intents).toHaveLength(1);
  });
});

describe("finished walk-out", () => {
  it("is invisible once done", () => {
    const [w] = run([{ kind: "out", seat: "a", who: who("m1") }]).walks;
    expect(w.kind).toBe("walk");
    expect(walkFrame(w, T0).alpha).toBe(1);
    expect(walkFrame(w, T0 + w.duration)).toMatchObject({ done: true, alpha: 0 });
  });
});

describe("walk-in to a desk-only seat", () => {
  it("ends at its spot with the view from its direction", () => {
    const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    const l = layout();
    const g = walkGrid(l, registrySpecs, { a: DESK });
    expect(g.chairs.a).toBeUndefined();
    expect(g.spots.a).toMatchObject({ x: 4, y: 2, dir: "n" });
    const [w] = startWalks(NO_WALKS, [{ kind: "in", seat: "a", who: who("m1") }], g, T0, {
      reduced: false,
    }).walks;
    expect(w.path.at(-1)).toMatchObject({ x: 4, y: 2 });
    expect(w).toMatchObject({
      mode: "in",
      endPose: { anim: "stand", dir: "n", frame: 0 },
      hideSeat: "a",
    });
  });
});

describe("sit<->stand transition (GAME-011)", () => {
  const withT = (intents: Intent[], transition = true, reduced = false) =>
    startWalks(NO_WALKS, intents, gridOf(layout()), T0, { reduced, transition });
  const [inPlain] = run([{ kind: "in", seat: "a", who: who("m1") }]).walks;
  const [inT] = withT([{ kind: "in", seat: "a", who: who("m1") }]).walks;
  const [outT] = withT([{ kind: "out", seat: "a", who: who("m1") }]).walks;
  const [moveT] = withT([{ kind: "move", from: "a", to: "b", who: who("m1") }]).walks;
  const walkMs = (w: typeof inT) => w.duration - w.leadMs - w.tailMs;

  it("TRANSITION_MS is 150", () => {
    expect(TRANSITION_MS).toBe(150);
  });

  it("in with transition: walkFrame is walk, then trans at the chair facing the chair direction for TRANSITION_MS, then done", () => {
    expect(inT).toMatchObject({ leadMs: 0, tailMs: TRANSITION_MS });
    expect(inT.duration).toBe(inPlain.duration + TRANSITION_MS);
    const mid = walkFrame(inT, T0 + walkMs(inT) / 2);
    expect(mid.pose.anim).toBe("walk");
    const tail = walkFrame(inT, T0 + walkMs(inT) + 10);
    expect(tail).toMatchObject({
      x: 4,
      y: 2,
      pose: { anim: "trans", dir: "n" },
      done: false,
      bob: 0,
      alpha: 1,
    });
    expect(walkFrame(inT, T0 + inT.duration - 1).pose.anim).toBe("trans");
    expect(walkFrame(inT, T0 + inT.duration)).toMatchObject({
      pose: { anim: "sit", dir: "n" },
      done: true,
    });
  });

  it("out with transition: trans at the chair first, then the walk, no sit pose during the walk", () => {
    expect(outT).toMatchObject({ leadMs: TRANSITION_MS, tailMs: 0 });
    const first = walkFrame(outT, T0);
    expect(first).toMatchObject({ x: 4, y: 2, pose: { anim: "trans", dir: "n" }, done: false });
    expect(walkFrame(outT, T0 + TRANSITION_MS - 1).pose.anim).toBe("trans");
    for (let t = TRANSITION_MS; t < outT.duration; t += 25)
      expect(walkFrame(outT, T0 + t).pose.anim, `t=${t}`).not.toMatch(/^(sit|trans)$/);
    expect(walkFrame(outT, T0 + outT.duration)).toMatchObject({ done: true, alpha: 0 });
  });

  it("move has lead and tail", () => {
    expect(moveT).toMatchObject({ leadMs: TRANSITION_MS, tailMs: TRANSITION_MS });
    expect(walkFrame(moveT, T0).pose).toMatchObject({ anim: "trans", dir: "n" });
    expect(walkFrame(moveT, T0 + moveT.duration - 1).pose.anim).toBe("trans");
    expect(walkFrame(moveT, T0 + moveT.duration).done).toBe(true);
    expect(moveT.duration).toBe(walkMs(moveT) + 2 * TRANSITION_MS);
  });

  it("without transition the timing and poses are unchanged", () => {
    expect(inPlain).toMatchObject({ leadMs: 0, tailMs: 0 });
    expect(withT([{ kind: "in", seat: "a", who: who("m1") }], false).walks).toEqual([inPlain]);
    expect(walkFrame(inPlain, T0 + inPlain.duration - 1).pose.anim).toBe("walk");
  });

  it("fades and desk-only (stand pose) seats get no transition", () => {
    const [fade] = startWalks(
      NO_WALKS,
      [{ kind: "in", seat: "a", who: who("m1") }],
      gridOf(layout({ fixtures: [] })),
      T0,
      { reduced: false, transition: true },
    ).walks;
    expect(fade).toMatchObject({ kind: "fade", leadMs: 0, tailMs: 0, duration: FADE_MS });
    const grid = gridOf(layout());
    const standGrid = {
      ...grid,
      spots: { ...grid.spots, a: { ...grid.spots.a, pose: "stand" as const } },
    };
    const [w] = startWalks(NO_WALKS, [{ kind: "in", seat: "a", who: who("m1") }], standGrid, T0, {
      reduced: false,
      transition: true,
    }).walks;
    expect(w).toMatchObject({ leadMs: 0, tailMs: 0, duration: inPlain.duration });
  });

  it("the 4300 ms cap applies to the walking part", () => {
    const long = layout({ w: 30, h: 30, seats: [desk("a", 28, 28)] });
    const [w] = startWalks(
      NO_WALKS,
      [{ kind: "in", seat: "a", who: who("m1") }],
      gridOf(long),
      T0,
      { reduced: false, transition: true },
    ).walks;
    expect(w.path.length - 1).toBeGreaterThan(MAX_WALK_MS / STEP_MS);
    expect(w.duration).toBe(MAX_WALK_MS + TRANSITION_MS);
  });

  it("reduced motion starts nothing, with transition: true", () => {
    expect(withT([{ kind: "in", seat: "a", who: who("m1") }], true, true)).toEqual(NO_WALKS);
  });

  it("walkerOps with the committed manifest draws avatar.body.trans.<d> and avatar.shirt.trans.<d>", () => {
    expect(hasTransition(manifest)).toBe(true);
    for (const dir of ["s", "e", "n", "w"] as const) {
      const keys = walkerOps(manifest, who("m1"), { anim: "trans", dir, frame: 0 }, 2, 1).map(
        (o) => o.key,
      );
      expect(keys).toContain(`avatar.body.trans.${dir === "w" ? "w" : dir}`);
      expect(keys).toContain(`avatar.shirt.trans.${dir}`);
    }
  });

  it("a manifest without the trans keys has no transition and a walk planned with transition:false never requests them", () => {
    const frames = Object.fromEntries(
      Object.entries(manifest.frames).filter(([k]) => !k.includes(".trans.")),
    );
    const bare = { ...manifest, frames };
    expect(hasTransition(bare)).toBe(false);
    for (let t = 0; t <= inPlain.duration; t += 50) {
      const f = walkFrame(inPlain, T0 + t);
      const keys = walkerOps(bare, inPlain.who, f.pose, f.x, f.y).map((o) => o.key);
      expect(keys.some((k) => k.includes(".trans."))).toBe(false);
    }
  });
});

describe("desk-only and chair-only seats", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const chair = { ...desk("c", 1, 3), sprite: "chair.office" };
  const shapes = { a: DESK, c: CHAIR };
  const grid = (l = layout({ seats: [desk("a", 4, 1), chair] })) =>
    walkGrid(l, registrySpecs, shapes);
  const go = (intents: Intent[], g = grid(), reduced = false) =>
    startWalks(NO_WALKS, intents, g, T0, { reduced });

  it("no door: a fade at the spot with the spot's view, in and out", () => {
    const g = grid(layout({ seats: [desk("a", 4, 1), chair], fixtures: [] }));
    for (const seat of ["a", "c"]) {
      const spot = g.spots[seat];
      const [inFade] = go([{ kind: "in", seat, who: who("m1") }], g).walks;
      expect(inFade).toMatchObject({ kind: "fade", mode: "in", hideSeat: seat });
      expect(inFade.path).toEqual([spot]);
      expect(inFade).toMatchObject({ endPose: restPose(spot) });
      const [outFade] = go([{ kind: "out", seat, who: who("m1") }], g).walks;
      expect(outFade).toMatchObject({ kind: "fade", mode: "out", hideSeat: null });
      expect(outFade.path).toEqual([spot]);
      expect(outFade).toMatchObject({ startPose: restPose(spot) });
    }
  });

  it("reduced motion starts nothing", () => {
    for (const seat of ["a", "c"]) {
      for (const intent of [
        { kind: "in", seat, who: who("m1") },
        { kind: "out", seat, who: who("m1") },
        { kind: "move", from: seat, to: seat === "a" ? "c" : "a", who: who("m1") },
      ] as Intent[]) {
        expect(go([intent], grid(), true)).toEqual(NO_WALKS);
      }
    }
  });

  it("out starts on the spot and move goes spot to spot", () => {
    const g = grid();
    const [out] = go([{ kind: "out", seat: "a", who: who("m1") }], g).walks;
    expect(out.path[0]).toMatchObject({ x: g.spots.a.x, y: g.spots.a.y });
    const [mv] = go([{ kind: "move", from: "a", to: "c", who: who("m1") }], g).walks;
    expect(mv.path[0]).toMatchObject({ x: g.spots.a.x, y: g.spots.a.y });
    expect(mv.path.at(-1)).toMatchObject({ x: g.spots.c.x, y: g.spots.c.y });
    expect(mv).toMatchObject({ mode: "move", hideSeat: "c" });
  });
});

describe("walkProgress", () => {
  const base = (over: Partial<ActiveWalk> = {}): ActiveWalk => ({
    id: "w",
    seed: "w",
    kind: "walk",
    mode: "move",
    who: who("w"),
    path: [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 })),
    t0: 1000,
    duration: 4 * 100 + 150 + 150,
    leadMs: 150,
    tailMs: 150,
    startPose: null,
    endPose: null,
    hideSeat: null,
    ...over,
  });
  const at = (w: ActiveWalk, ms: number) => walkProgress(w, w.t0 + ms).phase;

  it("without petTailMs the phase boundaries equal the old walkFrame ones", () => {
    const w = base();
    expect(at(w, 149)).toBe("lead");
    expect(at(w, 150)).toBe("walk");
    expect(at(w, 549)).toBe("walk");
    expect(at(w, 550)).toBe("tail");
    expect(at(w, 699)).toBe("tail");
    expect(at(w, 700)).toBe("done");
    expect(walkFrame(w, w.t0 + 549).pose.anim).toBe("walk");
    expect(walkFrame(w, w.t0 + 550).pose.anim).toBe("trans");
    expect(walkFrame(w, w.t0 + 700).done).toBe(true);
  });

  it("petTailMs: walk ends at leadMs + walkMs, then tail, then petTail, done at duration", () => {
    const w = base({ petTailMs: 200, duration: 900 });
    expect(at(w, 549)).toBe("walk");
    expect(at(w, 550)).toBe("tail");
    expect(at(w, 699)).toBe("tail");
    expect(at(w, 700)).toBe("petTail");
    expect(at(w, 899)).toBe("petTail");
    expect(at(w, 900)).toBe("done");
    expect(walkProgress(w, w.t0 + 800).petPos).toBeCloseTo(4 + 100 / 100);
    expect(walkProgress(w, w.t0 + 900).petPos).toBeCloseTo(4 + 2);
  });

  it("capped walk: segMs = walkMs / segments", () => {
    const w = base({ leadMs: 0, tailMs: 0, duration: 2000 });
    expect(walkProgress(w, w.t0 + 500)).toMatchObject({ pos: 1, i: 1, f: 0 });
    expect(walkProgress(w, w.t0 + 750).pos).toBeCloseTo(1.5);
  });

  it("owner holds endPose at the path end, done false, during petTail", () => {
    const end = { anim: "sit", dir: "n", frame: 0 } as const;
    const w = base({ petTailMs: 200, duration: 900, endPose: end });
    expect(walkFrame(w, w.t0 + 800)).toMatchObject({ x: 4, y: 0, pose: end, done: false });
    expect(walkFrame(w, w.t0 + 900).done).toBe(true);
  });
});

describe("pet fields (GAME-041)", () => {
  const pw = (seed: string) => ({ seed, look: null, pet: "pet.cat_orange" });
  const pv = (seed: string): SeatView => ({ ...view(seed), pet: "pet.cat_orange" });
  const g = () => gridOf(layout());
  const seatRests = () =>
    seatPetRests(
      [
        { seatId: "a", memberId: "m1", prefix: "pet.cat_orange", x: 4, y: 2, dir: "n" },
        { seatId: "b", memberId: "m2", prefix: "pet.cat_orange", x: 1, y: 4, dir: "s" },
      ],
      g(),
    );
  const plan = (intent: Intent, rests = seatRests(), transition = false) =>
    planWalk(intent, g(), T0, transition, rests);
  const restOf = (seat: string) => {
    const r = seatRests()[seat];
    return { x: r.tileX, y: r.tileY, dx: r.dx };
  };

  it("who.pet comes from SeatView.pet; absent without a pet", () => {
    const next = { presence: { a: "present" } as P, views: { a: pv("m1") } };
    const [withPet] = diffPresence({ presence: {}, views: next.views }, next);
    expect(withPet).toMatchObject({ kind: "in", who: { pet: "pet.cat_orange" } });
    const plain = { presence: next.presence, views: views({ a: "m1" }) };
    const [noPet] = diffPresence({ presence: {}, views: plain.views }, plain);
    expect(noPet.who).not.toHaveProperty("pet");
  });

  it("in: petFrom = door tile, petTo = seat rest, petTailMs = bridge x segMs", () => {
    const [w] = plan({ kind: "in", seat: "b", who: pw("m2") });
    expect(w.petFrom).toEqual({ ...w.path[0], dx: 0 });
    expect(w.petTo).toEqual(restOf("b"));
    const segMs = (w.duration - (w.petTailMs ?? 0)) / (w.path.length - 1);
    expect(w.petTailMs).toBeCloseTo(petBridge(w).length * segMs);
    expect(petBridge(w)).toHaveLength(2);
    const [a] = plan({ kind: "in", seat: "a", who: pw("m1") });
    expect(petBridge(a)).toHaveLength(0);
    expect(a.petTailMs).toBe(0);
    expect(w.duration).toBeCloseTo(
      Math.min(MAX_WALK_MS, STEP_MS * (w.path.length - 1)) + (w.petTailMs ?? 0),
    );
  });

  it("out: petFrom = seat rest, no petTo, petTailMs 0", () => {
    const [w] = plan({ kind: "out", seat: "a", who: pw("m1") });
    expect(w.petFrom).toEqual(restOf("a"));
    expect(w.petTo).toBeUndefined();
    expect(w.petTailMs).toBe(0);
  });

  it("move: petFrom = rests[from], petTo = rests[to]", () => {
    const [w] = plan({ kind: "move", from: "a", to: "b", who: pw("m1") });
    expect(w.petFrom).toEqual(restOf("a"));
    expect(w.petTo).toEqual(restOf("b"));
  });

  it("no who.pet: no pet fields and duration unchanged", () => {
    const [w] = plan({ kind: "in", seat: "a", who: who("m1") });
    expect(w).not.toHaveProperty("petFrom");
    expect(w).not.toHaveProperty("petTo");
    expect(w).not.toHaveProperty("petTailMs");
    expect(w.duration).toBe(Math.min(MAX_WALK_MS, STEP_MS * (w.path.length - 1)));
  });

  it("seat without a rest entry: petFrom = path[0], no petTo", () => {
    const [w] = plan({ kind: "in", seat: "a", who: pw("m1") }, {});
    expect(w.petFrom).toEqual({ ...w.path[0], dx: 0 });
    expect(w.petTo).toBeUndefined();
    expect(w.petTailMs).toBe(0);
  });

  it("fade in/out: petFrom = the seat rest tile", () => {
    const noDoor = gridOf(layout({ fixtures: [] }));
    for (const kind of ["in", "out"] as const) {
      const [w] = planWalk({ kind, seat: "a", who: pw("m1") }, noDoor, T0, false, seatRests());
      expect(w).toMatchObject({ kind: "fade", petFrom: restOf("a") });
    }
  });

  it("stampPet: a petFrom farther than one tile from path[0] becomes path[0]", () => {
    const [w] = plan({ kind: "in", seat: "a", who: pw("m1") });
    const far = stampPet(w, { x: 6, y: 4, dx: 0 }, null);
    expect(far.petFrom).toEqual({ ...w.path[0], dx: 0 });
    const next = stampPet(w, { x: w.path[0].x, y: w.path[0].y + 1, dx: 0 }, null);
    expect(next.petFrom).toMatchObject({ y: w.path[0].y + 1 });
  });

  it("petBridge: none at path[len-2], [to] when adjacent, via the owner's last tile when two apart", () => {
    const path = [0, 1, 2, 3].map((x) => ({ x, y: 0 }));
    const w = (to: { x: number; y: number; dx?: number }): ActiveWalk => ({
      id: "p",
      seed: "p",
      kind: "walk",
      mode: "move",
      who: pw("p"),
      path,
      t0: 0,
      duration: 300,
      leadMs: 0,
      tailMs: 0,
      startPose: null,
      endPose: null,
      hideSeat: null,
      petFrom: path[0],
      petTo: to,
    });
    expect(petBridge(w({ x: 2, y: 0 }))).toEqual([]);
    expect(petBridge(w({ x: 2, y: 1 }))).toEqual([{ x: 2, y: 1 }]);
    expect(petBridge(w({ x: 3, y: 0, dx: 8 }))).toEqual([{ x: 3, y: 0, dx: 8 }]);
    expect(petBridge(w({ x: 4, y: 0 }))).toEqual([
      { x: 3, y: 0, dx: 0 },
      { x: 4, y: 0 },
    ]);
    expect(petBridge(w({ x: 6, y: 3 }))).toEqual([]);
    expect(petNode(w({ x: 4, y: 0 }), 0)).toEqual({ x: 0, y: 0 });
    expect(petNode(w({ x: 4, y: 0 }), 1)).toEqual({ x: 0, y: 0 });
    expect(petNode(w({ x: 4, y: 0 }), 3)).toEqual({ x: 2, y: 0 });
    expect(petNode(w({ x: 4, y: 0 }), 5)).toEqual({ x: 4, y: 0 });
    expect(petNode(w({ x: 4, y: 0 }), 9)).toEqual({ x: 4, y: 0 });
  });

  it("startWalks: reduced motion is NO_WALKS (no pet state)", () => {
    const s = startWalks(NO_WALKS, [{ kind: "in", seat: "a", who: pw("m1") }], g(), T0, {
      reduced: true,
      rests: seatRests(),
    });
    expect(s).toEqual(NO_WALKS);
  });

  it("startWalks passes the rests to the planner", () => {
    const s = startWalks(NO_WALKS, [{ kind: "in", seat: "a", who: pw("m1") }], g(), T0, {
      reduced: false,
      rests: seatRests(),
    });
    expect(s.walks[0].petTo).toEqual(restOf("a"));
  });
});

describe("lobby (PRE-16)", () => {
  const lobbyLayout = (fixtures: RoomLayout["fixtures"]): RoomLayout => ({
    w: 8,
    h: 5,
    floors: [],
    seats: [],
    fixtures,
  });
  const door = { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 as const };
  const withDoor = walkGrid(lobbyLayout([door]), registrySpecs);
  const noDoor = walkGrid(lobbyLayout([]), registrySpecs);
  const lw = (seed: string) => ({ seed, look: null });
  const lobby = (...ids: string[]) => new Map(ids.map((id) => [id, lw(id)]));

  it("W1 a seated-only roster gives identical intents with lobby absent and empty", () => {
    const first = presenceStep(null, { roomId: "r1", presence: { a: "away" } as P, views: V });
    const next = { roomId: "r1", presence: { a: "present" } as P, views: V };
    const plain = presenceStep(first.baseline, next);
    const empty = presenceStep(first.baseline, { ...next, lobby: new Map() });
    expect(plain.intents.length).toBe(1);
    expect(empty.intents).toEqual(plain.intents);
  });

  it("W2 diffLobby: in for a new id, out for a gone id, seat null; the first answer is a baseline only", () => {
    const first = presenceStep(null, {
      roomId: "L",
      presence: {},
      views: {},
      lobby: lobby("Hằng"),
    });
    expect(first.intents).toEqual([]);
    const next = presenceStep(first.baseline, {
      roomId: "L",
      presence: {},
      views: {},
      lobby: lobby("Đức Anh"),
    });
    expect(next.intents).toEqual([
      { kind: "out", seat: null, who: lw("Hằng") },
      { kind: "in", seat: null, who: lw("Đức Anh") },
    ]);
  });

  it("W3 planWalk lobby in with a door: a fade-in at the spawn tile, standing, no hidden seat", () => {
    const [w] = planWalk({ kind: "in", seat: null, who: lw("m1") }, withDoor, 0, true);
    expect(withDoor.entries).toContainEqual(w.path[0]);
    expect(w).toMatchObject({
      kind: "fade",
      mode: "in",
      hideSeat: null,
      duration: FADE_MS,
      startPose: { anim: "stand" },
    });
    expect(w.path).toHaveLength(1);
  });

  it("W4 planWalk lobby in with no door: a fade at a free tile; with no free tile: none", () => {
    const [w] = planWalk({ kind: "in", seat: null, who: lw("m1") }, noDoor, 0, true);
    expect(w).toMatchObject({ kind: "fade", mode: "in" });
    expect(noDoor.free[w.path[0].y * noDoor.w + w.path[0].x]).toBe(1);
    const full = { ...noDoor, free: new Uint8Array(noDoor.w * noDoor.h) };
    expect(planWalk({ kind: "in", seat: null, who: lw("m1") }, full, 0, true)).toEqual([]);
  });

  it("W5 startWalks reduced: no walks for lobby intents", () => {
    const state = startWalks(NO_WALKS, [{ kind: "in", seat: null, who: lw("m1") }], withDoor, 0, {
      reduced: true,
    });
    expect(state.walks).toEqual([]);
  });
});
