import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fnv1a } from "./avatar";
import { fromAvatarLook } from "./character";
import {
  characterPainter,
  layerPainters,
  masksFor,
  petPainters,
  opsRect,
  sortPainters,
  type Occluder,
} from "./depth";
import { atLobby, atSeat, type Motion } from "./move";
import { buildDrawList, TILE, type AmbientItem, type IdleSeat } from "./placement";
import { PET_SLEEP_MS, petKey, type PetRest } from "./pet";
import { resolveLook } from "./pixel-look";
import type { SpriteManifest } from "./types";
import { offSeatRests, offSeatSleepers, petFrame } from "./pet-follow";
import { stampPet, walkerOps, type ActiveWalk, type WalkFrame, type Who } from "./walk";
import { registrySpecs } from "./item-spec";
import { walkGrid } from "./walk-path";
import type { Wave } from "./wave";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const who: Who = { seed: "w1", look: null };
const stand = (x: number, y: number): WalkFrame => ({
  x,
  y,
  pose: { anim: "stand", dir: "s", frame: 0 },
  alpha: 1,
  bob: 0,
  done: false,
});
/** A box occluder covering `w` x `d` tiles whose front row is `row`. */
const box = (x: number, row: number, w = 2, d = 1): Occluder => ({
  baseY: (row + 1) * TILE,
  op: {
    type: "placeholder",
    layer: "furniture",
    x: x * TILE,
    y: (row + 1 - d) * TILE - 8,
    w: w * TILE,
    h: d * TILE + 8,
  },
});
const rectOf = (x: number, y: number) => opsRect(walkerOps(manifest, who, stand(x, y).pose, x, y))!;
const feet = (y: number) => (y + 1) * TILE;

describe("opsRect", () => {
  it("is the union of the ops and null for none", () => {
    expect(opsRect([])).toBeNull();
    expect(
      opsRect([
        { x: 0, y: 4, w: 10, h: 10 },
        { x: 5, y: 0, w: 20, h: 6 },
      ]),
    ).toEqual({ x: 0, y: 0, w: 25, h: 14 });
  });
});

describe("masksFor", () => {
  it("a character behind a desk gets the desk and monitor ops", () => {
    const desk = box(1, 3);
    const monitor = box(1, 3, 1, 1);
    expect(masksFor([desk, monitor], feet(2), rectOf(1, 2))).toEqual([desk.op, monitor.op]);
  });

  it("a character in front of a desk gets no mask", () => {
    expect(masksFor([box(1, 3)], feet(4), rectOf(1, 4))).toEqual([]);
  });

  it("same row: the character is in front", () => {
    expect(masksFor([box(1, 3)], feet(3), rectOf(1, 3))).toEqual([]);
  });

  it("fractional y: occluded at y 2.5, not at y 3.0 for a desk with front row 3", () => {
    const desk = box(1, 3);
    expect(masksFor([desk], feet(2.5), rectOf(1, 2.5))).toEqual([desk.op]);
    expect(masksFor([desk], feet(3), rectOf(1, 3))).toEqual([]);
  });

  it("skips occluders whose rect does not overlap the character", () => {
    expect(masksFor([box(8, 3)], feet(2), rectOf(1, 2))).toEqual([]);
  });

  it("a 2-deep sofa uses its front row; a wall op at a later row hides, one at an earlier row does not", () => {
    const sofa = box(1, 4, 2, 2);
    expect(masksFor([sofa], feet(3), rectOf(1, 3))).toEqual([sofa.op]);
    expect(masksFor([sofa], feet(5), rectOf(1, 5))).toEqual([]);
    const wallLater = box(1, 3, 1, 1);
    const wallEarlier = box(1, 1, 1, 1);
    expect(masksFor([wallLater, wallEarlier], feet(2), rectOf(1, 2))).toEqual([wallLater.op]);
  });

  it("a custom image taller than its footprint occludes by its footprint front row", () => {
    const image: Occluder = {
      baseY: 4 * TILE,
      op: {
        type: "image",
        layer: "furniture",
        src: "k",
        version: 1,
        x: TILE,
        y: TILE,
        w: TILE,
        h: 3 * TILE,
      },
    };
    expect(masksFor([image], feet(2), rectOf(1, 2))).toEqual([image.op]);
    expect(masksFor([image], feet(4), rectOf(1, 4))).toEqual([]);
  });
});

describe("characterPainter", () => {
  it("ops from walkerOps, rect from ops, baseY from the unrounded y, mask from masksFor", () => {
    const desk = box(1, 3);
    const f = { ...stand(1, 2.5), bob: 1, alpha: 0.5 };
    const p = characterPainter(manifest, "w1", who, f, [desk]);
    expect(p.ops).toEqual(walkerOps(manifest, who, f.pose, 1, 2.5, 1));
    expect(p).toMatchObject({ id: "w1", kind: "character", baseY: 3.5 * TILE, alpha: 0.5 });
    expect(p.mask).toEqual([desk.op]);
  });
});

describe("sortPainters", () => {
  it("by baseY, then character before ambient, then id", () => {
    const p = (id: string, kind: "character" | "ambient", baseY: number) => ({ id, kind, baseY });
    const list = [
      p("b", "ambient", 64),
      p("z", "character", 64),
      p("a", "character", 64),
      p("c", "character", 32),
    ];
    expect(sortPainters(list).map((x) => x.id)).toEqual(["c", "a", "z", "b"]);
    expect(list[0].id).toBe("b");
  });
});

