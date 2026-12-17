import { describe, expect, it } from "vitest";
import { fnv1a } from "./avatar";
import { fromAvatarLook } from "./character";
import {
  BLINK_MS,
  blinkOn,
  idleFrameKey,
  idleOn,
  idlePainters,
  idlePose,
  idleTicking,
  petFrameKey,
  typeFrame,
  walksDone,
} from "./idle";
import { PET_SLEEP_MS, petKey, type PetRest } from "./pet";
import type { IdleSeat } from "./placement";
import { resolveLook } from "./pixel-look";
import type { SpriteManifest } from "./types";
import type { Wave } from "./wave";

const SUBS = ["u1", "u2", "u3", "u4", "u5", "u6", "u7", "u8"];
const seedOf = (sub: string) => fnv1a(sub);
const seat = (
  sub: string,
  mode: IdleSeat["mode"] = "desk_chair",
  dir: IdleSeat["dir"] = "s",
): IdleSeat => ({
  seatId: sub,
  seed: seedOf(sub),
  look: fromAvatarLook(resolveLook(null, sub)),
  mode,
  dir,
  x: 64,
  y: 32,
  mask: [],
});
const frame = (w = 8, h = 8) => ({
  x: 0,
  y: 0,
  w,
  h,
  anchor: [0, 0],
  tiles: [1, 1],
  blocks: false,
});
const manifestOf = (keys: string[]) =>
  ({
    tile: 32,
    layers: [],
    frames: Object.fromEntries(keys.map((k) => [k, frame()])),
  }) as unknown as SpriteManifest;

const first = (seed: number, f: (t: number) => boolean, from = 0) => {
  for (let t = from; t < 60000; t++) if (f(t)) return t;
  return -1;
};

describe("idle timing", () => {
  it("typeFrame and blinkOn are deterministic per seed and accept any now", () => {
    for (const now of [-1e6, -1, 0, 1, 1234.5, 1e9]) {
      expect(typeFrame(now, 7)).toBe(typeFrame(now, 7));
      expect([0, 1]).toContain(typeFrame(now, 7));
      expect(blinkOn(now, 7)).toBe(blinkOn(now, 7));
    }
  });

  it("typeFrame types in bursts of 250 ms frames (8-16 frames) separated by 1-4 s of frame 0", () => {
    for (const sub of SUBS.slice(0, 3)) {
      const seed = seedOf(sub);
      const runs: { v: number; len: number }[] = [];
      for (let t = 0; t < 30000; t += 50) {
        const v = typeFrame(t, seed);
        const last = runs.at(-1);
        if (last && last.v === v) last.len += 50;
        else runs.push({ v, len: 50 });
      }
      const inner = runs.slice(1, -1);
      expect(inner.some((r) => r.v === 1)).toBe(true);
      for (const r of inner.filter((x) => x.v === 1)) expect(r.len).toBe(250);
      // A pause: zero runs longer than one frame.
      const pauses = inner.filter((r) => r.v === 0 && r.len > 250);
      expect(pauses.length).toBeGreaterThan(0);
      for (const p of pauses) expect(p.len).toBeGreaterThanOrEqual(1000);
      for (const p of pauses) expect(p.len).toBeLessThanOrEqual(4300);
    }
  });

  it("blinkOn is on for 150 ms once every 3-6 s", () => {
    for (const sub of SUBS.slice(0, 3)) {
      const seed = seedOf(sub);
      const starts: number[] = [];
      for (let t = 0; t < 40000; t++) {
        const b = blinkOn(t, seed);
        if (b && !blinkOn(t - 1, seed)) starts.push(t);
      }
      expect(starts.length).toBeGreaterThanOrEqual(6);
      const gaps = starts.slice(1).map((t, i) => t - starts[i]);
      for (const g of gaps) {
        expect(g).toBeGreaterThanOrEqual(3000);
        expect(g).toBeLessThanOrEqual(6000);
      }
      expect(blinkOn(starts[1] + BLINK_MS - 1, seed)).toBe(true);
      expect(blinkOn(starts[1] + BLINK_MS, seed)).toBe(false);
    }
  });

  it("8 subs in one room: typeFrame sequences are pairwise different and their first blink times differ", () => {
    const seqs = SUBS.map((sub) => {
      let s = "";
      for (let t = 0; t < 20000; t += 50) s += typeFrame(t, seedOf(sub));
      return s;
    });
    expect(new Set(seqs).size).toBe(SUBS.length);
    const blinks = SUBS.map((sub) => first(0, (t) => blinkOn(t, seedOf(sub))));
    expect(new Set(blinks).size).toBe(SUBS.length);
  });
});

