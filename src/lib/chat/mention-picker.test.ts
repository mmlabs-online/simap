import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import type { KeyInfo } from "./composer";
import {
  PICKER_IDLE,
  mentionKeyAction,
  pickerReducer,
  pickerView,
  type PickerState,
} from "./mention-picker";
import type { MentionableMember } from "./types";

const key = (k: string, over: Partial<KeyInfo> = {}): KeyInfo => ({
  key: k,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  isComposing: false,
  keyCode: 0,
  composing: false,
  ...over,
});
const OPEN = { hasFreshOptions: true, pending: false };
const PENDING = { hasFreshOptions: false, pending: true };
const CLOSED = { hasFreshOptions: false, pending: false };

describe("mentionKeyAction", () => {
  it("ArrowDown / ArrowUp move only with fresh options", () => {
    expect(mentionKeyAction(key("ArrowDown"), OPEN)).toBe("next");
    expect(mentionKeyAction(key("ArrowUp"), OPEN)).toBe("prev");
    expect(mentionKeyAction(key("ArrowDown"), CLOSED)).toBe("none");
    expect(mentionKeyAction(key("ArrowDown"), PENDING)).toBe("none");
  });
  it("Enter picks a fresh option, is swallowed while pending, otherwise falls through to send", () => {
    expect(mentionKeyAction(key("Enter"), OPEN)).toBe("pick");
    expect(mentionKeyAction(key("Enter"), PENDING)).toBe("swallow");
    expect(mentionKeyAction(key("Enter"), CLOSED)).toBe("none");
  });
  it("Shift+Enter closes the list without preventing the newline", () => {
    expect(mentionKeyAction(key("Enter", { shiftKey: true }), OPEN)).toBe("closeNewline");
    expect(mentionKeyAction(key("Enter", { shiftKey: true }), CLOSED)).toBe("none");
  });
  it("Tab picks a fresh option, else is the browser's", () => {
    expect(mentionKeyAction(key("Tab"), OPEN)).toBe("pick");
    expect(mentionKeyAction(key("Tab"), PENDING)).toBe("none");
    expect(mentionKeyAction(key("Tab", { shiftKey: true }), OPEN)).toBe("none");
  });
  it("Escape closes while the list is live", () => {
    expect(mentionKeyAction(key("Escape"), OPEN)).toBe("close");
    expect(mentionKeyAction(key("Escape"), PENDING)).toBe("close");
    expect(mentionKeyAction(key("Escape"), CLOSED)).toBe("none");
  });
  it("modifiers and composition give none", () => {
    expect(mentionKeyAction(key("Enter", { ctrlKey: true }), OPEN)).toBe("none");
    expect(mentionKeyAction(key("Enter", { metaKey: true }), OPEN)).toBe("none");
    expect(mentionKeyAction(key("Enter", { isComposing: true }), OPEN)).toBe("none");
    expect(mentionKeyAction(key("Enter", { keyCode: 229 }), OPEN)).toBe("none");
    expect(mentionKeyAction(key("Enter", { composing: true }), OPEN)).toBe("none");
  });
});

const member = (id: string): MentionableMember => ({
  id,
  displayName: id,
  character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
  hasPhoto: false,
  photoVersion: 0,
});
const reduce = (s: PickerState, ...a: Parameters<typeof pickerReducer>[1][]) =>
  a.reduce(pickerReducer, s);

describe("pickerReducer", () => {
  it("a query change is pending; a result for the current seq fills it and resets active", () => {
    const s = reduce(
      PICKER_IDLE,
      { type: "query", query: "a", seq: 1 },
      { type: "result", seq: 1, options: [member("x"), member("y")] },
      { type: "move", delta: 1 },
    );
    expect(s.active).toBe(1);
    expect(pickerView(s).fresh).toBe(true);
    const next = reduce(s, { type: "query", query: "an", seq: 2 });
    expect(next.pending).toBe(true);
    expect(pickerView(next).fresh).toBe(false);
    expect(pickerView(next).rows).toHaveLength(2);
  });
  it("ignores stale results and failures", () => {
    const s = reduce(PICKER_IDLE, { type: "query", query: "a", seq: 2 });
    expect(reduce(s, { type: "result", seq: 1, options: [member("x")] })).toBe(s);
    expect(reduce(s, { type: "fail", seq: 1 })).toBe(s);
  });
  it("move wraps both ways", () => {
    const s = reduce(
      PICKER_IDLE,
      { type: "query", query: "", seq: 1 },
      { type: "result", seq: 1, options: [member("x"), member("y"), member("z")] },
    );
    expect(reduce(s, { type: "move", delta: -1 }).active).toBe(2);
    expect(
      reduce(s, { type: "move", delta: 1 }, { type: "move", delta: 1 }, { type: "move", delta: 1 })
        .active,
    ).toBe(0);
  });
  it("Esc dismisses until the query text changes; the same query stays dismissed", () => {
    const s = reduce(
      PICKER_IDLE,
      { type: "query", query: "a", seq: 1 },
      { type: "result", seq: 1, options: [member("x")] },
      { type: "dismiss" },
    );
    expect(pickerView(s).visible).toBe(false);
    expect(
      pickerView(reduce(s, { type: "query", query: "a", seq: 2, cached: [member("x")] })).visible,
    ).toBe(false);
    expect(pickerView(reduce(s, { type: "query", query: "ab", seq: 2 })).visible).toBe(true);
  });
  it("a null query or close closes; a failure closes silently", () => {
    const s = reduce(
      PICKER_IDLE,
      { type: "query", query: "a", seq: 1 },
      { type: "result", seq: 1, options: [member("x")] },
    );
    expect(pickerView(reduce(s, { type: "query", query: null, seq: 2 })).visible).toBe(false);
    expect(pickerView(reduce(s, { type: "close" })).visible).toBe(false);
    const f = reduce(PICKER_IDLE, { type: "query", query: "a", seq: 1 }, { type: "fail", seq: 1 });
    expect(pickerView(f)).toMatchObject({ visible: false, fresh: false, empty: false });
  });
  it("zero results show the empty hint and count as closed; the limit hint clears on a new query", () => {
    const e = reduce(
      PICKER_IDLE,
      { type: "query", query: "zz", seq: 1 },
      { type: "result", seq: 1, options: [] },
    );
    expect(pickerView(e)).toMatchObject({ empty: true, fresh: false, visible: true });
    const l = reduce(e, { type: "limit" });
    expect(pickerView(l).limit).toBe(true);
    expect(pickerView(reduce(l, { type: "query", query: "zzz", seq: 2 })).limit).toBe(false);
  });
});
