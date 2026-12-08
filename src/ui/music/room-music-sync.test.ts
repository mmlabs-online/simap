import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicStateDto } from "@/lib/music/types";
import type { RoomMusicApi } from "./room-music-api";
import { createRoomMusicSync, MUSIC_POLL_MS, type RoomMusicSnapshot } from "./useRoomMusic";

const track = { id: "t1", title: "T", artist: null, durationMs: 60_000 };
const playing = (over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r1",
  source: "jukebox",
  hasJukebox: true,
  status: "playing",
  track,
  startedAtMs: 1000,
  pausedOffsetMs: null,
  serverTimeMs: 1000 + 50_000,
  playlist: [track],
  queue: [],
  ...over,
});

type Read = ReturnType<RoomMusicApi["read"]>;
function setup() {
  let perf = 0;
  const pending: { id: string; resolve: (s: MusicStateDto) => void }[] = [];
  const read = vi.fn((id: string) => {
    const sent = perf;
    return new Promise((resolve) => {
      pending.push({
        id,
        resolve: (state) =>
          resolve({ ok: true, value: { state, sentAtPerf: sent, receivedAtPerf: perf } }),
      });
    }) as Read;
  });
  let visible = true;
  const out: { id: string | null; snap: RoomMusicSnapshot | null }[] = [];
  const sync = createRoomMusicSync({
    api: { read },
    now: () => perf,
    isVisible: () => visible,
    onState: (id, snap) => out.push({ id, snap }),
  });
  return {
    sync,
    read,
    out,
    answer: async (i: number, s: MusicStateDto) => {
      pending[i]!.resolve(s);
      await vi.advanceTimersByTimeAsync(0);
    },
    setVisible: (v: boolean) => (visible = v),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createRoomMusicSync", () => {
  it("open(room) reads once; an answer for an old room is dropped", async () => {
    const t = setup();
    t.sync.open("r1");
    t.sync.open("r2");
    expect(t.read).toHaveBeenCalledTimes(2);
    t.out.length = 0;
    await t.answer(0, playing());
    expect(t.out).toEqual([]);
    await t.answer(1, playing({ roomId: "r2" }));
    expect(t.out.at(-1)?.id).toBe("r2");
    t.sync.dispose();
  });

  it("a refresh while loading coalesces into one more read", async () => {
    const t = setup();
    t.sync.open("r1");
    t.sync.refresh();
    t.sync.refresh();
    expect(t.read).toHaveBeenCalledTimes(1);
    await t.answer(0, playing({ status: "stopped", track: null, startedAtMs: null }));
    expect(t.read).toHaveBeenCalledTimes(2);
    t.sync.dispose();
  });

  it("a playing answer schedules a re-read at the track end; open(other) clears it", async () => {
    const t = setup();
    t.sync.open("r1");
    await t.answer(0, playing()); // 50 s played of 60 s: 10 s + 250 ms left
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(250);
    expect(t.read).toHaveBeenCalledTimes(2);
    t.sync.open("r2");
    expect(t.read).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.read).toHaveBeenCalledTimes(3);
    t.sync.dispose();
  });

  it("a stale answer retries after 1 s, at most 3 times", async () => {
    const t = setup();
    t.sync.open("r1");
    const stale = playing({ serverTimeMs: 1000 + 61_000 });
    await t.answer(0, stale);
    for (let i = 1; i <= 3; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      expect(t.read).toHaveBeenCalledTimes(i + 1);
      await t.answer(i, stale);
    }
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.read).toHaveBeenCalledTimes(4);
    t.sync.dispose();
  });

  it("a hidden tab makes no fallback poll but the track-end re-read still runs", async () => {
    const t = setup();
    t.sync.open("r1");
    await t.answer(0, playing());
    t.setVisible(false);
    t.sync.setLive(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5300);
    expect(t.read).toHaveBeenCalledTimes(2);
    t.sync.dispose();
  });

  it("becoming visible re-reads once; setLive(false) polls every 30 s while visible", async () => {
    const t = setup();
    t.sync.open("r1");
    await t.answer(0, playing({ status: "stopped", track: null, startedAtMs: null }));
    t.sync.visible();
    expect(t.read).toHaveBeenCalledTimes(2);
    await t.answer(1, playing({ status: "stopped", track: null, startedAtMs: null }));
    t.sync.setLive(false);
    await vi.advanceTimersByTimeAsync(MUSIC_POLL_MS);
    expect(t.read).toHaveBeenCalledTimes(3);
    await t.answer(2, playing({ status: "stopped", track: null, startedAtMs: null }));
    t.sync.setLive(true);
    await vi.advanceTimersByTimeAsync(MUSIC_POLL_MS * 2);
    expect(t.read).toHaveBeenCalledTimes(3);
    t.sync.dispose();
  });

  describe("day end (PRE-15)", () => {
    const long = { id: "t2", title: "L", artist: null, durationMs: 300_000 };
    // 23:59:00 UTC+7, one second into a five-minute track.
    const at = (source: "lounge" | "jukebox") => {
      const now = Date.UTC(2026, 0, 1, 16, 59, 0);
      return playing({ source, track: long, startedAtMs: now - 1000, serverTimeMs: now });
    };

    it("a lounge answer is re-read at the UTC+7 midnight, before the track end", async () => {
      const t = setup();
      t.sync.open("r1");
      await t.answer(0, at("lounge"));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(t.read).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(250);
      expect(t.read).toHaveBeenCalledTimes(2);
      t.sync.dispose();
    });

    it("a jukebox answer is re-read at the track end", async () => {
      const t = setup();
      t.sync.open("r1");
      await t.answer(0, at("jukebox"));
      await vi.advanceTimersByTimeAsync(60_250);
      expect(t.read).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(299_250 - 60_250);
      expect(t.read).toHaveBeenCalledTimes(2);
      t.sync.dispose();
    });
  });
});
