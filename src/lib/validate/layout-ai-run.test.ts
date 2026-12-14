import { describe, expect, it } from "vitest";
import {
  cleanAiPrompt,
  parseAiGenerateBody,
  parseAiPromptBody,
  parseAiSizeSaveBody,
} from "./layout-ai-run";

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
    expect(parseAiPromptBody({ prompt: " hi " })).toEqual({
      ok: true,
      prompt: "hi",
      imageVersion: null,
    });
    for (const b of [{}, { prompt: "x", extra: 1 }, null, [], "x", JSON.parse('{"__proto__":1}')]) {
      expect(parseAiPromptBody(b)).toEqual({ ok: false, field: "body" });
    }
    expect(parseAiPromptBody({ prompt: "" })).toEqual({ ok: false, field: "prompt" });
  });
  it("accepts an optional integer imageVersion from 1 to 2^31-1", () => {
    expect(parseAiPromptBody({ prompt: "x", imageVersion: 3 })).toEqual({
      ok: true,
      prompt: "x",
      imageVersion: 3,
    });
    expect(parseAiPromptBody({ prompt: "x", imageVersion: 2147483647 }).ok).toBe(true);
    for (const v of ["3", 0, -1, 1.5, 2147483648, null]) {
      expect(parseAiPromptBody({ prompt: "x", imageVersion: v })).toEqual({
        ok: false,
        field: "imageVersion",
      });
    }
  });
  it("refuses { imageVersion } without a prompt as body", () => {
    expect(parseAiPromptBody({ imageVersion: 3 })).toEqual({ ok: false, field: "body" });
  });
});

describe("parseAiSizeSaveBody", () => {
  const ok = { w: 10, h: 12, baseVersion: 0 };
  it("accepts the exact keys and the bounds 1 and 64", () => {
    expect(parseAiSizeSaveBody(ok)).toEqual({ ok: true, value: ok });
    expect(parseAiSizeSaveBody({ w: 1, h: 64, baseVersion: 2147483647 }).ok).toBe(true);
  });
  it("names the bad w or h", () => {
    for (const k of ["w", "h"] as const) {
      for (const v of [0, 65, 1.5, "10", null, NaN]) {
        expect(parseAiSizeSaveBody({ ...ok, [k]: v })).toEqual({ ok: false, field: k });
      }
    }
  });
  it("names a bad baseVersion", () => {
    for (const v of [-1, 2 ** 31, 1.5, "0", null]) {
      expect(parseAiSizeSaveBody({ ...ok, baseVersion: v })).toEqual({
        ok: false,
        field: "baseVersion",
      });
    }
  });
  it("refuses extra or missing keys and non-objects as body", () => {
    const bodies = [
      { ...ok, extra: 1 },
      { w: 1, h: 1 },
      [],
      null,
      "x",
      JSON.parse('{"__proto__":1}'),
    ];
    for (const b of bodies) expect(parseAiSizeSaveBody(b)).toEqual({ ok: false, field: "body" });
  });
});

describe("parseAiGenerateBody", () => {
  const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
  const fail = (field: string) => ({ ok: false, field });
  it("accepts { runId } with an empty tried", () => {
    expect(parseAiGenerateBody({ runId: ID })).toEqual({
      ok: true,
      runId: ID,
      tried: [],
      imageVersion: null,
    });
  });
  it("refuses an extra key, a missing runId, an array body and a __proto__ key as body", () => {
    for (const b of [
      { runId: ID, extra: 1 },
      { tried: [] },
      [],
      null,
      JSON.parse(`{"runId":"${ID}","__proto__":1}`),
    ]) {
      expect(parseAiGenerateBody(b)).toEqual(fail("body"));
    }
  });
  it("refuses a non-canonical runId", () => {
    for (const runId of ["x", ID.toUpperCase(), 5]) {
      expect(parseAiGenerateBody({ runId })).toEqual(fail("runId"));
    }
  });
  it("refuses a bad tried: not an array, six entries, a non-string entry", () => {
    for (const tried of ["a", ["a", "b", "c", "d", "e", "f"], [3], [null]]) {
      expect(parseAiGenerateBody({ runId: ID, tried })).toEqual(fail("tried"));
    }
  });
  it("cleans entries like a summary and drops empty ones", () => {
    const r = parseAiGenerateBody({
      runId: ID,
      tried: ["a\u202eb", "pho\u0300ng", "x".repeat(250), "  \n ", "Bàn chữ U"],
    });
    expect(r).toEqual({
      ok: true,
      runId: ID,
      tried: ["a b", "phòng", "x".repeat(200), "Bàn chữ U"],
      imageVersion: null,
    });
  });
  it("imageVersion is optional with the same type rules", () => {
    expect(parseAiGenerateBody({ runId: ID, imageVersion: 7 })).toEqual({
      ok: true,
      runId: ID,
      tried: [],
      imageVersion: 7,
    });
    for (const v of ["7", 0, 1.5, 2147483648, null]) {
      expect(parseAiGenerateBody({ runId: ID, imageVersion: v })).toEqual(fail("imageVersion"));
    }
  });
});