describe("idlePose", () => {
  it("desk_chair = type + blink, chair = sit + blink (never type), desk = stand + blink (never type)", () => {
    for (const dir of ["n", "e", "s", "w"] as const) {
      for (const now of [0, 300, 5000, 12345]) {
        const seed = seedOf("u1");
        const blink = blinkOn(now, seed);
        expect(idlePose("desk_chair", dir, now, seed)).toEqual({
          anim: "type",
          dir,
          frame: typeFrame(now, seed),
          blink,
        });
        expect(idlePose("chair", dir, now, seed)).toEqual({ anim: "sit", dir, frame: 0, blink });
        expect(idlePose("desk", dir, now, seed)).toEqual({ anim: "stand", dir, frame: 0, blink });
      }
    }
  });

  it("idlePainters draws type.<d>.1 and head.blink.<d> keys at the right times and returns the mask and alpha 1", () => {
    const m = manifestOf([
      "avatar.body.sit.e",
      "avatar.body.type.e.1",
      "avatar.head.e",
      "avatar.head.blink.e",
    ]);
    const s = {
      ...seat("u1", "desk_chair", "e"),
      mask: [{ type: "placeholder" as const, layer: "furniture" as const, x: 0, y: 0, w: 1, h: 1 }],
    };
    const types = first(0, (t) => typeFrame(t, s.seed) === 1);
    const rests = first(0, (t) => typeFrame(t, s.seed) === 0 && !blinkOn(t, s.seed));
    const blinks = first(0, (t) => blinkOn(t, s.seed) && typeFrame(t, s.seed) === 0);
    const keysAt = (t: number) => idlePainters([s], t, m)[0].ops.map((o) => o.key);
    expect(keysAt(types)).toContain("avatar.body.type.e.1");
    expect(keysAt(rests)).toContain("avatar.body.sit.e");
    expect(keysAt(rests)).not.toContain("avatar.head.blink.e");
    expect(keysAt(blinks)).toContain("avatar.head.blink.e");
    expect(keysAt(rests)).toContain("avatar.head.e");
    const [p] = idlePainters([s], rests, m);
    expect(p.alpha).toBe(1);
    expect(p.id).toBe("u1");
    expect(p.baseY).toBe(s.y + 32);
    expect(p.mask).toBe(s.mask);
    expect(p.ops.every((o) => o.x >= 64 && o.y >= 32)).toBe(true);
    expect(idlePainters([], 0, m)).toEqual([]);
  });

  describe("wave (SIM-090.2)", () => {
    const WAVE_KEYS = ["avatar.body.wave.s.0", "avatar.body.wave.s.1"].flatMap((k) => [
      k,
      k.replace("body", "shirt"),
    ]);
    const m = manifestOf([
      ...WAVE_KEYS,
      "avatar.body.stand.e",
      "avatar.body.sit.e",
      "avatar.body.type.e.1",
      "avatar.head.e",
    ]);
    const waves = (id: string) =>
      new Map<string, Wave>([[id, { seq: 1, start: 0, reduced: false }]]);
    const keysAt = (s: IdleSeat, t: number, w = waves(s.seatId)) =>
      idlePainters([s], t, m, w)[0].ops.map((o) => o.key);

    it("a desk-only seat with a live wave draws the wave frame, then the plain idle pose after 1.2 s", () => {
      const s = seat("u1", "desk", "e");
      expect(keysAt(s, 0)).toContain("avatar.body.wave.s.0");
      expect(keysAt(s, 300)).toContain("avatar.body.wave.s.1");
      expect(keysAt(s, 1200)).toContain("avatar.body.stand.e");
      expect(keysAt(s, 0, new Map())).toContain("avatar.body.stand.e");
    });

    it("a desk_chair and a chair seat facing s with a live wave draw sitwave frames, then type or sit after 1.2 s; a seat facing n or e keeps its pose", () => {
      const ms = manifestOf([
        ...WAVE_KEYS,
        "avatar.body.sitwave.s.0",
        "avatar.body.sitwave.s.1",
        "avatar.shirt.sitwave.s.0",
        "avatar.shirt.sitwave.s.1",
        "avatar.body.sit.s",
        "avatar.body.type.s.1",
        "avatar.body.sit.n",
        "avatar.body.sit.e",
        "avatar.head.s",
        "avatar.head.n",
        "avatar.head.e",
      ]);
      const at = (s: IdleSeat, t: number) =>
        idlePainters([s], t, ms, waves(s.seatId))[0].ops.map((o) => o.key);
      for (const mode of ["desk_chair", "chair"] as const) {
        const s = seat("u1", mode, "s");
        expect(at(s, 0)).toContain("avatar.body.sitwave.s.0");
        expect(at(s, 300)).toContain("avatar.body.sitwave.s.1");
        expect(at(s, 0).some((k) => k.includes(".wave.s"))).toBe(false);
        const after = at(s, 1200);
        expect(after.some((k) => k === "avatar.body.sit.s" || k === "avatar.body.type.s.1")).toBe(
          true,
        );
        expect(after.some((k) => k.includes("wave"))).toBe(false);
      }
      expect(at(seat("u2", "desk_chair", "n"), 0)).toContain("avatar.body.sit.n");
      expect(at(seat("u3", "chair", "e"), 0)).toContain("avatar.body.sit.e");
    });
  });

  it("idleFrameKey changes only at type/blink boundaries; a 50 ms tick over 60 s with 10 seats repaints as often as the key changes", () => {
    const idle = Array.from({ length: 10 }, (_, i) => seat(`k${i}`));
    let changes = 0;
    let prev = idleFrameKey(idle, 0);
    let ticks = 0;
    for (let t = 50; t <= 60000; t += 50) {
      ticks++;
      const k = idleFrameKey(idle, t);
      if (k !== prev) changes++;
      prev = k;
    }
    expect(ticks).toBe(1200);
    expect(changes).toBeGreaterThan(0);
    expect(changes).toBeLessThanOrEqual(ticks);
    expect(idleFrameKey(idle, 0)).toBe(idleFrameKey(idle, 0));
    // chair seats never type
    expect(idleFrameKey([seat("k1", "chair")], 0).startsWith("0")).toBe(true);
  });
});

