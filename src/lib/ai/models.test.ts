import { describe, expect, it } from "vitest";
import { CURATED_MODELS } from "@/lib/ai-settings";
import { eligibleAnthropicModels, eligibleGeminiModels, providerModelId } from "./models";

describe("providerModelId", () => {
  it("anthropic", () => {
    expect(providerModelId("anthropic", "claude-opus-5-5")).toBe("claude-opus-5-5");
    for (const bad of ["gpt-4", "Claude-x", "claude-", `claude-${"a".repeat(65)}`, "claude-a/b"]) {
      expect(providerModelId("anthropic", bad)).toBeNull();
    }
  });
  it("gemini", () => {
    expect(providerModelId("gemini", "gemini-2.5-flash")).toBe("gemini-2.5-flash");
    expect(providerModelId("gemini", "models/gemini-2.5-flash")).toBe("gemini-2.5-flash");
    for (const bad of [
      "a/../../x",
      "gemini-2.5:flash",
      "gemini 2",
      "GEMINI-2.5",
      "gemini-2.5-flash/x",
      `gemini-2${"a".repeat(65)}`,
      "mô-hình",
    ]) {
      expect(providerModelId("gemini", bad)).toBeNull();
    }
  });
  it("every curated id passes and the anthropic list is non-empty", () => {
    expect(CURATED_MODELS.anthropic.length).toBeGreaterThan(0);
    for (const p of ["anthropic", "gemini"] as const) {
      for (const id of CURATED_MODELS[p]) expect(providerModelId(p, id)).toBe(id);
    }
  });
});

describe("eligibleAnthropicModels", () => {
  const caps = (supported: unknown) => ({ structured_outputs: { supported } });
  it("keeps structured_outputs.supported === true only", () => {
    const page = {
      data: [
        { id: "claude-a-1", display_name: "A", capabilities: caps(true) },
        { id: "claude-b-1", display_name: "B", capabilities: caps(false) },
        { id: "claude-c-1", display_name: "C" },
        { id: "claude-d-1", capabilities: caps("true") },
        { id: "gpt-4", capabilities: caps(true) },
        { id: "claude-e/x", capabilities: caps(true) },
        { id: "claude-f-1", capabilities: caps(true) },
        { id: "claude-a-1", display_name: "dup", capabilities: caps(true) },
        "junk",
      ],
    };
    expect(eligibleAnthropicModels(page)).toEqual([
      { id: "claude-a-1", label: "A" },
      { id: "claude-f-1", label: "claude-f-1" },
    ]);
  });
  it("falls back to the id for a label with control, non-ASCII or too many characters", () => {
    const bad = ["A\u202Eevil", "Cl\u00E9", "line\nbreak", "x".repeat(101), "   "];
    const data = bad.map((display_name, i) => ({
      id: `claude-l-${i}`,
      display_name,
      capabilities: caps(true),
    }));
    expect(eligibleAnthropicModels({ data }).map((m) => m.label)).toEqual(data.map((d) => d.id));
  });
  it("tolerates junk", () => {
    expect(eligibleAnthropicModels(null)).toEqual([]);
    expect(eligibleAnthropicModels({})).toEqual([]);
    expect(eligibleAnthropicModels({ data: 3 })).toEqual([]);
  });
});

describe("eligibleGeminiModels (unverified shape)", () => {
  const m = (name: string, methods: string[] = ["generateContent"], displayName?: string) => ({
    name,
    supportedGenerationMethods: methods,
    displayName,
  });
  it("keeps generateContent models of a current family and strips models/", () => {
    const page = {
      models: [
        m("models/gemini-2.5-pro", undefined, "Gemini 2.5 Pro"),
        m("models/gemini-2.5-flash"),
        m("models/gemini-2.5-flash-preview-tts"),
        m("models/gemini-2.5-flash-image"),
        m("models/gemini-live-2.5-flash"),
        m("models/gemini-embedding-001", ["embedContent"]),
        m("models/gemini-1.5-pro"),
        m("models/gemma-3-27b"),
        m("models/aqa", ["generateAnswer"]),
        m("models/gemini-2.5-x:y"),
        m("models/gemini-3-pro"),
      ],
    };
    expect(eligibleGeminiModels(page)).toEqual([
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "gemini-2.5-flash", label: "gemini-2.5-flash" },
      { id: "gemini-3-pro", label: "gemini-3-pro" },
    ]);
  });
  it("tolerates junk", () => {
    expect(eligibleGeminiModels(undefined)).toEqual([]);
    expect(eligibleGeminiModels({ models: [{ name: 3 }] })).toEqual([]);
  });
});
