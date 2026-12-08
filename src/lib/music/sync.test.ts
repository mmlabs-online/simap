import { describe, expect, it, vi } from "vitest";
import {
  anchorFrom,
  dayEndDelayMs,
  expectedOffsetMs,
  playbackPlan,
  syncAction,
  TRACK_END_MARGIN_MS,
  trackEndDelayMs,
} from "./sync";
import type { MusicStateDto } from "./types";

const track = { id: "t1", title: "T", artist: null, durationMs: 60_000 };
const dto = (over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r1",
  source: "jukebox",
  hasJukebox: true,
  status: "playing",
  track,
  startedAtMs: 1_000_000,
  pausedOffsetMs: null,
  serverTimeMs: 1_010_000,
  playlist: [track],
  queue: [],
  ...over,
});

describe("playbackPlan", () => {
  it("stopped / no track is silent", () => {
    expect(playbackPlan(dto({ status: "stopped", track: null })).kind).toBe("silent");
    expect(playbackPlan(dto({ track: null })).kind).toBe("silent");
  });
  it("an unknown source is silent whatever the flag", () => {
    const odd = { ...dto(), source: "radio" } as unknown as MusicStateDto;
    expect(playbackPlan(odd).kind).toBe("silent");
    expect(playbackPlan(odd, true).kind).toBe("silent");
  });
  it("a lounge is silent unless the member hears it", () => {
    const lounge = dto({ source: "lounge" });
    expect(playbackPlan(lounge).kind).toBe("silent");
    expect(playbackPlan(lounge, false).kind).toBe("silent");
    expect(playbackPlan(lounge, true)).toEqual({ kind: "playing", track });
  });
  it("a heard lounge that is stopped or has no track is silent", () => {
    expect(playbackPlan(dto({ source: "lounge", status: "stopped", track: null }), true).kind).toBe(
      "silent",
    );
    expect(playbackPlan(dto({ source: "lounge", track: null }), true).kind).toBe("silent");
  });
  it("a jukebox plan does not depend on the lounge flag", () => {
    for (const flag of [true, false]) {
      expect(playbackPlan(dto(), flag)).toEqual({ kind: "playing", track });
      expect(playbackPlan(dto({ status: "paused", pausedOffsetMs: 4000 }), flag)).toEqual({
        kind: "paused",
        track,
        offsetMs: 4000,
      });
    }
  });
  it("paused gives the paused offset, playing gives playing", () => {
    expect(playbackPlan(dto({ status: "paused", pausedOffsetMs: 4000 }))).toEqual({
      kind: "paused",
      track,
      offsetMs: 4000,
    });
    expect(playbackPlan(dto())).toEqual({ kind: "playing", track });
  });
});

describe("anchorFrom", () => {
  it("offset = serverTime + rtt/2 - startedAt at receive", () => {
    const a = anchorFrom({
      startedAtMs: 1_000_000,
      serverTimeMs: 1_010_000,
      sentAtPerf: 500,
      receivedAtPerf: 600,
    });
    expect(expectedOffsetMs(a, 600)).toBe(10_050);
    expect(expectedOffsetMs(a, 1600)).toBe(11_050);
  });
  it("clamps the RTT to [0, 2000]", () => {
    const at = (sent: number, received: number) =>
      expectedOffsetMs(
        anchorFrom({
          startedAtMs: 0,
          serverTimeMs: 10_000,
          sentAtPerf: sent,
          receivedAtPerf: received,
        }),
        received,
      );
    expect(at(100, 50)).toBe(10_000);
    expect(at(0, 10_000)).toBe(11_000);
  });
  it("two clients with different perf origins and RTTs land within 1 s of the true offset", () => {
    const trueNow = 12_345; // true offset at the server instant of the read
    const read = (origin: number, rtt: number) => {
      const sent = origin + 100;
      const received = sent + rtt;
      // The server answers at the middle of the round trip.
      const a = anchorFrom({
        startedAtMs: 5_000_000,
        serverTimeMs: 5_000_000 + trueNow,
        sentAtPerf: sent,
        receivedAtPerf: received,
      });
      // 2 s after receive, the true offset is trueNow + rtt/2 + 2000.
      return { got: expectedOffsetMs(a, received + 2000), truth: trueNow + rtt / 2 + 2000 };
    };
    for (const r of [read(0, 40), read(987_654, 900)]) {
      expect(Math.abs(r.got - r.truth)).toBeLessThan(1000);
    }
    const a = read(0, 40);
    const b = read(987_654, 900);
    expect(Math.abs(a.got - b.got)).toBeLessThan(1000 + 450);
  });
  it("never reads the client wall clock", () => {
    const spy = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2030, 0, 1));
    const a = anchorFrom({ startedAtMs: 0, serverTimeMs: 5000, sentAtPerf: 0, receivedAtPerf: 0 });
    spy.mockReturnValue(Date.UTC(2030, 0, 1) + 3_600_000);
    const b = anchorFrom({ startedAtMs: 0, serverTimeMs: 5000, sentAtPerf: 0, receivedAtPerf: 0 });
    spy.mockRestore();
    expect(a).toEqual(b);
  });
});

describe("syncAction", () => {
  const base = { durationMs: 60_000, nowPerf: 10_000, lastSeekPerf: -Infinity };
  it("drift of 500 ms or less does nothing, more seeks", () => {
    expect(syncAction({ ...base, expectedMs: 1000, actualMs: 1500 })).toBe("none");
    expect(syncAction({ ...base, expectedMs: 1000, actualMs: 1501 })).toBe("seek");
    expect(syncAction({ ...base, expectedMs: 2000, actualMs: 1000 })).toBe("seek");
  });
  it("a seek within the 3 s cooldown is skipped", () => {
    expect(syncAction({ ...base, expectedMs: 1000, actualMs: 3000, lastSeekPerf: 7500 })).toBe(
      "none",
    );
    expect(syncAction({ ...base, expectedMs: 1000, actualMs: 3000, lastSeekPerf: 7000 })).toBe(
      "seek",
    );
  });
  it("expected at or past the duration is ended", () => {
    expect(syncAction({ ...base, expectedMs: 60_000, actualMs: 59_000 })).toBe("ended");
  });
});

describe("trackEndDelayMs", () => {
  it("is the remaining time plus 250 ms, never negative", () => {
    const a = { zeroAtPerf: 0 };
    expect(trackEndDelayMs(a, 60_000, 50_000)).toBe(10_250);
    expect(trackEndDelayMs(a, 60_000, 70_000)).toBe(250);
  });
});

describe("dayEndDelayMs", () => {
  const DAY = 86_400_000;
  it("counts to the next UTC+7 midnight plus the margin", () => {
    expect(dayEndDelayMs(Date.UTC(2026, 0, 1, 16, 59, 59))).toBe(1000 + TRACK_END_MARGIN_MS);
    expect(dayEndDelayMs(Date.UTC(2026, 0, 1, 17, 0, 0))).toBe(DAY + TRACK_END_MARGIN_MS);
  });
  it("is not the UTC midnight", () => {
    expect(dayEndDelayMs(Date.UTC(2026, 0, 1, 6, 59, 59))).toBe(
      10 * 3600_000 + 1000 + TRACK_END_MARGIN_MS,
    );
  });
});
