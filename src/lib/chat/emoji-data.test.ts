import { describe, expect, it } from "vitest";
import { normalizeChatBody } from "../validate/chat";
import { EMOJI_GROUPS } from "./emoji-data";

const all = EMOJI_GROUPS.flatMap((g) => g.emoji);

describe("emoji data", () => {
  it("every emoji is unique, has a name and at least one keyword", () => {
    expect(all.length).toBeGreaterThanOrEqual(150);
    expect(all.length).toBeLessThanOrEqual(250);
    expect(new Set(all.map((e) => e.char)).size).toBe(all.length);
    for (const e of all) {
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.keywords.length).toBeGreaterThan(0);
      expect(e.keywords.every((k) => k !== "")).toBe(true);
    }
  });
  it("every char is NFC-stable and passes the chat body validator", () => {
    for (const e of all) {
      expect(e.char.normalize("NFC")).toBe(e.char);
      expect(normalizeChatBody(e.char)).toEqual({ ok: true, value: e.char });
    }
  });
  it("no emoji newer than Unicode 13 in the list", () => {
    for (const e of all) expect(e.since).toBeLessThanOrEqual(13);
  });
});
