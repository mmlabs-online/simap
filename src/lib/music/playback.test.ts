import { describe, expect, it } from "vitest";
import {
  advance,
  decide,
  type DecideResult,
  reconcile,
  toMusicState,
  type Playback,
  type PlaylistItem,
} from "./playback";

const changed = (r: DecideResult) => r.ok && r.changed;
const A = { trackId: "a", durationMs: 1000 };
const B = { trackId: "b", durationMs: 2000 };
const C = { trackId: "c", durationMs: 3000 };
const list: PlaylistItem[] = [A, B, C];
const room = { disabled: false, hasJukebox: true };
const playing = (trackId: string, startedAtMs: number, l = list): Playback => ({
  status: "playing",
  trackId,
  startedAtMs,
  list: l,
});
const paused = (trackId: string, pausedOffsetMs: number, l = list): Playback => ({
  status: "paused",
  trackId,
  pausedOffsetMs,
  list: l,
});
const stopped = (resumeTrackId: string | null = null): Playback => ({
  status: "stopped",
  resumeTrackId,
});

describe("advance", () => {
  it("inside the track returns the same state", () => {
    const p = playing("a", 0);
    expect(advance(p, 999)).toBe(p);
  });
  it("past the end goes to the next track with startedAtMs = now - remainder", () => {
    expect(advance(playing("a", 0), 1500)).toEqual(playing("b", 1000));
  });
  it("past the last entry wraps to the first", () => {
    expect(advance(playing("c", 0), 3500)).toEqual(playing("a", 3000));
  });
  it("a single-track playlist loops onto itself", () => {
    const one = [A];
    expect(advance(playing("a", 0, one), 2500)).toEqual(playing("a", 2000, one));
  });
  it("a 30-day idle finishes with modulo", () => {
    const now = 30 * 24 * 3600 * 1000;
    const r = advance(playing("a", 0), now);
    expect(r.status).toBe("playing");
    if (r.status !== "playing") return;
    // elapsed past A is now - 1000; cycle is 6000 and B starts the walk
    const rem = (now - 1000) % 6000;
    const order = [B, C, A];
    let left = rem;
    let want = "";
    for (const t of order) {
      if (left < t.durationMs) {
        want = t.trackId;
        break;
      }
      left -= t.durationMs;
    }
    expect(r.trackId).toBe(want);
    expect(r.startedAtMs).toBe(now - left);
  });
  it("a clock behind startedAtMs clamps elapsed to 0", () => {
    const p = playing("a", 5000);
    expect(advance(p, 1000)).toBe(p);
  });
  it("paused and stopped are unchanged", () => {
    const p = paused("a", 10);
    expect(advance(p, 10_000)).toBe(p);
    const s = stopped();
    expect(advance(s, 10_000)).toBe(s);
  });
});

describe("reconcile", () => {
  it("no jukebox, disabled room or empty playlist stops with a resume track and a signal", () => {
    for (const [fresh, r] of [
      [list, { disabled: false, hasJukebox: false }],
      [list, { disabled: true, hasJukebox: true }],
      [[], room],
    ] as const) {
      expect(reconcile(playing("b", 0), [...fresh], r, 10)).toEqual({
        next: stopped("b"),
        signal: true,
      });
      expect(reconcile(paused("c", 5), [...fresh], r, 10).next).toEqual(stopped("c"));
    }
    const s = stopped("x");
    expect(reconcile(s, list, room, 10)).toEqual({ next: s, signal: false });
  });
  it("a current track missing from the fresh list moves to the next surviving entry at 0", () => {
    const fresh = [A, C];
    expect(reconcile(playing("b", 0), fresh, room, 500)).toEqual({
      next: playing("c", 500, fresh),
      signal: true,
    });
    // wrap: c is last and gone
    expect(reconcile(playing("c", 0), [A, B], room, 500).next).toEqual(playing("a", 500, [A, B]));
    // paused stays paused at 0
    expect(reconcile(paused("b", 700), fresh, room, 500).next).toEqual(paused("c", 0, fresh));
  });
  it("only a track end gives no signal", () => {
    const r = reconcile(playing("a", 0), list, room, 1500);
    expect(r.signal).toBe(false);
    expect(r.next).toEqual(playing("b", 1000));
  });
});