describe("idle", () => {
  it("idleOn is false under reduced motion", () => {
    expect(idleOn({ presenceView: true, reduced: true, failed: false })).toBe(false);
  });

  it("idleOn is false outside the presence view / after a paint failure", () => {
    expect(idleOn({ presenceView: false, reduced: false, failed: false })).toBe(false);
    expect(idleOn({ presenceView: true, reduced: false, failed: true })).toBe(false);
    expect(idleOn({ presenceView: true, reduced: false, failed: false })).toBe(true);
  });

  it("idleTicking: false with no idle seats, false while the document is hidden, true otherwise", () => {
    expect(idleTicking({ seats: 0, hidden: false })).toBe(false);
    expect(idleTicking({ seats: 2, hidden: true })).toBe(false);
    expect(idleTicking({ seats: 2, hidden: false })).toBe(true);
  });

  it("walksDone is false for an empty walk list", () => {
    expect(walksDone([])).toBe(false);
    expect(walksDone([{ done: true }, { done: true }])).toBe(true);
    expect(walksDone([{ done: true }, { done: false }])).toBe(false);
  });
});

describe("petFrameKey (GAME-040)", () => {
  const pet: PetRest = {
    seatId: "s1",
    memberId: "m1",
    prefix: "pet.shiba",
    x: 3,
    y: 4,
    dir: "s",
    tileX: 4,
    tileY: 4,
    dx: 0,
  };
  const since = new Map([[petKey("s1", "m1"), 0]]);

  it("is empty for no pets", () => {
    expect(petFrameKey([], since, 1000)).toBe("");
  });

  it("changes once at the threshold, and only on the 125 ms grid afterwards", () => {
    expect(petFrameKey([pet], since, 0)).toBe(petFrameKey([pet], since, PET_SLEEP_MS - 1));
    expect(petFrameKey([pet], since, PET_SLEEP_MS - 1)).not.toBe(
      petFrameKey([pet], since, PET_SLEEP_MS),
    );
    // Within one 125 ms tick the key is stable.
    const t = PET_SLEEP_MS + 125 * 10;
    expect(petFrameKey([pet], since, t)).toBe(petFrameKey([pet], since, t + 124));
    const keys = new Set<string>();
    for (let ms = 0; ms < 1500; ms += 125) keys.add(petFrameKey([pet], since, PET_SLEEP_MS + ms));
    expect(keys.size).toBe(3);
  });

  it("a pet without a start time stays awake", () => {
    expect(petFrameKey([pet], undefined, PET_SLEEP_MS * 3)).toBe("a");
  });
});
