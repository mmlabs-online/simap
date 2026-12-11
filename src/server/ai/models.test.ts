import { describe, expect, it } from "vitest";
import { CURATED_MODELS } from "@/lib/ai-settings";
import { curatedModels, listModelsWithFallback } from "./models";
import type { AiProviderPort, AiResult } from "./types";
import type { AiModelOption } from "@/lib/ai/models";

const port = (r: AiResult<readonly AiModelOption[]>): AiProviderPort => ({
  provider: "anthropic",
  generateJson: async () => ({ ok: true, value: null }),
  listModels: async () => r,
  testConnection: async () => ({ ok: true, value: null }),
});

describe("listModelsWithFallback", () => {
  it("provider list is used and not merged", async () => {
    const m = [{ id: "claude-x-1", label: "X" }];
    expect(await listModelsWithFallback(port({ ok: true, value: m }))).toEqual({
      provider: "anthropic",
      source: "provider",
      models: m,
    });
  });
  it("empty list falls back with ai_bad_output", async () => {
    const r = await listModelsWithFallback(port({ ok: true, value: [] }));
    expect(r.source).toBe("curated");
    expect(r.reason).toBe("ai_bad_output");
    expect(r.models).toEqual(CURATED_MODELS.anthropic.map((id) => ({ id, label: id })));
  });
  it.each([
    ["ai_key_invalid", "ai_key_invalid"],
    ["ai_quota", "ai_quota"],
    ["ai_unavailable", "ai_unavailable"],
    ["invalid_model", "ai_unavailable"],
  ] as const)("failure %s", async (code, reason) => {
    const r = await listModelsWithFallback(port({ ok: false, code }));
    expect(r).toMatchObject({ source: "curated", reason });
  });
});

describe("curatedModels", () => {
  it("is the curated list for that provider with labels = ids", () => {
    expect(curatedModels("gemini", "ai_quota")).toEqual({
      provider: "gemini",
      source: "curated",
      models: CURATED_MODELS.gemini.map((id) => ({ id, label: id })),
      reason: "ai_quota",
    });
  });
});
