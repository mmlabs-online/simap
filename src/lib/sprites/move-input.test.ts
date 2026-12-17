import { describe, expect, it } from "vitest";
import {
  canSteer,
  dirToward,
  clickAction,
  isTypingTarget,
  keyAction,
  showBackToSeat,
  showSitHere,
  tileAtPoint,
} from "./move-input";
import type { WalkGrid } from "./walk-path";

describe("dirToward", () => {
  const at = (x: number, y: number) => dirToward({ x: 5, y: 5 }, { x, y });
  it("picks the larger distance, ties turn vertically, the same tile is s", () => {
    expect(at(9, 5)).toBe("e");
    expect(at(1, 5)).toBe("w");
    expect(at(5, 1)).toBe("n");
    expect(at(5, 9)).toBe("s");
    expect(at(7, 3)).toBe("n");
    expect(at(7, 7)).toBe("s");
    expect(at(5, 5)).toBe("s");
  });
});

describe("canSteer", () => {
  it("only in the room of the active check-in", () => {
    expect(canSteer({ myRoomId: null, shownRoomId: "r1" })).toBe(false);
    expect(canSteer({ myRoomId: "r2", shownRoomId: "r1" })).toBe(false);
    expect(canSteer({ myRoomId: "r1", shownRoomId: null })).toBe(false);
    expect(canSteer({ myRoomId: "r1", shownRoomId: "r1" })).toBe(true);
  });
});

describe("isTypingTarget", () => {
  it("input, textarea, select, contenteditable", () => {
    for (const tagName of ["INPUT", "textarea", "SELECT"]) {
      expect(isTypingTarget({ tagName })).toBe(true);
    }
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    for (const t of [{ tagName: "BUTTON" }, { tagName: "DIV" }, {}, null]) {
      expect(isTypingTarget(t)).toBe(false);
    }
  });
});

const key = (
  k: string,
  m: Partial<Record<"shiftKey" | "ctrlKey" | "altKey" | "metaKey", true>> = {},
) => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...m,
});

describe("keyAction", () => {
  it("steering: arrows step, Shift pans, other pan keys pan", () => {
    expect(keyAction(key("ArrowUp"), true)).toEqual({ kind: "step", dir: "n" });
    expect(keyAction(key("ArrowDown"), true)).toEqual({ kind: "step", dir: "s" });
    expect(keyAction(key("ArrowLeft"), true)).toEqual({ kind: "step", dir: "w" });
    expect(keyAction(key("ArrowRight"), true)).toEqual({ kind: "step", dir: "e" });
    expect(keyAction(key("ArrowLeft", { shiftKey: true }), true)).toEqual({ kind: "pan" });
    expect(keyAction(key("PageUp"), true)).toEqual({ kind: "pan" });
  });
  it("not steering: keys pan as before, Shift does nothing", () => {
    expect(keyAction(key("ArrowLeft"), false)).toEqual({ kind: "pan" });
    expect(keyAction(key("End"), false)).toEqual({ kind: "pan" });
    expect(keyAction(key("ArrowLeft", { shiftKey: true }), false)).toEqual({ kind: "none" });
  });
  it("modifiers and other keys do nothing", () => {
    for (const steer of [true, false]) {
      for (const m of ["ctrlKey", "altKey", "metaKey"] as const) {
        expect(keyAction(key("ArrowUp", { [m]: true }), steer)).toEqual({ kind: "none" });
      }
      expect(keyAction(key("a"), steer)).toEqual({ kind: "none" });
    }
  });
});

describe("tileAtPoint", () => {
  const stage = { rectWidth: 320, layoutWidth: 320 };
  it("origin, edges and negative bounds", () => {
    expect(tileAtPoint({ x: 0, y: 0 }, stage, { x: 0, y: 0 }, 1)).toEqual({ x: 0, y: 0 });
    expect(tileAtPoint({ x: 31, y: 32 }, stage, { x: 0, y: 0 }, 1)).toEqual({ x: 0, y: 1 });
    expect(tileAtPoint({ x: 0, y: 0 }, stage, { x: -32, y: -64 }, 1)).toEqual({ x: -1, y: -2 });
    expect(tileAtPoint({ x: 40, y: 0 }, stage, { x: -32, y: 0 }, 1)).toEqual({ x: 0, y: 0 });
  });
  it("zoom 0.5 and 2", () => {
    expect(tileAtPoint({ x: 48, y: 15 }, stage, { x: 0, y: 0 }, 0.5)).toEqual({ x: 3, y: 0 });
    expect(tileAtPoint({ x: 64, y: 63 }, stage, { x: 0, y: 0 }, 2)).toEqual({ x: 1, y: 0 });
  });
  it("a stage scaled by the ease", () => {
    expect(
      tileAtPoint({ x: 50, y: 50 }, { rectWidth: 160, layoutWidth: 320 }, { x: 0, y: 0 }, 1),
    ).toEqual({
      x: 3,
      y: 3,
    });
  });
});

