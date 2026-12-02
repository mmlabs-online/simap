import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS } from "./emoji-data";
import {
  EMOJI_RECENT_KEY,
  EMOJI_RECENT_MAX,
  parseRecent,
  pushRecent,
  readRecent,
  writeRecent,
} from "./emoji-recent";

const chars = EMOJI_GROUPS.flatMap((g) => g.emoji.map((e) => e.char));

describe("emoji recent", () => {
  it("pushRecent puts newest first, dedupes, caps at 16", () => {
    expect(pushRecent(["😀", "👍"], "👍")).toEqual(["👍", "😀"]);
    let l: string[] = [];
    for (const c of chars.slice(0, 20)) l = pushRecent(l, c);
    expect(l).toHaveLength(EMOJI_RECENT_MAX);
    expect(l[0]).toBe(chars[19]);
  });
  it("parseRecent drops non-strings, non-emoji strings and bad JSON", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("{nope")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent(JSON.stringify([1, null, "abc", "👍", "👍", "😀"]))).toEqual(["👍", "😀"]);
  });
  it("readRecent/writeRecent swallow a throwing storage, also when getStorage throws", () => {
    const boom = () => {
      throw new Error("blocked");
    };
    expect(readRecent(boom)).toEqual([]);
    expect(readRecent(() => ({ getItem: boom }))).toEqual([]);
    expect(() => writeRecent(boom, ["👍"])).not.toThrow();
    expect(() => writeRecent(() => ({ setItem: boom }), ["👍"])).not.toThrow();
    const m = new Map<string, string>();
    writeRecent(() => ({ setItem: (k, v) => void m.set(k, v) }), ["👍"]);
    expect(m.get(EMOJI_RECENT_KEY)).toBe('["👍"]');
    expect(readRecent(() => ({ getItem: (k) => m.get(k) ?? null }))).toEqual(["👍"]);
  });
});
