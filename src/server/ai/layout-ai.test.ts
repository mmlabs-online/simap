import { describe, expect, it, vi } from "vitest";
import { buildBrief, briefText } from "@/lib/layout-ai/brief";
import { roomFrame } from "@/lib/layout-ai/frame";
import { buildPlanJsonSchema, SIZE_JSON_SCHEMA } from "@/lib/layout-ai/schema";
import { CATALOG, SEAT_SETS } from "@/lib/layout-ai/test-catalog";
import { createLayoutAi } from "./layout-ai";
import { PLAN_SYSTEM, planUserMessage, sizeUserMessage, SIZE_SYSTEM } from "./prompts";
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

describe("createLayoutAi.generatePlan", () => {
  const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
  const frame = roomFrame(12, 10, true);
  const minimum = { desk: 1, chair: 0, total: 1 };
  const make = () => {
    const generateJson = vi.fn(async () => ({ ok: true as const, value: { a: 1 } }));
    const port = { provider: "anthropic", generateJson } as unknown as AiProviderPort;
    return { generateJson, ai: createLayoutAi(port, "m-1") };
  };
  const input = { prompt: "p", brief, frame, minimum, tried: ["t1"] };

  it("calls the port once with the plan schema (enums on), caps, signal and system; returns the result unchanged", async () => {
    const { generateJson, ai } = make();
    const signal = new AbortController().signal;
    expect(await ai.generatePlan(input, { signal })).toEqual({ ok: true, value: { a: 1 } });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledWith({
      model: "m-1",
      system: PLAN_SYSTEM,
      user: planUserMessage({
        prompt: "p",
        briefText: briefText(brief, { frame, minimum }),
        tried: ["t1"],
      }),
      schema: buildPlanJsonSchema(brief),
      maxOutputTokens: 32000,
      timeoutMs: 60000,
      signal,
    });
  });
  it("enums false drops the enums; timeoutMs and the repair block are passed on", async () => {
    const { generateJson, ai } = make();
    await ai.generatePlan(
      { ...input, repair: { previous: { k: 1 }, errors: "E" } },
      { enums: false, timeoutMs: 45000 },
    );
    const arg = (generateJson.mock.calls as unknown as Record<string, unknown>[][])[0]![0]!;
    expect(arg.schema).toEqual(buildPlanJsonSchema(brief, { enums: false }));
    expect(arg.timeoutMs).toBe(45000);
    expect(arg.user).toContain('<<<PREVIOUS_PLAN\n{"k":1}');
    expect(arg.user).toContain("<<<ERRORS\nE");
  });
});
