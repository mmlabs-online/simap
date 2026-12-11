import { describe, expect, it, vi } from "vitest";
import { buildBrief, briefText } from "@/lib/layout-ai/brief";
import { SIZE_JSON_SCHEMA } from "@/lib/layout-ai/schema";
import { CATALOG, SEAT_SETS } from "@/lib/layout-ai/test-catalog";
import { createLayoutAi } from "./layout-ai";
import { sizeUserMessage, SIZE_SYSTEM } from "./prompts";
import type { AiProviderPort } from "./types";

describe("createLayoutAi.suggestSize", () => {
  it("calls the port once with the size schema, the model, the caps and the signal; returns its result unchanged", async () => {
    const value = { valid: true };
    const generateJson = vi.fn(async () => ({ ok: true as const, value }));
    const port = { provider: "anthropic", generateJson } as unknown as AiProviderPort;
    const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
    const signal = new AbortController().signal;
    const out = await createLayoutAi(port, "m-1").suggestSize({ prompt: "p", brief }, { signal });
    expect(out).toEqual({ ok: true, value });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledWith({
      model: "m-1",
      system: SIZE_SYSTEM,
      user: sizeUserMessage({ prompt: "p", briefText: briefText(brief) }),
      schema: SIZE_JSON_SCHEMA,
      maxOutputTokens: 8000,
      timeoutMs: 60000,
      signal,
    });
  });
});
