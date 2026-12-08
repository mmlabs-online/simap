import { describe, expect, it } from "vitest";
import { MUSIC_LIMITS, type JukeboxTrackDto, type MusicStateDto } from "./types";
import { focusAfterRemove, moveEntry, panelControls } from "./panel";

describe("moveEntry", () => {
  const ids = ["a", "b", "c", "d"];
  it("moves up, down, to first and to last", () => {
    expect(moveEntry(ids, 2, 1)).toEqual(["a", "c", "b", "d"]);
    expect(moveEntry(ids, 1, 2)).toEqual(["a", "c", "b", "d"]);
    expect(moveEntry(ids, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveEntry(ids, 0, 3)).toEqual(["b", "c", "d", "a"]);
  });
  it("returns an unchanged copy for out-of-range or same index, without mutating", () => {
    for (const [f, t] of [
      [1, 1],
      [-1, 2],
      [0, 4],
      [4, 0],
    ] as const) {
      const r = moveEntry(ids, f, t);
      expect(r).toEqual(ids);
      expect(r).not.toBe(ids);
    }
    moveEntry(ids, 0, 3);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
});

describe("focusAfterRemove", () => {
  it("picks the next neighbour, else the previous, else null", () => {
    expect(focusAfterRemove(["a", "b", "c"], "b")).toBe("c");
    expect(focusAfterRemove(["a", "b", "c"], "c")).toBe("b");
    expect(focusAfterRemove(["a"], "a")).toBeNull();
  });
  it("returns null for an unknown id", () => {
    expect(focusAfterRemove(["a", "b"], "z")).toBeNull();
  });
});

describe("panelControls", () => {
  const tr = (id: string): JukeboxTrackDto => ({ id, title: id, artist: null, durationMs: 1000 });
  const st = (over: Partial<MusicStateDto>): MusicStateDto => ({
    roomId: "r",
    source: "jukebox",
    hasJukebox: true,
    status: "stopped",
    track: null,
    startedAtMs: null,
    pausedOffsetMs: null,
    serverTimeMs: 1,
    playlist: [],
    queue: [],
    ...over,
  });
  it("toggles pause while playing, play when paused or stopped", () => {
    expect(panelControls(st({ status: "playing", track: tr("a") })).toggle).toBe("pause");
    expect(panelControls(st({ status: "paused", track: tr("a") })).toggle).toBe("play");
    expect(panelControls(st({})).toggle).toBe("play");
  });
  it("allows skip only with a track and reports currentId", () => {
    expect(panelControls(st({}))).toMatchObject({ canSkip: false, currentId: null });
    expect(panelControls(st({ status: "playing", track: tr("a") }))).toMatchObject({
      canSkip: true,
      currentId: "a",
    });
  });
  it("is full at exactly the maximum and not one below", () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => tr(`t${i}`));
    expect(panelControls(st({ playlist: list(MUSIC_LIMITS.playlistMax) })).full).toBe(true);
    expect(panelControls(st({ playlist: list(MUSIC_LIMITS.playlistMax - 1) })).full).toBe(false);
  });
});
