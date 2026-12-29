import { describe, expect, it, vi } from "vitest";
import { dispatchSignal, kindOf } from "./useRoomEvents";

describe("kindOf", () => {
  it("accepts presence, chat, positions, emotes, music and lottery; unknown kind, bad JSON and null give null", () => {
    for (const k of ["presence", "chat", "positions", "emotes", "music", "lottery"]) {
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

describe("dispatchSignal lottery", () => {
  const handlers = () => ({
    onPresence: vi.fn(),
    onChat: vi.fn(),
    onPositions: vi.fn(),
    onEmotes: vi.fn(),
    onMusic: vi.fn(),
    onReady: vi.fn(),
  });
  it("lottery calls only onLottery; music no longer receives other kinds", () => {
    const h = { ...handlers(), onLottery: vi.fn() };
    dispatchSignal("lottery", h);
    expect(h.onLottery).toHaveBeenCalledTimes(1);
    expect(h.onMusic).not.toHaveBeenCalled();
    expect(h.onEmotes).not.toHaveBeenCalled();
    dispatchSignal("music", h);
    expect(h.onMusic).toHaveBeenCalledTimes(1);
    expect(h.onLottery).toHaveBeenCalledTimes(1);
  });
  it("lottery without onLottery calls nothing", () => {
    const h = handlers();
    dispatchSignal("lottery", h);
    for (const f of [h.onPresence, h.onChat, h.onPositions, h.onEmotes, h.onMusic]) {
      expect(f).not.toHaveBeenCalled();
    }
  });
});

describe("dispatchSignal battle", () => {
  const handlers = () => ({
    onPresence: vi.fn(),
    onChat: vi.fn(),
    onPositions: vi.fn(),
    onEmotes: vi.fn(),
    onMusic: vi.fn(),
    onLottery: vi.fn(),
    onReady: vi.fn(),
  });
  it("battle calls only onBattle", () => {
    const h = { ...handlers(), onBattle: vi.fn() };
    dispatchSignal("battle", h);
    expect(h.onBattle).toHaveBeenCalledTimes(1);
    expect(h.onLottery).not.toHaveBeenCalled();
    expect(h.onPresence).not.toHaveBeenCalled();
  });
  it("battle without onBattle calls nothing", () => {
    const h = handlers();
    dispatchSignal("battle", h);
    for (const f of Object.values(h)) expect(f).not.toHaveBeenCalled();
  });
});

describe("dispatchSignal xidach (GAM-16)", () => {
  const handlers = () => ({
    onPresence: vi.fn(),
    onChat: vi.fn(),
    onPositions: vi.fn(),
    onEmotes: vi.fn(),
    onReady: vi.fn(),
  });

  it("calls only onXidach, and nothing without it", () => {
    const h = { ...handlers(), onXidach: vi.fn() };
    dispatchSignal("xidach", h);
    expect(h.onXidach).toHaveBeenCalledTimes(1);
    expect(
      [h.onPresence, h.onChat, h.onPositions, h.onEmotes].flatMap((f) => f.mock.calls),
    ).toEqual([]);
    expect(() => dispatchSignal("xidach", handlers())).not.toThrow();
  });
});

describe("dispatchSignal tug", () => {
  const handlers = () => ({
    onPresence: vi.fn(),
    onChat: vi.fn(),
    onPositions: vi.fn(),
    onEmotes: vi.fn(),
    onReady: vi.fn(),
  });
  it("calls only onTug", () => {
    const h = { ...handlers(), onTug: vi.fn() };
    dispatchSignal("tug", h);
    expect(h.onTug).toHaveBeenCalledTimes(1);
    for (const f of [h.onPresence, h.onChat, h.onPositions, h.onEmotes]) {
      expect(f).not.toHaveBeenCalled();
    }
  });
  it("calls no handler when onTug is absent", () => {
    const h = handlers();
    dispatchSignal("tug", h);
    for (const f of Object.values(h)) expect(f).not.toHaveBeenCalled();
  });
});
