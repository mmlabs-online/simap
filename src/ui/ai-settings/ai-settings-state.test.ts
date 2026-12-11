import { describe, expect, it, vi } from "vitest";
import { CURATED_MODELS, EMPTY_AI_SETTING, type AiSettingView } from "@/lib/ai-settings";
import {
  canManageAi,
  canSave,
  initialForm,
  modelOptions,
  runRemove,
  runSave,
  selectProvider,
} from "./ai-settings-state";

const VIEW: AiSettingView = {
  provider: "gemini",
  model: "gemini-9-custom",
  configured: true,
  last4: "abcd",
  needs_reentry: false,
};

describe("ai-settings-state", () => {
  it("admin only", () => {
    expect(canManageAi("admin")).toBe(true);
    expect(canManageAi("manager")).toBe(false);
    expect(canManageAi(null)).toBe(false);
  });

  it("init from view; empty view starts on the first Claude model", () => {
    expect(initialForm(EMPTY_AI_SETTING)).toMatchObject({
      provider: "anthropic",
      model: CURATED_MODELS.anthropic[0],
      apiKey: "",
    });
    expect(initialForm(VIEW)).toMatchObject({ provider: "gemini", model: "gemini-9-custom" });
  });

  it("a stored unlisted model is an extra option; a provider change resets the model", () => {
    const f = initialForm(VIEW);
    expect(modelOptions(f)).toEqual([...CURATED_MODELS.gemini, "gemini-9-custom"]);
    const g = selectProvider(f, "anthropic");
    expect(g.model).toBe(CURATED_MODELS.anthropic[0]);
    expect(modelOptions(g)).toEqual([...CURATED_MODELS.anthropic]);
  });

  it("canSave needs a model and a non-empty key", () => {
    const f = initialForm(VIEW);
    expect(canSave(f)).toBe(false);
    expect(canSave({ ...f, apiKey: "x".repeat(24) })).toBe(true);
    expect(canSave({ ...f, apiKey: "x".repeat(24), model: "" })).toBe(false);
    expect(canSave({ ...f, apiKey: "x".repeat(24), status: "saving" })).toBe(false);
  });

  it("the key is cleared after success and after failure", async () => {
    const f = { ...initialForm(EMPTY_AI_SETTING), apiKey: "x".repeat(24) };
    const ok = await runSave(
      f,
      vi.fn(async () => ({ ok: true as const, value: VIEW })),
    );
    expect(ok).toMatchObject({ apiKey: "", status: "saved" });
    const bad = await runSave(
      f,
      vi.fn(async () => ({ ok: false as const, code: "invalid_api_key" })),
    );
    expect(bad).toMatchObject({ apiKey: "", status: "error", errorCode: "invalid_api_key" });
    const rm = await runRemove(
      f,
      vi.fn(async () => ({ ok: true as const, value: EMPTY_AI_SETTING })),
    );
    expect(rm).toMatchObject({ apiKey: "", status: "removed", confirmRemove: false });
    const rmBad = await runRemove(
      f,
      vi.fn(async () => ({ ok: false as const, code: "unavailable" })),
    );
    expect(rmBad).toMatchObject({ apiKey: "", status: "error" });
  });
});