describe("layerPainters", () => {
  const idleSeat = (dir: IdleSeat["dir"], x: number, y: number): IdleSeat => ({
    seatId: "seat",
    seed: fnv1a("seat"),
    look: fromAvatarLook(resolveLook(null, "seat")),
    mode: "desk_chair",
    dir,
    x: x * TILE,
    y: y * TILE,
    mask: [],
  });
  const base = { ambient: [], own: null, occluders: [], manifest, now: 0 };
  const walkerAt = (y: number) => [{ id: "w1", who, frame: stand(2, y) }];
  const ids = (o: Parameters<typeof layerPainters>[0]) => layerPainters(o).map((p) => p.id);

  it("a walker north of a south-facing idle seat paints before it; one south of it paints after", () => {
    const idle = [idleSeat("s", 2, 4)];
    expect(ids({ ...base, idle, walkers: walkerAt(3) })).toEqual(["w1", "seat"]);
    expect(ids({ ...base, idle, walkers: walkerAt(5) })).toEqual(["seat", "w1"]);
  });

  it("a monitor pulse paints after the south-facing idle seat behind its desk", () => {
    const pulse: AmbientItem = {
      kind: "pulse",
      id: "seat:screen:0",
      seed: 0,
      ms: 500,
      n: 2,
      x: 70,
      y: 170,
      w: 8,
      h: 4,
      baseY: 6 * TILE,
    };
    // now = 500: the pulse is on frame 1.
    const out = layerPainters({
      ...base,
      idle: [idleSeat("s", 2, 4)],
      ambient: [pulse],
      walkers: [],
      now: 500,
    });
    expect(out.map((p) => p.id)).toEqual(["seat", "seat:screen:0"]);
  });

  it("the own character is sorted by depth, not drawn last", () => {
    const own = { who: { seed: "me", look: null }, frame: stand(4, 1) };
    expect(ids({ ...base, idle: [], walkers: walkerAt(3), own })).toEqual(["own", "w1"]);
    expect(ids({ ...base, idle: [], walkers: walkerAt(0), own })).toEqual(["w1", "own"]);
  });
  it("remote motions are sorted by depth with the walkers; a standing rest is drawn; a seat rest is not", () => {
    const m = (seatId: string, rest: Motion["rest"]): Motion => ({ ...atSeat(seatId, who), rest });
    const remote = [
      m("s1", { kind: "stand", tile: { x: 2, y: 3 }, dir: "s" }),
      m("s2", { kind: "seat" }),
    ];
    expect(ids({ ...base, idle: [], walkers: walkerAt(5), remote })).toEqual(["remote:s1", "w1"]);
    expect(ids({ ...base, idle: [], walkers: walkerAt(1), remote })).toEqual(["w1", "remote:s1"]);
  });
  describe("wave (SIM-090.2)", () => {
    const waves = new Map<string, Wave>([["s1", { seq: 1, start: 0, reduced: false }]]);
    const m = (rest: Motion["rest"], walk: Motion["walk"] = null): Motion => ({
      ...atSeat("s1", who),
      rest,
      walk,
    });
    const standing: Motion["rest"] = { kind: "stand", tile: { x: 2, y: 3 }, dir: "e" };
    const keysOf = (o: Partial<Parameters<typeof layerPainters>[0]>, id: string) =>
      layerPainters({ ...base, idle: [], walkers: [], ...o })
        .find((p) => p.id === id)!
        .ops.flatMap((op) => ("key" in op ? [op.key] : []));
    const hasWave = (keys: string[]) => keys.some((k) => k.includes(".wave.s."));

    it("a remote standing rest with a wave draws wave keys, then the stand keys after 1.2 s", () => {
      expect(hasWave(keysOf({ remote: [m(standing)], waves, now: 300 }, "remote:s1"))).toBe(true);
      expect(keysOf({ remote: [m(standing)], waves, now: 300 }, "remote:s1")).toContain(
        "avatar.body.wave.s.1",
      );
      expect(hasWave(keysOf({ remote: [m(standing)], waves, now: 1200 }, "remote:s1"))).toBe(false);
      expect(hasWave(keysOf({ remote: [m(standing)], now: 300 }, "remote:s1"))).toBe(false);
    });

    it("a remote sitting rest facing s draws sitwave keys, facing n draws none", () => {
      const sit = (dir: "s" | "n"): Motion["rest"] => ({
        kind: "sit",
        tile: { x: 2, y: 3 },
        dir,
      });
      const front = keysOf({ remote: [m(sit("s"))], waves, now: 0 }, "remote:s1");
      expect(front).toContain("avatar.body.sitwave.s.0");
      expect(hasWave(front)).toBe(false);
      const back = keysOf({ remote: [m(sit("n"))], waves, now: 0 }, "remote:s1");
      expect(back.some((k) => k.includes("wave"))).toBe(false);
      const after = keysOf({ remote: [m(sit("s"))], waves, now: 1200 }, "remote:s1");
      expect(after.some((k) => k.includes("wave"))).toBe(false);
    });

    it("the own resting character waves, the own walking one does not; reduced shows frame 0", () => {
      const own = (resting: boolean) => ({
        who,
        frame: stand(2, 3),
        motion: atSeat("s1", who),
        resting,
      });
      expect(hasWave(keysOf({ own: own(true), waves, now: 0 }, "own"))).toBe(true);
      expect(hasWave(keysOf({ own: own(false), waves, now: 0 }, "own"))).toBe(false);
      const reduced = new Map<string, Wave>([["s1", { seq: 1, start: 0, reduced: true }]]);
      for (const now of [0, 300, 4999])
        expect(keysOf({ own: own(true), waves: reduced, now }, "own")).toContain(
          "avatar.body.wave.s.0",
        );
    });

    // SIM-249: a member with a seat who is away keeps `seatId`, so the seat-keyed wave finds them.
    it("a seated member at a scene spot or a xì dách chair waves under the seat id", () => {
      const tile = { x: 2, y: 3 };
      const spot = m({ kind: "sit", tile, dir: "s", pose: "stand" });
      const chair = m({ kind: "sit", tile, dir: "s", chair: 0 });
      expect(keysOf({ remote: [spot], waves, now: 0 }, "remote:s1")).toContain(
        "avatar.body.wave.s.0",
      );
      expect(keysOf({ remote: [chair], waves, now: 0 }, "remote:s1")).toContain(
        "avatar.body.sitwave.s.0",
      );
    });

    describe("lobby characters (SIM-249)", () => {
      const spawn = { x: 2, y: 3 };
      const home = atLobby(who, spawn);
      const mine = (start = 0, reduced = false) =>
        new Map<string, Wave>([[home.memberId, { seq: 1, start, reduced }]]);
      const own = (resting: boolean) => ({
        who,
        frame: stand(2, 3),
        motion: home,
        resting,
      });
      const remote = (rest: Motion["rest"]) => ({ ...home, rest });
      const id = `remote:${home.memberId}`;

      it("at the spawn tile waves frames 0 and 1, then stands after 1.2 s", () => {
        const at = (now: number) => keysOf({ remote: [home], waves: mine(), now }, id);
        expect(at(0)).toContain("avatar.body.wave.s.0");
        expect(at(300)).toContain("avatar.body.wave.s.1");
        expect(at(1200).some((k) => k.includes("wave"))).toBe(false);
      });

      it("standing east turns to the viewer; sitting s draws sitwave, sitting n none", () => {
        const at = (rest: Motion["rest"]) =>
          keysOf({ remote: [remote(rest)], waves: mine(), now: 0 }, id);
        expect(at({ kind: "stand", tile: spawn, dir: "e" })).toContain("avatar.body.wave.s.0");
        expect(at({ kind: "sit", tile: spawn, dir: "s" })).toContain("avatar.body.sitwave.s.0");
        expect(at({ kind: "sit", tile: spawn, dir: "n" }).some((k) => k.includes("wave"))).toBe(
          false,
        );
      });

      it("the own one waves at rest, not while walking, and shows the rest of the wave after", () => {
        const waves = mine();
        expect(hasWave(keysOf({ own: own(true), waves, now: 0 }, "own"))).toBe(true);
        expect(hasWave(keysOf({ own: own(false), waves, now: 300 }, "own"))).toBe(false);
        expect(keysOf({ own: own(true), waves, now: 900 }, "own")).toContain(
          "avatar.body.wave.s.1",
        );
      });

      it("reduced motion is the still frame 0 at 0, 300 and 4999 ms", () => {
        for (const now of [0, 300, 4999])
          expect(keysOf({ remote: [home], waves: mine(0, true), now }, id)).toContain(
            "avatar.body.wave.s.0",
          );
      });
    });
  });
});