// 4x3 room: seat spot (1,1) for "mine", another seat spot (2,1), sit spot (3,0), blocked (0,2).
const grid = (): WalkGrid => {
  const free = new Uint8Array(12).fill(1);
  free[1 * 4 + 1] = 0;
  free[1 * 4 + 2] = 0;
  free[0 * 4 + 3] = 0;
  free[2 * 4 + 0] = 0;
  return {
    w: 4,
    h: 3,
    blocked: new Uint8Array(12),
    entries: [],
    chairs: {},
    spots: {
      mine: { x: 1, y: 1, dir: "s", pose: "sit" },
      other: { x: 2, y: 1, dir: "s", pose: "sit" },
    },
    free,
    sitSpots: { "3,0": { x: 3, y: 0, dir: "w" } },
  };
};

describe("clickAction", () => {
  const who = { ownSeatId: "mine" };
  const act = (
    tile: { x: number; y: number },
    o: { insideControl?: boolean; taken?: string[] } = {},
  ) =>
    clickAction({
      grid: grid(),
      tile,
      who: { ...who, takenSitSpots: new Set(o.taken ?? []) },
      insideControl: o.insideControl ?? false,
    });
  it("maps targets to intents and cues", () => {
    expect(act({ x: 0, y: 0 })).toEqual({
      kind: "intent",
      intent: { kind: "goto", tile: { x: 0, y: 0 } },
    });
    expect(act({ x: 3, y: 0 })).toEqual({
      kind: "intent",
      intent: { kind: "sit", spot: { x: 3, y: 0 } },
    });
    expect(act({ x: 1, y: 1 })).toEqual({ kind: "intent", intent: { kind: "seat" } });
    expect(act({ x: 3, y: 0 }, { taken: ["3,0"] })).toEqual({ kind: "cue", tile: { x: 3, y: 0 } });
    expect(act({ x: 0, y: 2 })).toEqual({ kind: "cue", tile: { x: 0, y: 2 } });
    expect(act({ x: 2, y: 1 })).toEqual({ kind: "cue", tile: { x: 2, y: 1 } });
  });
  it("outside the room and inside a control do nothing", () => {
    expect(act({ x: 9, y: 9 })).toEqual({ kind: "none" });
    expect(act({ x: -1, y: 0 })).toEqual({ kind: "none" });
    expect(act({ x: 0, y: 0 }, { insideControl: true })).toEqual({ kind: "none" });
  });
});

describe("showSitHere / showBackToSeat", () => {
  const my = { roomId: "r1", seatId: "s1" };
  it("showSitHere: own seat detail, same room, away", () => {
    const base = { my, shownRoomId: "r1", detailSeatId: "s1", away: true };
    expect(showSitHere(base)).toBe(true);
    expect(showSitHere({ ...base, away: false })).toBe(false);
    expect(showSitHere({ ...base, detailSeatId: "s2" })).toBe(false);
    expect(showSitHere({ ...base, detailSeatId: null })).toBe(false);
    expect(showSitHere({ ...base, shownRoomId: "r2" })).toBe(false);
    expect(showSitHere({ ...base, my: null })).toBe(false);
  });
  it("showBackToSeat: beside Check out, same room, away", () => {
    const base = { my, shownRoomId: "r1", checkoutShown: true, away: true };
    expect(showBackToSeat(base)).toBe(true);
    expect(showBackToSeat({ ...base, away: false })).toBe(false);
    expect(showBackToSeat({ ...base, checkoutShown: false })).toBe(false);
    expect(showBackToSeat({ ...base, shownRoomId: "r2" })).toBe(false);
    expect(showBackToSeat({ ...base, my: null })).toBe(false);
  });
});

describe("showBackToSeat in a lobby", () => {
  it("MI1 is false for a seatless my, even when away", () => {
    const my = { roomId: "L", seatId: null } as never;
    expect(showBackToSeat({ my, shownRoomId: "L", checkoutShown: true, away: true })).toBe(false);
  });
});
