import { describe, expect, it } from "vitest";
import { insertAtCaret } from "./emoji-insert";

describe("insertAtCaret", () => {
  it("inserts at caret / replaces selection / appends at end / empty draft", () => {
    expect(insertAtCaret("abcd", 2, 2, "😀")).toEqual({ text: "ab😀cd", caret: 4 });
    expect(insertAtCaret("abcd", 1, 3, "😀")).toEqual({ text: "a😀d", caret: 3 });
    expect(insertAtCaret("abcd", 4, 4, "😀")).toEqual({ text: "abcd😀", caret: 6 });
    expect(insertAtCaret("", 0, 0, "😀")).toEqual({ text: "😀", caret: 2 });
  });
  it("caret counts UTF-16 units: after a ZWJ emoji, caret = start + char.length", () => {
    const z = "👩‍💻";
    const r = insertAtCaret("ab", 1, 1, z);
    expect(r.text).toBe(`a${z}b`);
    expect(r.caret).toBe(1 + z.length);
  });
  it("caret between a surrogate pair is moved to the pair boundary", () => {
    expect(insertAtCaret("a😀b", 2, 2, "👍")).toEqual({ text: "a👍😀b", caret: 3 });
  });
  it("start > end and out-of-range values are clamped", () => {
    expect(insertAtCaret("abcd", 3, 1, "x")).toEqual({ text: "axd", caret: 2 });
    expect(insertAtCaret("ab", 99, 120, "x")).toEqual({ text: "abx", caret: 3 });
    expect(insertAtCaret("ab", -5, NaN, "x")).toEqual({ text: "xab", caret: 1 });
  });
});