describe("pets (GAME-040)", () => {
  const rest = (over: Partial<PetRest> = {}): PetRest => ({
    seatId: "seat",
    memberId: "m1",
    prefix: "pet.shiba",
    x: 3,
    y: 4,
    dir: "s",
    tileX: 4,
    tileY: 4,
    dx: 0,
    ...over,
  });
  const idleSeat: IdleSeat = {
    seatId: "seat",
    seed: fnv1a("seat"),
    look: fromAvatarLook(resolveLook(null, "seat")),
    mode: "chair",
    dir: "s",
    x: 3 * TILE,
    y: 4 * TILE,
    mask: [],
  };
  const base = {
    idle: [idleSeat],
    ambient: [],
    walkers: [],
    own: null,
    occluders: [],
    manifest,
    now: 0,
  };

  it("petPainter: a desk whose front row is below the pet is in its mask; one above is not", () => {
    const below = box(3, 5);
    const above = box(3, 2);
    const [p] = petPainters(manifest, rest(), false, [below, above], 0);
    expect(p.kind).toBe("pet");
    expect(p.baseY).toBe(feet(4));
    expect(p.mask).toEqual([below.op]);
  });

  it("petPainter: nothing for a missing frame", () => {
    expect(petPainters(manifest, rest({ prefix: "pet.u-x-1" }), false, [], 0)).toEqual([]);
  });

  it("sortPainters: on equal baseY pet < character < ambient; the old order is unchanged", () => {
    const at = (id: string, kind: "pet" | "character" | "ambient") => ({ id, kind, baseY: 64 });
    expect(
      sortPainters([at("b", "ambient"), at("a", "character"), at("z", "pet")]).map((p) => p.id),
    ).toEqual(["z", "a", "b"]);
    expect(sortPainters([at("b", "character"), at("a", "character")]).map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("layerPainters: an awake pet uses sit.<d> and has no zzz; a sleeping one uses sleep and adds zzz after it", () => {
    const pets = [rest()];
    const awake = layerPainters({ ...base, pets, since: new Map([[petKey("seat", "m1"), 0]]) });
    expect(awake.map((p) => p.id)).toEqual(["pet:seat", "seat"]);
    const awakeFrame = awake[0].ops.find((o) => o.type === "frame" && o.key !== "pet.shadow");
    expect(awakeFrame).toMatchObject({ key: "pet.shiba.sit.s" });
    const since = new Map([[petKey("seat", "m1"), 0]]);
    const asleep = layerPainters({ ...base, pets, since, now: PET_SLEEP_MS });
    expect(asleep.map((p) => p.id)).toEqual(["pet:seat", "seat", "zzz:seat"]);
    expect(asleep[0].ops.some((o) => o.type === "frame" && o.key === "pet.shiba.sleep")).toBe(true);
    expect(asleep[2].ops.every((o) => o.type === "pixel")).toBe(true);
  });

  it("layerPainters: a pet without a start time is awake", () => {
    const out = layerPainters({ ...base, pets: [rest()], now: PET_SLEEP_MS * 2 });
    expect(out.map((p) => p.id)).toEqual(["pet:seat", "seat"]);
  });

  it("an overlap pet ties with its owner and sorts behind it", () => {
    const out = layerPainters({ ...base, pets: [rest({ tileX: 3, dx: 8 })] });
    expect(out.map((p) => p.id)).toEqual(["pet:seat", "seat"]);
  });
});

describe("walking and standing pets (GAME-041)", () => {
  const pwho: Who = { seed: "w1", look: null, pet: "pet.shiba" };
  const grid = walkGrid({ w: 10, h: 10, floors: [], seats: [], fixtures: [] }, registrySpecs);
  const walk = (id: string, y: number, w: Who = pwho): ActiveWalk =>
    stampPet(
      {
        id,
        seed: w.seed,
        kind: "walk",
        mode: "move",
        who: w,
        path: [0, 1, 2, 3, 4].map((x) => ({ x, y })),
        t0: 0,
        duration: 4 * 357,
        leadMs: 0,
        tailMs: 0,
        startPose: null,
        endPose: null,
        hideSeat: null,
      },
      { x: 0, y },
      { x: 3, y },
    );
  const base = { idle: [], ambient: [], occluders: [], manifest, now: 357 * 2.5, petGrid: grid };
  const frameOf = (w: ActiveWalk): WalkFrame => ({
    x: 2.5,
    y: w.path[0].y,
    pose: { anim: "walk", dir: "e", frame: 1 },
    alpha: 1,
    bob: 0,
    done: false,
  });
  const motion = (
    seatId: string,
    w: Who,
    rest: Motion["rest"],
    walkM: ActiveWalk | null = null,
  ): Motion => ({
    ...atSeat(seatId, w),
    rest,
    walk: walkM,
  });

  it("presence walker with a pet adds petw:<id> at petFrame, before the owner on a baseY tie", () => {
    const w = walk("w1", 3);
    const out = layerPainters({
      ...base,
      walkers: [{ id: "w1", who: pwho, frame: frameOf(w), walk: w }],
      own: null,
    });
    expect(out.map((p) => p.id)).toEqual(["petw:w1", "w1"]);
    const f = petFrame(w, base.now)!;
    expect(out[0].baseY).toBe((f.y + 1) * TILE);
    expect(out[0].kind).toBe("pet");
    const pet = out[0].ops.find((o) => o.type === "frame" && o.key !== "pet.shadow");
    expect(pet).toMatchObject({ key: expect.stringMatching(/^pet\.shiba\.walk\./) });
  });

  it("remote walking and remote standing pets get painters; seat rest draws none", () => {
    const w = walk("r", 4);
    const remote = [
      motion("s1", pwho, { kind: "seat" }, w),
      motion("s2", pwho, { kind: "stand", tile: { x: 5, y: 6 }, dir: "s" }),
      motion("s3", pwho, { kind: "seat" }),
      motion("s4", { seed: "x", look: null }, { kind: "stand", tile: { x: 7, y: 6 }, dir: "s" }),
    ];
    const out = layerPainters({ ...base, walkers: [], own: null, remote });
    const ids = out.map((p) => p.id);
    expect(ids).toContain("petw:remote:s1");
    expect(ids).toContain("petw:remote:s2");
    expect(ids).not.toContain("petw:remote:s3");
    expect(ids).not.toContain("petw:remote:s4");
    const standing = out.find((p) => p.id === "petw:remote:s2")!;
    expect(standing.baseY).toBe((5 + 1) * TILE);
  });

  it("own standing at rest: static sit painter on the tile behind", () => {
    const m = motion("a", pwho, { kind: "stand", tile: { x: 3, y: 3 }, dir: "e" });
    const frame: WalkFrame = {
      x: 3,
      y: 3,
      pose: { anim: "stand", dir: "e", frame: 0 },
      alpha: 1,
      bob: 0,
      done: true,
    };
    const out = layerPainters({
      ...base,
      walkers: [],
      own: { who: pwho, frame, resting: true, motion: m },
    });
    const pet = out.find((p) => p.id === "petw:own")!;
    expect(pet.baseY).toBe((3 + 1) * TILE);
    expect(pet.ops.some((o) => o.type === "frame" && o.key === "pet.shiba.sit.e")).toBe(true);
    const shadow = pet.ops.find((o) => o.type === "frame" && o.key === "pet.shadow") as {
      x: number;
    };
    expect(shadow.x).toBeLessThan(3 * TILE); // drawn on tile 2, one behind the owner facing east
  });

  it("walking pet is masked by an occluder whose front row is below it", () => {
    const w = walk("w1", 3);
    const desk = box(0, 4, 6);
    const [pet] = layerPainters({
      ...base,
      occluders: [desk],
      walkers: [{ id: "w1", who: pwho, frame: frameOf(w), walk: w }],
      own: null,
    });
    expect(pet.id).toBe("petw:w1");
    expect(pet.mask).toEqual([desk.op]);
  });

  it("reduced (no walks): standing owner's pet is the static sit frame; no zzz painter", () => {
    const m = motion("a", pwho, { kind: "stand", tile: { x: 3, y: 3 }, dir: "s" });
    const frame: WalkFrame = {
      x: 3,
      y: 3,
      pose: { anim: "stand", dir: "s", frame: 0 },
      alpha: 1,
      bob: 0,
      done: true,
    };
    const out = layerPainters({
      ...base,
      now: 10 * 60_000,
      walkers: [],
      own: { who: pwho, frame, resting: true, motion: m },
    });
    expect(out.map((p) => p.id).sort()).toEqual(["own", "petw:own"]);
    expect(out.every((p) => p.kind !== "ambient")).toBe(true);
  });

  it("no pet prefix: no pet painter", () => {
    const plain: Who = { seed: "w1", look: null };
    const w = walk("w1", 3, plain);
    const out = layerPainters({
      ...base,
      walkers: [{ id: "w1", who: plain, frame: frameOf(w), walk: w }],
      own: {
        who: plain,
        frame: frameOf(w),
        motion: motion("a", plain, { kind: "stand", tile: { x: 1, y: 1 }, dir: "s" }),
      },
    });
    expect(out.map((p) => p.id).sort()).toEqual(["own", "w1"]);
  });
});

describe("off-seat rests (GAME-041.1)", () => {
  const pwho: Who = { seed: "m1", look: null, pet: "pet.shiba" };
  const grid = walkGrid({ w: 10, h: 10, floors: [], seats: [], fixtures: [] }, registrySpecs);
  const base = {
    idle: [],
    ambient: [],
    occluders: [],
    manifest,
    now: 0,
    petGrid: grid,
    walkers: [],
    own: null,
  };
  const rm = (seatId: string, rest: Motion["rest"], w: Who = pwho): Motion => ({
    ...atSeat(seatId, w),
    rest,
  });
  const sofa = rm("s1", { kind: "sit", tile: { x: 3, y: 3 }, dir: "s" });
  const standing = rm(
    "s2",
    { kind: "stand", tile: { x: 6, y: 6 }, dir: "s" },
    {
      ...pwho,
      seed: "m2",
    },
  );
  const frameKey = (p: { ops: readonly { type: string; key?: string }[] }) =>
    p.ops.find((o) => o.type === "frame" && o.key !== "pet.shadow")?.key;

  it("a resting remote standing owner's pet is drawn at offSeat[seed]", () => {
    const offSeat = offSeatRests([standing], grid, {});
    const forced = { ...offSeat.m2, tileX: 9, tileY: 9 };
    const out = layerPainters({ ...base, remote: [standing], offSeat: { m2: forced } });
    const p = out.find((x) => x.id === "petw:remote:s2")!;
    expect(p.baseY).toBe(10 * TILE);
  });

  it("a sofa rest that is in pets: drawn once, as pet:spot:x,y (no petw: painter for it)", () => {
    const offSeat = offSeatRests([sofa], grid, {});
    const pets = offSeatSleepers([sofa], offSeat);
    const out = layerPainters({ ...base, remote: [sofa], offSeat, pets });
    const ids = out.map((p) => p.id);
    expect(ids).toContain("pet:spot:3,3");
    expect(ids.filter((i) => i.startsWith("petw:"))).toEqual([]);
  });

  it("sofa pet with since older than 60 s: sleep frame plus zzz:spot:x,y; with a fresh since: sit, no zzz", () => {
    const offSeat = offSeatRests([sofa], grid, {});
    const pets = offSeatSleepers([sofa], offSeat);
    const key = petKey("spot:3,3", "m1");
    const asleep = layerPainters({
      ...base,
      remote: [sofa],
      offSeat,
      pets,
      since: new Map([[key, 0]]),
      now: PET_SLEEP_MS,
    });
    expect(asleep.map((p) => p.id)).toContain("zzz:spot:3,3");
    expect(frameKey(asleep.find((p) => p.id === "pet:spot:3,3")!)).toBe("pet.shiba.sleep");
    const awake = layerPainters({
      ...base,
      remote: [sofa],
      offSeat,
      pets,
      since: new Map([[key, PET_SLEEP_MS]]),
      now: PET_SLEEP_MS,
    });
    expect(awake.map((p) => p.id)).not.toContain("zzz:spot:3,3");
    expect(frameKey(awake.find((p) => p.id === "pet:spot:3,3")!)).toBe("pet.shiba.sit.s");
  });

  it("once the owner walks the pet:spot: painter is gone and the walking pet is drawn", () => {
    const w: ActiveWalk = {
      id: "w",
      seed: "m1",
      kind: "walk",
      mode: "move",
      who: pwho,
      path: [3, 4, 5].map((x) => ({ x, y: 3 })),
      t0: 0,
      duration: 2 * 357,
      leadMs: 0,
      tailMs: 0,
      startPose: null,
      endPose: null,
      hideSeat: null,
    };
    const walking = { ...sofa, walk: stampPet(w, { x: 3, y: 3 }, { x: 4, y: 3 }) };
    const offSeat = offSeatRests([walking], grid, {});
    const pets = offSeatSleepers([walking], offSeat);
    expect(pets).toEqual([]);
    const ids = layerPainters({ ...base, remote: [walking], offSeat, pets, now: 100 }).map(
      (p) => p.id,
    );
    expect(ids).not.toContain("pet:spot:3,3");
    expect(ids).toContain("petw:remote:s1");
  });

  it("SIM-248 a remote lobby character at home draws its pet; the Butterfly circles its head", () => {
    const spawn = { x: 4, y: 4 };
    const lobbyHome = (pet: string) => atLobby({ ...pwho, seed: "m3", pet }, spawn);
    const shiba = lobbyHome("pet.shiba");
    const out = layerPainters({
      ...base,
      remote: [shiba],
      offSeat: offSeatRests([shiba], grid, {}),
    });
    const p = out.find((x) => x.id.startsWith("petw:remote:"))!;
    expect(p).toBeDefined();
    expect(frameKey(p)).toBe("pet.shiba.sit.s");
    const fly = lobbyHome("pet.butterfly");
    const flyIds = layerPainters({
      ...base,
      remote: [fly],
      offSeat: offSeatRests([fly], grid, {}),
    }).map((x) => x.id);
    expect(flyIds.some((id) => id.includes("fly"))).toBe(true);
  });

  it("standing owner's pet: static sit, no zzz, even when since holds a 70 s old time for its key", () => {
    const offSeat = offSeatRests([standing], grid, {});
    const out = layerPainters({
      ...base,
      remote: [standing],
      offSeat,
      since: new Map([[petKey("stand:6,6", "m2"), 0]]),
      now: 70_000,
    });
    const p = out.find((x) => x.id === "petw:remote:s2")!;
    expect(frameKey(p)).toBe("pet.shiba.sit.s");
    expect(out.some((x) => x.id.startsWith("zzz:"))).toBe(false);
  });

  it("reduced (no pets input): a sofa owner's pet is the static sit frame on its OQ-253 tile; no zzz", () => {
    const offSeat = offSeatRests([sofa], grid, {});
    const out = layerPainters({ ...base, remote: [sofa], offSeat, now: 5 * PET_SLEEP_MS });
    const p = out.find((x) => x.id === "petw:remote:s1")!;
    expect(frameKey(p)).toBe("pet.shiba.sit.s");
    expect(p.baseY).toBe((offSeat.m1.tileY + 1) * TILE);
    expect(out.some((x) => x.id.startsWith("zzz:"))).toBe(false);
  });
});

describe("fliers (GAME-046)", () => {
  const B = "pet.butterfly";
  const bwho: Who = { seed: "m1", look: null, pet: B };
  const swho: Who = { seed: "m1", look: null, pet: "pet.shiba" };
  const grid = walkGrid({ w: 10, h: 10, floors: [], seats: [], fixtures: [] }, registrySpecs);
  const rest = (over: Partial<PetRest> = {}): PetRest => ({
    seatId: "seat",
    memberId: "m1",
    prefix: B,
    x: 3,
    y: 4,
    dir: "s",
    tileX: 4,
    tileY: 4,
    dx: 0,
    ...over,
  });
  const idleSeat: IdleSeat = {
    seatId: "seat",
    seed: fnv1a("seat"),
    look: fromAvatarLook(resolveLook(null, "seat")),
    mode: "chair",
    dir: "s",
    x: 3 * TILE,
    y: 4 * TILE,
    mask: [],
  };
  const base = {
    idle: [idleSeat],
    ambient: [],
    walkers: [],
    own: null,
    occluders: [],
    manifest,
    now: 0,
    petGrid: grid,
  };
  const body = (p: { ops: readonly { type: string; key?: string }[] }) =>
    p.ops.find((o) => o.type === "frame" && o.key !== "pet.shadow") as unknown as {
      key: string;
      x: number;
      y: number;
    };
  const idleTop = (out: ReturnType<typeof layerPainters>) =>
    opsRect(out.find((p) => p.id === "seat")!.ops)!.y;
  const clocks = Array.from({ length: 32 }, (_, i) => i * 125);

  it("a seated owner's butterfly circles over the idle seat's head", () => {
    const at = (clock: number) =>
      layerPainters({ ...base, pets: [rest()], fly: { clock, still: false } });
    const dxs = new Set(clocks.map((c) => body(at(c).find((p) => p.id === "pet:seat")!).x));
    expect(dxs.size).toBeGreaterThan(8);
    const out = at(500);
    const top = idleTop(out);
    const b = body(out.find((p) => p.id === "pet:seat")!);
    expect(b.key).toMatch(/^pet\.butterfly\.walk\./);
    expect(b.y).toBeGreaterThanOrEqual(top - 5);
    expect(b.y).toBeLessThanOrEqual(top + 1);
    expect(out.map((p) => p.id)).toContain("flyshadow:pet:seat");
  });

  it("depth: near half sorts right after the owner, far half right before; shadow before the owner", () => {
    for (const c of clocks) {
      const out = layerPainters({ ...base, pets: [rest()], fly: { clock: c, still: false } });
      const ids = out.map((p) => p.id);
      const owner = ids.indexOf("seat");
      const pet = ids.indexOf("pet:seat");
      expect(ids.indexOf("flyshadow:pet:seat")).toBeLessThan(owner);
      const front = out[pet].baseY > out[owner].baseY;
      expect(pet > owner).toBe(front);
    }
    const fronts = clocks.map(
      (c) =>
        layerPainters({ ...base, pets: [rest()], fly: { clock: c, still: false } }).find(
          (p) => p.id === "pet:seat",
        )!.baseY >
        base.idle[0].y + TILE,
    );
    expect(fronts).toContain(true);
    expect(fronts).toContain(false);
  });

  it("no sleep key and no zzz painter long after PET_SLEEP_MS", () => {
    const since = new Map([[petKey("seat", "m1"), 0]]);
    const out = layerPainters({ ...base, pets: [rest()], since, now: PET_SLEEP_MS * 10 });
    expect(out.map((p) => p.id).some((id) => id.startsWith("zzz:"))).toBe(false);
    expect(out.some((p) => p.ops.some((o) => o.type === "frame" && o.key.endsWith(".sleep")))).toBe(
      false,
    );
  });

  it("fly.still: standing own butterfly is the still frame, whatever the clock", () => {
    const m: Motion = {
      ...atSeat("a", bwho),
      rest: { kind: "stand", tile: { x: 3, y: 3 }, dir: "e" },
    };
    const frame: WalkFrame = { ...stand(3, 3), done: true };
    const run = (clock: number) =>
      layerPainters({
        ...base,
        idle: [],
        own: { who: bwho, frame, resting: true, motion: m },
        fly: { clock, still: true },
      });
    const pet = run(0).find((p) => p.id === "petw:own")!;
    expect(body(pet).key).toBe("pet.butterfly.walk.s.0");
    expect(run(777).find((p) => p.id === "petw:own")!.ops).toEqual(pet.ops);
  });

  it("standing and walking owners (own, remote, presence walker) are anchored at the owner's frame; alpha follows a fade", () => {
    const m = (seat: string): Motion => ({
      ...atSeat(seat, bwho),
      rest: { kind: "stand", tile: { x: 5, y: 5 }, dir: "s" },
    });
    const walker: WalkFrame = { ...stand(2, 6), alpha: 0.5 };
    const w: ActiveWalk = stampPet(
      {
        id: "w1",
        seed: "m1",
        kind: "walk",
        mode: "move",
        who: bwho,
        path: [0, 1, 2].map((x) => ({ x, y: 6 })),
        t0: 0,
        duration: 714,
        leadMs: 0,
        tailMs: 0,
        startPose: null,
        endPose: null,
        hideSeat: null,
      },
      { x: 0, y: 6 },
      { x: 1, y: 6 },
    );
    const out = layerPainters({
      ...base,
      idle: [],
      walkers: [{ id: "w1", who: bwho, frame: walker, walk: w }],
      own: { who: bwho, frame: stand(3, 3), resting: true, motion: m("a") },
      remote: [m("r")],
      fly: { clock: 250, still: false },
    });
    const ids = out.map((p) => p.id);
    for (const id of ["petw:w1", "petw:own", "petw:remote:r"]) expect(ids).toContain(id);
    expect(out.find((p) => p.id === "petw:w1")!.alpha).toBe(0.5);
    const ownerTop = opsRect(out.find((p) => p.id === "own")!.ops)!.y;
    const b = body(out.find((p) => p.id === "petw:own")!);
    expect(b.y).toBeGreaterThanOrEqual(ownerTop - 5);
    expect(b.y).toBeLessThanOrEqual(ownerTop + 1);
    // No shiba-style follow painter (petFrame) for the flier on the walk.
    expect(body(out.find((p) => p.id === "petw:w1")!).key).toMatch(/walk\.[es]\./);
  });

  it("non-flying pets: layerPainters output is identical with and without the fly options", () => {
    const m: Motion = {
      ...atSeat("a", swho),
      rest: { kind: "stand", tile: { x: 3, y: 3 }, dir: "e" },
    };
    const frame: WalkFrame = { ...stand(3, 3), done: true };
    const since = new Map([[petKey("seat", "m1"), 0]]);
    const input = {
      ...base,
      pets: [rest({ prefix: "pet.shiba" })],
      since,
      now: PET_SLEEP_MS * 2,
      own: { who: swho, frame, resting: true, motion: m },
    };
    const plain = layerPainters(input);
    expect(layerPainters({ ...input, fly: { clock: 123, still: false } })).toEqual(plain);
    expect(layerPainters({ ...input, fly: { clock: 123, still: true } })).toEqual(plain);
    expect(plain.some((p) => p.id.startsWith("zzz:"))).toBe(true);
  });
});

describe("hiddenPets (GAM-11)", () => {
  const grid = walkGrid({ w: 10, h: 10, floors: [], seats: [], fixtures: [] }, registrySpecs);
  const pet = (seed: string, key = "pet.shiba"): Who => ({ seed, look: null, pet: key });
  const rest = (seatId: string, memberId: string, prefix = "pet.shiba"): PetRest => ({
    seatId,
    memberId,
    prefix,
    x: 3,
    y: 4,
    dir: "s",
    tileX: 4,
    tileY: 4,
    dx: 0,
  });
  const idleOf = (seatId: string): IdleSeat => ({
    seatId,
    seed: fnv1a(seatId),
    look: fromAvatarLook(resolveLook(null, seatId)),
    mode: "chair",
    dir: "s",
    x: 3 * TILE,
    y: 4 * TILE,
    mask: [],
  });
  const at = (who: Who, kind: "stand" | "sit", x: number): Motion => ({
    ...atSeat(who.seed, who),
    rest: { kind, tile: { x, y: 6 }, dir: "s" },
  });
  const walking = (who: Who): ActiveWalk =>
    stampPet(
      {
        id: `walk-${who.seed}`,
        seed: who.seed,
        kind: "walk",
        mode: "move",
        who,
        path: [0, 1, 2, 3, 4].map((x) => ({ x, y: 8 })),
        t0: 0,
        duration: 4 * 357,
        leadMs: 0,
        tailMs: 0,
        startPose: null,
        endPose: null,
        hideSeat: null,
      },
      { x: 0, y: 8 },
      { x: 3, y: 8 },
    );
  const lobby = atLobby(pet("lobby"), { x: 8, y: 2 });
  const walk = walking(pet("walker"));
  const fly = walking(pet("flier", "pet.butterfly"));
  const own = at(pet("own"), "stand", 1);
  const o = {
    idle: [idleOf("s1"), idleOf("s2"), idleOf("s3")],
    ambient: [],
    occluders: [],
    manifest,
    now: PET_SLEEP_MS,
    petGrid: grid,
    walkers: [walk, fly].map((w) => ({ id: w.id, who: w.who, walk: w, frame: stand(1, 8) })),
    own: { who: own.who, frame: stand(1, 6), motion: own },
    remote: [at(pet("standing"), "stand", 3), at(pet("sofa"), "sit", 5), lobby],
    pets: [rest("s1", "seated"), rest("s2", "asleep"), rest("s3", "seatfly", "pet.butterfly")],
    since: new Map([[petKey("s2", "asleep"), 0]]),
  };
  const members = [
    "seated",
    "asleep",
    "seatfly",
    "walker",
    "flier",
    "own",
    "standing",
    "sofa",
    "lobby",
  ];
  const all = layerPainters(o);
  const ofPets = (list: ReturnType<typeof layerPainters>) =>
    list.filter((p) => p.kind === "pet" || p.id.startsWith("zzz:")).map((p) => p.id);

  it("an empty set gives the same output", () => {
    expect(layerPainters({ ...o, hiddenPets: new Set() })).toEqual(all);
  });

  it("hides every way a pet is drawn; the owners stay", () => {
    expect(ofPets(all).length).toBeGreaterThanOrEqual(members.length);
    const none = layerPainters({ ...o, hiddenPets: new Set(members) });
    expect(ofPets(none)).toEqual([]);
    const owners = (list: typeof all) => list.filter((p) => p.kind === "character");
    expect(owners(none)).toEqual(owners(all));
  });

  it("each member hides their own pet only", () => {
    for (const member of members) {
      const out = layerPainters({ ...o, hiddenPets: new Set([member]) });
      expect([member, out.length < all.length]).toEqual([member, true]);
      for (const p of out) expect(all).toContainEqual(p);
      const gone = ofPets(all).filter((id) => !ofPets(out).includes(id));
      expect(gone.length).toBeGreaterThan(0);
      expect(gone.length).toBeLessThanOrEqual(3);
    }
  });

  it("adds the arena painters", () => {
    const out = layerPainters({
      ...o,
      arena: {
        rect: { x: 96, y: 64, w: 96, h: 64 },
        pets: {
          challenger: { prefix: "pet.shiba", seed: "own" },
          opponent: { prefix: "pet.shiba", seed: "walker" },
        },
        loser: null,
        reveal: null,
      },
    });
    expect(out.map((p) => p.id)).toEqual(expect.arrayContaining(["arena:left", "arena:right"]));
  });
});

describe("standing in the scene (SIM-298)", () => {
  const room = {
    w: 10,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [{ id: "t", sprite: "scene.tet", x: 3, y: 3, rotation: 0 as const }],
  };
  const list = buildDrawList(room, {}, manifest, undefined, undefined, { depth: true });
  const standers = (petKeyName: string): Motion[] =>
    [3, 4, 5].map((x, i) => ({
      ...atLobby({ seed: `s${i}`, look: null, pet: petKeyName }, { x: 1, y: 6 }),
      rest: { kind: "sit", tile: { x, y: 4 }, dir: "s", pose: "stand" },
    }));
  const order = (petKeyName: string) => {
    const remote = standers(petKeyName);
    const offSeat = offSeatRests(remote, walkGrid(room, registrySpecs), undefined);
    return layerPainters({
      idle: [],
      ambient: [],
      walkers: [],
      own: null,
      remote,
      offSeat,
      occluders: list.occluders!,
      manifest,
      now: 0,
    });
  };

  it("a small pet is drawn right after its owner, a big one behind it; nobody is masked by the scene", () => {
    for (const [name, petFirst] of [
      ["pet.shiba", false],
      ["pet.dino", true],
    ] as const) {
      const painters = order(name);
      const at = (id: string) => painters.findIndex((p) => p.id === id);
      for (const i of [0, 1, 2])
        expect(at(`petw:remote:s${i}`) < at(`remote:s${i}`), name).toBe(petFirst);
      expect(painters.every((p) => (p.mask ?? []).length === 0)).toBe(true);
    }
  });

  it("a person behind the scene is masked by it", () => {
    const who: Who = { seed: "w1", look: null };
    expect(characterPainter(manifest, "b", who, stand(4, 2), list.occluders!).mask).not.toEqual([]);
  });
});
