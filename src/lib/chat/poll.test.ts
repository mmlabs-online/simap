import { describe, expect, it } from "vitest";
import { CHAT_POLL_OPEN_FAILURE_MS, CHAT_POLL_OPEN_MS, chatPollDelay } from "./poll";

describe("chatPollDelay", () => {
  it("hidden pauses", () => {
    expect(chatPollDelay({ visible: false, chatOpen: true, failures: 0 })).toBeNull();
    expect(chatPollDelay({ visible: false, chatOpen: false, failures: 3 })).toBeNull();
  });
  it("chat open: 4 s, 5 s after a failure", () => {
    expect(chatPollDelay({ visible: true, chatOpen: true, failures: 0 })).toBe(4000);
    expect(chatPollDelay({ visible: true, chatOpen: true, failures: 1 })).toBe(5000);
  });
  it("chat closed: 45 s, 60 s after a failure", () => {
    expect(chatPollDelay({ visible: true, chatOpen: false, failures: 0 })).toBe(45_000);
    expect(chatPollDelay({ visible: true, chatOpen: false, failures: 2 })).toBe(60_000);
  });
  it("live stream: 180 s on both tabs, hidden still pauses", () => {
    expect(chatPollDelay({ visible: true, chatOpen: true, failures: 0, live: true })).toBe(180_000);
    expect(chatPollDelay({ visible: true, chatOpen: false, failures: 2, live: true })).toBe(
      180_000,
    );
    expect(chatPollDelay({ visible: false, chatOpen: true, failures: 0, live: true })).toBeNull();
  });
  it("not live: unchanged", () => {
    expect(chatPollDelay({ visible: true, chatOpen: true, failures: 0, live: false })).toBe(4000);
    expect(chatPollDelay({ visible: true, chatOpen: false, failures: 1, live: false })).toBe(
      60_000,
    );
  });
  it("values stay inside 3-5 s and 30-60 s", () => {
    for (const ms of [CHAT_POLL_OPEN_MS, CHAT_POLL_OPEN_FAILURE_MS]) {
      expect(ms).toBeGreaterThanOrEqual(3000);
      expect(ms).toBeLessThanOrEqual(5000);
    }
    for (const f of [0, 1]) {
      const ms = chatPollDelay({ visible: true, chatOpen: false, failures: f })!;
      expect(ms).toBeGreaterThanOrEqual(30_000);
      expect(ms).toBeLessThanOrEqual(60_000);
    }
  });
});
