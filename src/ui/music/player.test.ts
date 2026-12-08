import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackPlan } from "@/lib/music/sync";
import { createMusicPlayer, DRIFT_CHECK_MS, type AudioPort, type PlayerStatus } from "./player";
import type { RoomMusicResult } from "./room-music-api";

const T1 = { id: "t1", title: "One", artist: null, durationMs: 60_000 };
const T2 = { id: "t2", title: "Two", artist: null, durationMs: 60_000 };
const playing = (track = T1): PlaybackPlan => ({ kind: "playing", track });

function setup() {
  let perf = 0;
  const log: string[] = [];
  const statuses: PlayerStatus[] = [];
  const fetches: {
    id: string;
    signal: AbortSignal;
    done: (r: RoomMusicResult<Blob>) => void;
  }[] = [];
  let playResult: () => Promise<void> = () => Promise.resolve();
  const audio = {
    src: "",
    currentTime: 0,
    ended: undefined as undefined | (() => void),
    errored: undefined as undefined | (() => void),
    play: vi.fn(() => {
      log.push("play");
      return playResult();
    }),
    pause: vi.fn(() => void log.push("pause")),
    load: vi.fn(),
    setGain: vi.fn<(g: number) => void>(),
    resume: vi.fn(() => void log.push("resume")),
    detach: vi.fn(),
    clear: vi.fn(() => {
      log.push("clear");
      audio.src = "";
    }),
    onEnded(fn: () => void) {
      audio.ended = fn;
    },
    onError(fn: () => void) {
      audio.errored = fn;
    },
  };
  const created: string[] = [];
  const revoked: string[] = [];
  const onTrackEnd = vi.fn();
  const onStale = vi.fn();
  const player = createMusicPlayer({
    fetchAudio: (id, signal) =>
      new Promise((done) => fetches.push({ id, signal, done })) as Promise<RoomMusicResult<Blob>>,
    createAudio: () => audio as unknown as AudioPort,
    urls: {
      create: () => {
        const u = `blob:${created.length + 1}`;
        created.push(u);
        return u;
      },
      revoke: (u) => void revoked.push(u),
    },
    now: () => perf,
    onStatus: (s) => void statuses.push(s),
    onTrackEnd,
    onStale,
  });
  const ok = async (i: number) => {
    fetches[i]!.done({ ok: true, value: new Blob(["x"]) });
    await vi.advanceTimersByTimeAsync(0);
  };
  return {
    player,
    audio,
    fetches,
    created,
    revoked,
    statuses,
    log,
    onTrackEnd,
    onStale,
    ok,
    advance: (ms: number) => {
      perf += ms;
      return vi.advanceTimersByTimeAsync(ms);
    },
    setPlay: (f: () => Promise<void>) => (playResult = f),
    // Offset 0 played at perf `zero`.
    anchor: (zero: number) => ({ zeroAtPerf: zero }),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createMusicPlayer", () => {
  it("listening off: setState fetches nothing and plays nothing", () => {
    const t = setup();
    t.player.setState(playing(), t.anchor(0));
    expect(t.fetches).toHaveLength(0);
    expect(t.audio.play).not.toHaveBeenCalled();
  });

  it("playing: fetch, object URL, offset computed after the download, then play()", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    expect(t.fetches.map((f) => f.id)).toEqual(["t1"]);
    await t.advance(8000); // the download takes 8 s
    await t.ok(0);
    expect(t.audio.src).toBe("blob:1");
    expect(t.audio.currentTime).toBe(8);
    expect(t.audio.play).toHaveBeenCalledTimes(1);
    expect(t.statuses.at(-1)).toBe("playing");
  });

  it("a track change during the download drops the stale blob and never sets its URL", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(T1), t.anchor(0));
    t.player.setState(playing(T2), t.anchor(0));
    expect(t.fetches[0]!.signal.aborted).toBe(true);
    await t.ok(0);
    expect(t.created).toEqual([]);
    await t.ok(1);
    expect(t.created).toEqual(["blob:1"]);
  });

  it("a track change revokes the old URL and aborts the old fetch", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(T1), t.anchor(0));
    await t.ok(0);
    t.player.setState(playing(T2), t.anchor(0));
    expect(t.revoked).toEqual(["blob:1"]);
    expect(t.fetches[0]!.signal.aborted).toBe(true);
  });

  it("the same track seeks only when drift is over 500 ms, and not twice within 3 s", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.audio.currentTime = 0.2; // expected 0 s: drift 200 ms
    t.player.setState(playing(), t.anchor(0));
    expect(t.audio.currentTime).toBe(0.2);
    await t.advance(4000);
    t.audio.currentTime = 0; // expected 4 s: drift 4 s
    t.player.setState(playing(), t.anchor(0));
    expect(t.audio.currentTime).toBe(4);
    await t.advance(1000);
    t.audio.currentTime = 0;
    t.player.setState(playing(), t.anchor(0)); // 1 s after the last seek
    expect(t.audio.currentTime).toBe(0);
  });

  it("expected at or past the duration calls onTrackEnd; so does the ended event", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(-70_000));
    await t.ok(0);
    expect(t.onTrackEnd).toHaveBeenCalledTimes(1);
    t.audio.ended?.();
    expect(t.onTrackEnd).toHaveBeenCalledTimes(2);
  });

  it("a one-track loop reuses the blob and seeks to the new offset", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.audio.currentTime = 59.9;
    t.audio.ended?.();
    await t.advance(200);
    t.player.setState(playing(), t.anchor(190)); // loop: offset 0 played at 190
    expect(t.fetches).toHaveLength(1);
    expect(t.audio.currentTime).toBeCloseTo(0.01, 2);
    expect(t.audio.play).toHaveBeenCalledTimes(2);
  });

  it("paused pauses at the paused offset; stopped clears the source and revokes", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.player.setState({ kind: "paused", track: T1, offsetMs: 12_000 }, null);
    expect(t.audio.currentTime).toBe(12);
    expect(t.statuses.at(-1)).toBe("paused");
    t.player.setState({ kind: "silent" }, null);
    expect(t.revoked).toEqual(["blob:1"]);
    expect(t.audio.src).toBe("");
    expect(t.statuses.at(-1)).toBe("idle");
  });

  it("a blocked play() gives needs-gesture; unlock() then plays", async () => {
    const t = setup();
    t.setPlay(() => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })));
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    expect(t.statuses.at(-1)).toBe("needs-gesture");
    t.setPlay(() => Promise.resolve());
    t.player.unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.audio.play).toHaveBeenCalledTimes(2);
    expect(t.statuses.at(-1)).toBe("playing");
  });

  it("an audio 404 or decode error gives unavailable and one onStale, without throwing", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    t.fetches[0]!.done({ ok: false, code: "not_found" });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.statuses.at(-1)).toBe("unavailable");
    expect(t.onStale).toHaveBeenCalledTimes(1);
    t.player.setState(playing(T2), t.anchor(0));
    await t.ok(1);
    t.audio.errored?.();
    expect(t.statuses.at(-1)).toBe("unavailable");
    expect(t.onStale).toHaveBeenCalledTimes(2);
  });

  it("a failed track is not retried by the re-read: one fetch, one onStale; unlock() retries", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    t.fetches[0]!.done({ ok: false, code: "not_found" });
    await vi.advanceTimersByTimeAsync(0);
    t.player.setState(playing(), t.anchor(5));
    t.player.setState(playing(), t.anchor(10));
    expect(t.fetches).toHaveLength(1);
    expect(t.onStale).toHaveBeenCalledTimes(1);
    expect(t.statuses.at(-1)).toBe("unavailable");
    t.player.unlock();
    expect(t.fetches).toHaveLength(2);
  });

  it("dispose pauses, clears the source, aborts the fetch and revokes the URL", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.player.setState(playing(T2), t.anchor(0));
    t.player.dispose();
    expect(t.fetches[1]!.signal.aborted).toBe(true);
    expect(t.audio.clear).toHaveBeenCalled();
    expect(t.revoked).toEqual(["blob:1"]);
    await t.ok(1);
    expect(t.created).toEqual(["blob:1"]);
  });

  it("checks drift every 5 s while playing, and stops on dispose", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.audio.currentTime = 0;
    await t.advance(DRIFT_CHECK_MS);
    expect(t.audio.currentTime).toBe(5);
    t.player.dispose();
    t.audio.currentTime = 0;
    await t.advance(DRIFT_CHECK_MS * 2);
    expect(t.audio.currentTime).toBe(0);
  });

  it("a silent plan after playing releases the audio at once (check-out of a lounge)", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.player.setState({ kind: "silent" }, null);
    expect(t.audio.src).toBe("");
    expect(t.revoked).toEqual(["blob:1"]);
    expect(t.statuses.at(-1)).toBe("idle");
  });

  it("the same track with a new anchor seeks to the new offset and plays without a new fetch", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.audio.currentTime = 59.9;
    t.audio.ended?.();
    await t.advance(1000);
    t.player.setState(playing(), t.anchor(900)); // queued again: offset 0 played at 900
    expect(t.fetches).toHaveLength(1);
    expect(t.audio.currentTime).toBeCloseTo(0.1, 2);
    expect(t.audio.play).toHaveBeenCalledTimes(2);
  });

  it("setGain before the element exists is applied when the element is created", async () => {
    const t = setup();
    t.player.setGain(0.4);
    expect(t.audio.setGain).not.toHaveBeenCalled();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    expect(t.audio.setGain).toHaveBeenCalledWith(0.4);
  });

  it("setGain is throttled to about 10 Hz and the last value always lands", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.audio.setGain.mockClear();
    let last = 0;
    for (let i = 1; i <= 60; i++) {
      last = i / 60;
      t.player.setGain(last);
      await t.advance(1000 / 60);
    }
    await t.advance(200);
    expect(t.audio.setGain.mock.calls.length).toBeLessThanOrEqual(11);
    expect(t.audio.setGain.mock.calls.at(-1)![0]).toBe(last);
    const n = t.audio.setGain.mock.calls.length;
    t.player.setGain(last + 0.004); // inside the dead band
    await t.advance(200);
    expect(t.audio.setGain.mock.calls.length).toBe(n);
  });

  it("unlock() calls resume() before play()", () => {
    const t = setup();
    t.player.setListening(true);
    t.player.unlock();
    expect(t.log.indexOf("resume")).toBeGreaterThanOrEqual(0);
    expect(t.log.indexOf("resume")).toBeLessThan(t.log.indexOf("play"));
  });

  it("gain 0 never pauses: the drift check still seeks while silent", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setGain(0);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.log.length = 0;
    await t.advance(DRIFT_CHECK_MS);
    t.audio.currentTime = 0; // expected 5 s: drift 5 s
    await t.advance(DRIFT_CHECK_MS);
    expect(t.audio.currentTime).toBeGreaterThan(9);
    expect(t.log).not.toContain("pause");
  });

  it("dispose() cancels a pending trailing gain and calls detach()", async () => {
    const t = setup();
    t.player.setListening(true);
    t.player.setState(playing(), t.anchor(0));
    await t.ok(0);
    t.player.setGain(0.9);
    t.player.setGain(0.1); // trailing
    t.audio.setGain.mockClear();
    t.player.dispose();
    await t.advance(500);
    expect(t.audio.setGain).not.toHaveBeenCalled();
    expect(t.audio.detach).toHaveBeenCalledTimes(1);
  });
});
