import { describe, expect, it } from "vitest";
import type { PushStatus } from "./opt-in";
import { PUSH_HINT_KEY, readHintDismissed, showPushHint, writeHintDismissed } from "./hint";

const boom = () => {
  throw new Error("blocked");
};

describe("readHintDismissed", () => {
  it("missing -> false, '1' -> true, other -> false", () => {
    const at = (v: string | null) => () => ({
      getItem: (k: string) => (k === PUSH_HINT_KEY ? v : "1"),
    });
    expect(readHintDismissed(at(null))).toBe(false);
    expect(readHintDismissed(at("1"))).toBe(true);
    expect(readHintDismissed(at("yes"))).toBe(false);
  });
  it("a throwing getter or getItem -> false", () => {
    expect(readHintDismissed(boom)).toBe(false);
    expect(readHintDismissed(() => ({ getItem: boom }))).toBe(false);
  });
});

describe("writeHintDismissed", () => {
  it("sets '1' under the key", () => {
    const calls: string[][] = [];
    writeHintDismissed(() => ({ setItem: (k: string, v: string) => void calls.push([k, v]) }));
    expect(calls).toEqual([["simap.push-hint-dismissed", "1"]]);
  });
  it("does not throw when the getter or setItem throws", () => {
    expect(() => writeHintDismissed(boom)).not.toThrow();
    expect(() => writeHintDismissed(() => ({ setItem: boom }))).not.toThrow();
  });
});

describe("showPushHint", () => {
  it("is true only for off and not dismissed", () => {
    const all: PushStatus[] = [
      "checking",
      "on",
      "off",
      "unsupported",
      "server_off",
      "key_error",
      "denied",
      "ios_home_screen",
    ];
    for (const status of all) {
      expect(showPushHint({ status, dismissed: false })).toBe(status === "off");
      expect(showPushHint({ status, dismissed: true })).toBe(false);
      expect(showPushHint({ status, dismissed: null })).toBe(false);
    }
  });
});