describe("decide play", () => {
  it("stopped starts the resume track at 0, else the first; empty gives playlist_empty", () => {
    expect(decide(stopped("b"), list, { kind: "play" }, 50)).toEqual({
      ok: true,
      next: playing("b", 50),
      changed: true,
    });
    expect(decide(stopped("zz"), list, { kind: "play" }, 50)).toMatchObject({
      next: playing("a", 50),
    });
    expect(decide(stopped(), [], { kind: "play" }, 50)).toEqual({
      ok: false,
      code: "playlist_empty",
    });
  });
  it("paused resumes at now - offset; playing is a no-op", () => {
    expect(decide(paused("b", 300), list, { kind: "play" }, 1000)).toMatchObject({
      next: playing("b", 700),
      changed: true,
    });
    const p = playing("a", 0);
    expect(decide(p, list, { kind: "play" }, 10)).toEqual({ ok: true, next: p, changed: false });
  });
});

describe("decide pause", () => {
  it("playing becomes paused with an offset; paused or stopped is a no-op", () => {
    expect(decide(playing("b", 100), list, { kind: "pause" }, 600)).toMatchObject({
      next: paused("b", 500),
      changed: true,
    });
    expect(changed(decide(paused("b", 1), list, { kind: "pause" }, 600))).toBe(false);
    expect(changed(decide(stopped(), list, { kind: "pause" }, 600))).toBe(false);
  });
});

describe("decide skip", () => {
  it("the matching current track goes to the next entry at 0 and keeps its status", () => {
    expect(decide(playing("a", 0), list, { kind: "skip", trackId: "a" }, 400)).toMatchObject({
      next: playing("b", 400),
      changed: true,
    });
    expect(decide(paused("c", 9), list, { kind: "skip", trackId: "c" }, 400)).toMatchObject({
      next: paused("a", 0),
      changed: true,
    });
  });
  it("a stale trackId or a stopped state is a no-op", () => {
    expect(changed(decide(playing("a", 0), list, { kind: "skip", trackId: "b" }, 4))).toBe(false);
    expect(changed(decide(stopped("a"), list, { kind: "skip", trackId: "a" }, 4))).toBe(false);
  });
});

describe("decide pick", () => {
  const pick = (currentTrackId: string | null, trackId: string) =>
    ({ kind: "pick", currentTrackId, trackId }) as const;
  it("a stale currentTrackId is a no-op even when the target is unknown", () => {
    expect(decide(playing("a", 0), list, pick("b", "zz"), 5)).toMatchObject({ changed: false });
  });
  it("a target not in the list is not_found", () => {
    expect(decide(playing("a", 0), list, pick("a", "zz"), 5)).toEqual({
      ok: false,
      code: "not_found",
    });
  });
  it("the current track is a no-op; otherwise the target plays at 0 from any status", () => {
    expect(changed(decide(playing("a", 0), list, pick("a", "a"), 5))).toBe(false);
    expect(decide(playing("a", 0), list, pick("a", "c"), 5)).toMatchObject({
      next: playing("c", 5),
      changed: true,
    });
    expect(decide(paused("a", 2), list, pick("a", "b"), 5)).toMatchObject({
      next: playing("b", 5),
    });
    expect(decide(stopped("a"), list, pick(null, "b"), 5)).toMatchObject({
      next: playing("b", 5),
    });
  });
});

describe("toMusicState", () => {
  const tracks = [
    { id: "a", title: "A", artist: null, durationMs: 1000 },
    { id: "b", title: "B", artist: "x", durationMs: 2000 },
  ];
  it("shapes stopped, playing and paused", () => {
    expect(toMusicState("r", stopped("a"), tracks, true, 9)).toEqual({
      roomId: "r",
      source: "jukebox",
      hasJukebox: true,
      status: "stopped",
      track: null,
      startedAtMs: null,
      pausedOffsetMs: null,
      serverTimeMs: 9,
      playlist: tracks,
      queue: [],
    });
    expect(toMusicState("r", playing("b", 4), tracks, true, 9)).toMatchObject({
      status: "playing",
      track: tracks[1],
      startedAtMs: 4,
      pausedOffsetMs: null,
      serverTimeMs: 9,
    });
    expect(toMusicState("r", paused("a", 7), tracks, true, 9)).toMatchObject({
      status: "paused",
      track: tracks[0],
      startedAtMs: null,
      pausedOffsetMs: 7,
    });
  });
});
