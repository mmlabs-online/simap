import { describe, expect, it } from "vitest";
import { fromAvatarLook, type CharacterLook, type Pose } from "./character";
import type { SpriteManifest } from "./types";
import {
  WAVE_MS,
  waveEmotes,
  waveFrame,
  waveFrameKey,
  wavesFrom,
  wavingPose,
  type Wave,
} from "./wave";

const W: Wave = { seq: 1, start: 1000, reduced: false };
const look: CharacterLook = fromAvatarLook({ skin: "#s", hair: "#h", style: 1, shirt: "#t" });
const frame = { x: 0, y: 0, w: 32, h: 32, anchor: [0, 0], tiles: [1, 1], blocks: false };
const manifest = (keys: string[]) =>
  ({
    tile: 32,
    layers: [],
    frames: Object.fromEntries(keys.map((k) => [k, frame])),
  }) as unknown as SpriteManifest;
const WITH = manifest(
  ["body", "shirt"].flatMap((l) => [0, 1].map((f) => `avatar.${l}.wave.s.${f}`)),
);
const SIT_WITH = manifest(
  ["body", "shirt"].flatMap((l) => [0, 1].map((f) => `avatar.${l}.sitwave.s.${f}`)),
);
const BOTH = manifest(
  ["wave", "sitwave"].flatMap((a) =>
    ["body", "shirt"].flatMap((l) => [0, 1].map((f) => `avatar.${l}.${a}.s.${f}`)),
  ),
);
const stand: Pose = { anim: "stand", dir: "e", frame: 0 };

describe("waveFrame", () => {
  it("alternates 300 ms frames for 1.2 s: 0->0, 299->0, 300->1, 600->0, 900->1, 1199->1, 1200->null, 5000->null", () => {
    const at = (t: number) => waveFrame(W, W.start + t);
    expect([0, 299, 300, 600, 900, 1199, 1200, 5000].map(at)).toEqual([
      0,
      0,
      1,
      0,
      1,
      1,
      null,
      null,
    ]);
  });

  it("clamps a start in the future (clock skew) to frame 0", () => {
    expect(waveFrame(W, W.start - 500)).toBe(0);
  });

  it("reduced wave is frame 0 at 0, 1200 and 4999 ms", () => {
    const r = { ...W, reduced: true };
    expect([0, WAVE_MS, 4999].map((t) => waveFrame(r, r.start + t))).toEqual([0, 0, 0]);
  });
});

