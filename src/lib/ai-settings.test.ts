import { describe, expect, it } from "vitest";
import {
  AI_MODEL_RE,
  AI_PROVIDERS,
  CURATED_MODELS,
  EMPTY_AI_SETTING,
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
