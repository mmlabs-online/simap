import { describe, expect, it } from "vitest";
import {
  chatBodyCount,
  composerCheck,
  composerKeyAction,
  composerMode,
  composerSendable,
  parseRetryAfter,
  retryLeftS,
  type KeyInfo,
} from "./composer";

const key = (over: Partial<KeyInfo> = {}): KeyInfo => ({
  key: "Enter",
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  isComposing: false,
  keyCode: 13,
  composing: false,
  ...over,
});

describe("composerKeyAction", () => {
  it.each([
    ["Enter", {}, "send"],
    ["Shift+Enter", { shiftKey: true }, "newline"],
    ["Alt+Enter", { altKey: true }, "none"],
    ["Ctrl+Enter", { ctrlKey: true }, "none"],
    ["Meta+Enter", { metaKey: true }, "none"],
    ["isComposing", { isComposing: true }, "none"],
    ["keyCode 229", { keyCode: 229 }, "none"],
    ["composing flag", { composing: true }, "none"],
    ["a", { key: "a", keyCode: 65 }, "none"],
  ] as const)("%s", (_n, over, want) => {
    expect(composerKeyAction(key(over))).toBe(want);
  });
});

describe("chatBodyCount / composerCheck", () => {
  it("empty and blank drafts cannot be sent", () => {
    expect(composerCheck("").canSend).toBe(false);
    expect(composerCheck("   \n").canSend).toBe(false);
  });
  it("500 code points are ok, 501 are over", () => {
    const ok = composerCheck("a".repeat(500));
    expect(ok).toMatchObject({ count: 500, over: false, canSend: true, showCount: true });
    const over = composerCheck("a".repeat(501));
    expect(over).toMatchObject({ count: 501, over: true, canSend: false, showCount: true });
  });
  it("counts surrogate pairs once", () => {
    expect(chatBodyCount("😀".repeat(499) + "a")).toBe(500);
  });
  it("counts after NFC, with CRLF as one and without outer spaces", () => {
    expect(chatBodyCount("Nguyễn")).toBe(6);
    expect(chatBodyCount("a\r\nb")).toBe(3);
    expect(chatBodyCount("  ab  ")).toBe(2);
  });
  it("a control character cannot be sent and hints invalid_message", () => {
    expect(composerCheck("a\u0007b")).toMatchObject({ canSend: false, hint: "invalid_message" });
    expect(composerCheck("ab").hint).toBeNull();
  });
  it("the count shows from 400", () => {
    expect(composerCheck("a".repeat(399)).showCount).toBe(false);
    expect(composerCheck("a".repeat(400)).showCount).toBe(true);
  });
});

describe("parseRetryAfter / retryLeftS", () => {
  it.each([
    ["3", 3],
    ["0", 1],
    ["120", 60],
    ["abc", 5],
    ["-1", 5],
    ["1.5", 5],
    ["Wed, 21 Oct 2026 07:28:00 GMT", 5],
    [null, 5],
  ] as const)("%s", (h, want) => {
    expect(parseRetryAfter(h)).toBe(want);
  });
  it("rounds up and reaches 0 at the end", () => {
    expect(retryLeftS(10_000, 8_500)).toBe(2);
    expect(retryLeftS(10_000, 9_999)).toBe(1);
    expect(retryLeftS(10_000, 10_000)).toBe(0);
    expect(retryLeftS(10_000, 12_000)).toBe(0);
  });
});

describe("composerMode", () => {
  const base = { status: "ready", canPost: true, access: "member" } as const;
  it("covers each mode", () => {
    expect(composerMode({ ...base, status: "loading" })).toBe("hidden");
    expect(composerMode({ ...base, status: "error" })).toBe("hidden");
    expect(composerMode({ ...base, access: null })).toBe("hidden");
    expect(composerMode(base)).toBe("compose");
    expect(composerMode({ ...base, access: "super_admin" })).toBe("readOnly");
    expect(composerMode({ ...base, canPost: false })).toBe("needsCheckin");
  });
  it("muted comes after hidden and readOnly, and before needsCheckin and compose", () => {
    const muted = { ...base, muted: true };
    expect(composerMode({ ...muted, status: "loading" })).toBe("hidden");
    expect(composerMode({ ...muted, access: "super_admin" })).toBe("readOnly");
    expect(composerMode({ ...muted, canPost: false })).toBe("muted");
    expect(composerMode(muted)).toBe("muted");
  });
});

describe("composerSendable", () => {
  it("text only works as before", () => {
    expect(composerSendable(composerCheck("hi"), "none")).toBe(true);
    expect(composerSendable(composerCheck("  "), "none")).toBe(false);
  });
  it("a ready image sends alone or with valid text, not with over-limit text", () => {
    expect(composerSendable(composerCheck(""), "ready")).toBe(true);
    expect(composerSendable(composerCheck("  \n"), "ready")).toBe(true);
    expect(composerSendable(composerCheck("hi"), "ready")).toBe(true);
    expect(composerSendable(composerCheck("a".repeat(501)), "ready")).toBe(false);
    expect(composerSendable(composerCheck("a\u0007b"), "ready")).toBe(false);
  });
  it("a preparing image blocks sending", () => {
    expect(composerSendable(composerCheck(""), "preparing")).toBe(false);
    expect(composerSendable(composerCheck("hi"), "preparing")).toBe(false);
  });
});