describe("wavingPose", () => {
  it("turns a standing pose of any direction into the front wave pose and keeps blink", () => {
    expect(wavingPose(stand, look, WITH, W, 1300)).toEqual({ anim: "wave", dir: "s", frame: 1 });
    const blinking = { ...stand, dir: "n" as const, blink: true };
    expect(wavingPose(blinking, look, WITH, W, 1000)).toEqual({
      anim: "wave",
      dir: "s",
      frame: 0,
      blink: true,
    });
  });

  it("returns the base pose for walk and trans, without a wave, after 1.2 s, and without wave art", () => {
    for (const anim of ["walk", "trans"] as const) {
      const p: Pose = { anim, dir: "s", frame: 0 };
      expect(wavingPose(p, look, BOTH, W, 1000)).toBe(p);
    }
    expect(wavingPose(stand, look, WITH, undefined, 1000)).toBe(stand);
    expect(wavingPose(stand, look, WITH, W, 1000 + WAVE_MS)).toBe(stand);
    expect(wavingPose(stand, look, manifest([]), W, 1000)).toBe(stand);
  });

  it("turns a seated front pose (sit or type) into the seated wave and keeps blink", () => {
    for (const anim of ["sit", "type"] as const)
      for (const frame of [0, 1]) {
        const p: Pose = { anim, dir: "s", frame };
        expect(wavingPose(p, look, BOTH, W, 1000)).toEqual({ anim: "sitwave", dir: "s", frame: 0 });
        expect(wavingPose(p, look, BOTH, W, 1300)).toEqual({ anim: "sitwave", dir: "s", frame: 1 });
      }
    const blinking: Pose = { anim: "sit", dir: "s", frame: 0, blink: true };
    expect(wavingPose(blinking, look, SIT_WITH, W, 1000)).toEqual({
      anim: "sitwave",
      dir: "s",
      frame: 0,
      blink: true,
    });
  });

  it("after 1.2 s a seated pose is returned unchanged, typing frame included", () => {
    const typing: Pose = { anim: "type", dir: "s", frame: 1, blink: true };
    expect(wavingPose(typing, look, BOTH, W, 1000 + WAVE_MS)).toBe(typing);
    expect(wavingPose(typing, look, BOTH, undefined, 1000)).toBe(typing);
  });

  it("seated poses facing n, e or w keep the base pose", () => {
    for (const anim of ["sit", "type"] as const)
      for (const dir of ["n", "e", "w"] as const) {
        const p: Pose = { anim, dir, frame: 0 };
        expect(wavingPose(p, look, BOTH, W, 1000)).toBe(p);
      }
  });

  it("reduced seated wave is sitwave frame 0 at 0, 1200 and 4999 ms", () => {
    const r = { ...W, reduced: true };
    const p: Pose = { anim: "type", dir: "s", frame: 1 };
    for (const t of [0, WAVE_MS, 4999])
      expect(wavingPose(p, look, BOTH, r, r.start + t)).toEqual({
        anim: "sitwave",
        dir: "s",
        frame: 0,
      });
  });

  it("gates standing and seated waves separately by their own art", () => {
    const sit: Pose = { anim: "sit", dir: "s", frame: 0 };
    expect(wavingPose(sit, look, WITH, W, 1000)).toBe(sit);
    expect(wavingPose(stand, look, WITH, W, 1000)).toEqual({ anim: "wave", dir: "s", frame: 0 });
    expect(wavingPose(stand, look, SIT_WITH, W, 1000)).toBe(stand);
  });
});

describe("wavesFrom", () => {
  const e = (emote: string, seq: number, startedAt: number) => ({ emote, seq, startedAt }) as never;

  it("keeps only wave emotes and converts startedAt to the overlay clock", () => {
    const out = wavesFrom(
      { a: e("wave", 1, 9000), b: e("heart", 1, 9000) },
      new Map(),
      false,
      10000,
      500,
    );
    expect([...out.keys()]).toEqual(["a"]);
    expect(out.get("a")).toEqual({ seq: 1, start: -500, reduced: false });
  });

  it("keeps the previous start for the same seat and seq, restarts on a new seq", () => {
    const prev = new Map([["a", { seq: 1, start: 100, reduced: false }]]);
    expect(wavesFrom({ a: e("wave", 1, 9000) }, prev, false, 10000, 500).get("a")?.start).toBe(100);
    expect(wavesFrom({ a: e("wave", 2, 9900) }, prev, false, 10000, 500).get("a")?.start).toBe(400);
    expect(wavesFrom(undefined, prev, true, 0, 0).size).toBe(0);
  });
});

describe("waveEmotes", () => {
  const e = { emote: "wave" as const, seq: 1, startedAt: 0 };

  it("keeps seat entries and adds lobby members with an emote by member id", () => {
    expect(waveEmotes({ s1: e }, [{ memberId: "m1", emote: e }, { memberId: "m2" }])).toEqual({
      s1: e,
      m1: e,
    });
  });

  it("is empty without seats and lobby", () => {
    expect(waveEmotes(undefined, undefined)).toEqual({});
  });
});

describe("waveFrameKey", () => {
  it("changes exactly at 300/600/900/1200 ms and is constant when reduced", () => {
    const waves = new Map([["a", W]]);
    const key = (t: number) => waveFrameKey(waves, W.start + t);
    expect([0, 299, 300, 599, 600, 899, 900, 1199, 1200].map(key)).toEqual([
      "0",
      "0",
      "1",
      "1",
      "0",
      "0",
      "1",
      "1",
      "-",
    ]);
    const r = new Map([["a", { ...W, reduced: true }]]);
    expect(new Set([0, 1200, 4999].map((t) => waveFrameKey(r, W.start + t))).size).toBe(1);
  });
});
