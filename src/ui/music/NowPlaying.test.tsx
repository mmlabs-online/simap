import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicStateDto } from "@/lib/music/types";
import { NowPlaying } from "./NowPlaying";

const track = { id: "t1", title: "Blue", artist: "Ada", durationMs: 1000 };
const state = (over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r1",
  source: "jukebox",
  hasJukebox: true,
  status: "playing",
  track,
  startedAtMs: 1,
  pausedOffsetMs: null,
  serverTimeMs: 2,
  playlist: [track],
  queue: [],
  ...over,
});
const html = (s: MusicStateDto | null) => renderToStaticMarkup(<NowPlaying state={s} />);

describe("NowPlaying", () => {
  it("is a status line with title, artist and playing or paused", () => {
    expect(html(state())).toContain('role="status"');
    expect(html(state())).toContain("Now playing: Blue – Ada (playing)");
    expect(html(state({ status: "paused", pausedOffsetMs: 5 }))).toContain(
      "Now playing: Blue – Ada (paused)",
    );
  });
  it("omits a null artist", () => {
    expect(html(state({ track: { ...track, artist: null } }))).toContain(
      "Now playing: Blue (playing)",
    );
  });
  it("renders nothing without a track", () => {
    expect(html(null)).toBe("");
    expect(html(state({ status: "stopped", track: null }))).toBe("");
  });
  it("has no animation class", () => {
    expect(html(state())).not.toMatch(/animate-|transition/);
  });
});
