import { describe, expect, it } from "vitest";
import {
  AI_MODEL_RE,
  AI_PROVIDERS,
  CURATED_MODELS,
  EMPTY_AI_SETTING,
  readAiModelList,
  readAiSettingView,
} from "./ai-settings";

describe("readAiSettingView", () => {
  it("accepts the five-key shape", () => {
    expect(readAiSettingView(EMPTY_AI_SETTING)).toEqual(EMPTY_AI_SETTING);
    const v = {
      provider: "gemini",
      model: "gemini-2.5-pro",
      configured: true,
      last4: "abcd",
      needs_reentry: false,
    };
    expect(readAiSettingView(v)).toEqual(v);
  });

  it("rejects missing or wrongly typed fields", () => {
    expect(readAiSettingView(null)).toBeUndefined();
    expect(readAiSettingView("x")).toBeUndefined();
    expect(readAiSettingView({ ...EMPTY_AI_SETTING, provider: "openai" })).toBeUndefined();
    expect(readAiSettingView({ ...EMPTY_AI_SETTING, model: 3 })).toBeUndefined();
    expect(readAiSettingView({ ...EMPTY_AI_SETTING, configured: "yes" })).toBeUndefined();
    expect(readAiSettingView({ ...EMPTY_AI_SETTING, last4: undefined })).toBeUndefined();
    const { needs_reentry: _drop, ...rest } = EMPTY_AI_SETTING;
    expect(readAiSettingView(rest)).toBeUndefined();
  });
});

it("every curated model matches AI_MODEL_RE", () => {
  for (const p of AI_PROVIDERS) {
    expect(CURATED_MODELS[p].length).toBeGreaterThan(0);
    for (const m of CURATED_MODELS[p]) expect(m).toMatch(AI_MODEL_RE);
  }
});

describe("readAiModelList", () => {
  const ok = {
    provider: "anthropic",
    source: "provider",
    models: [{ id: "claude-x-1", label: "X" }],
  };

  it("valid body -> value; reason optional", () => {
    expect(readAiModelList(ok)).toEqual(ok);
    expect(readAiModelList({ ...ok, source: "curated", reason: "ai_quota" })).toEqual({
      ...ok,
      source: "curated",
      reason: "ai_quota",
    });
  });

  it("bad source, models, items, empty list -> undefined", () => {
    for (const b of [
      null,
      { ...ok, source: "live" },
      { ...ok, provider: "x" },
      { ...ok, models: "x" },
      { ...ok, models: [] },
      { ...ok, models: [{ id: "a", label: "" }] },
      { ...ok, models: [{ label: "x" }] },
      { ...ok, models: [{ id: "a b", label: "x" }] },
      { ...ok, reason: 3 },
    ]) {
      expect(readAiModelList(b)).toBeUndefined();
    }
  });

  it("more than 50 models -> first 50", () => {
    const models = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, label: `M${i}` }));
    expect(readAiModelList({ ...ok, models })?.models).toHaveLength(50);
  });
});
