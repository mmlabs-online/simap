import { describe, expect, it, vi } from "vitest";
import { dispatchSignal, kindOf } from "./useRoomEvents";

describe("kindOf", () => {
  it("accepts presence, chat, positions, emotes and music; unknown kind, bad JSON and null give null", () => {
    for (const k of ["presence", "chat", "positions", "emotes", "music"]) {
      expect(kindOf(JSON.stringify({ kind: k }))).toBe(k);
    }
    expect(kindOf(JSON.stringify({ kind: "other" }))).toBeNull();
    expect(kindOf("{nope")).toBeNull();
    expect(kindOf("null")).toBeNull();
  });
});

describe("dispatchSignal", () => {
  it("calls only the handler of the signal's kind", () => {
    for (const [kind, name] of [
      ["positions", "onPositions"],
      ["chat", "onChat"],
      ["presence", "onPresence"],
      ["emotes", "onEmotes"],
    ] as const) {
      const h = {
        onPresence: vi.fn(),
        onChat: vi.fn(),
        onPositions: vi.fn(),
        onEmotes: vi.fn(),
        onReady: vi.fn(),
      };
      dispatchSignal(kind, h);
      expect(h[name]).toHaveBeenCalledTimes(1);
      const total = [h.onPresence, h.onChat, h.onPositions, h.onEmotes].reduce(
        (n, f) => n + f.mock.calls.length,
        0,
      );
      expect(total).toBe(1);
    }
  });
});

describe("dispatchSignal music", () => {
  const handlers = () => ({
    onPresence: vi.fn(),
    onChat: vi.fn(),
    onPositions: vi.fn(),
    onEmotes: vi.fn(),
    onReady: vi.fn(),
  });
  it("calls only onMusic", () => {
    const h = { ...handlers(), onMusic: vi.fn() };
    dispatchSignal("music", h);
    expect(h.onMusic).toHaveBeenCalledTimes(1);
    expect(h.onEmotes).not.toHaveBeenCalled();
    expect(h.onPresence).not.toHaveBeenCalled();
  });
  it("calls no handler when onMusic is absent", () => {
    const h = handlers();
    dispatchSignal("music", h);
    for (const f of [h.onPresence, h.onChat, h.onPositions, h.onEmotes]) {
      expect(f).not.toHaveBeenCalled();
    }
  });
});
