import { describe, expect, it } from "vitest";
import { cleanAiPrompt, parseAiPromptBody } from "./layout-ai-run";

describe("cleanAiPrompt", () => {
  it("trims, composes to NFC, turns CRLF into LF and keeps newline and tab", () => {
    expect(cleanAiPrompt("  phòng\r\nhọp\rx\ty  ")).toBe("phòng\nhọp\nx\ty");
  });
  it("refuses NUL, ESC and U+0085, an empty prompt and a non-string", () => {
    for (const bad of ["a\u0000b", "a\u001bb", "a\u0085b", "   ", "", 5, null]) {
      expect(cleanAiPrompt(bad)).toBeNull();
    }
  });
  it("counts code points: 2,000 accepted, 2,001 refused, even with astral characters", () => {
    expect(cleanAiPrompt("phòng ".repeat(400)?.slice(0, 2000))).not.toBeNull();
    expect(cleanAiPrompt("\u{1f600}".repeat(2000))).not.toBeNull();
    expect(cleanAiPrompt("\u{1f600}".repeat(2001))).toBeNull();
    expect(cleanAiPrompt("x".repeat(2001))).toBeNull();
  });
});

describe("parseAiPromptBody", () => {
  it("accepts only { prompt }", () => {
    expect(parseAiPromptBody({ prompt: " hi " })).toEqual({ ok: true, prompt: "hi" });
    for (const b of [{}, { prompt: "x", extra: 1 }, null, [], "x", JSON.parse('{"__proto__":1}')]) {
      expect(parseAiPromptBody(b)).toEqual({ ok: false, field: "body" });
    }
    expect(parseAiPromptBody({ prompt: "" })).toEqual({ ok: false, field: "prompt" });
  });
});
