import { describe, expect, it, vi } from "vitest";
import { buildBrief, briefText } from "@/lib/layout-ai/brief";
import { roomFrame } from "@/lib/layout-ai/frame";
import {
  buildPlanJsonSchema,
  SIZE_JSON_SCHEMA,
  SIZE_NEW_ROOM_JSON_SCHEMA,
} from "@/lib/layout-ai/schema";
import { CATALOG, SEAT_SETS } from "@/lib/layout-ai/test-catalog";
import { createLayoutAi } from "./layout-ai";
import {
  PLAN_SYSTEM,
  PLAN_SYSTEM_IMAGE,
  planUserMessage,
  sizeUserMessage,
  SIZE_SYSTEM,
  SIZE_SYSTEM_IMAGE,
  SIZE_SYSTEM_NEW_ROOM,
} from "./prompts";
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

describe("createLayoutAi.suggestSize newRoom", () => {
  const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
  const image = { mediaType: "image/png" as const, bytes: Buffer.from("x"), width: 4, height: 3 };
  it("newRoom with an image uses the new-room system and schema; without newRoom the request is unchanged", async () => {
    const generateJson = vi.fn(async () => ({ ok: true as const, value: {} }));
    const ai = createLayoutAi(
      { provider: "anthropic", generateJson } as unknown as AiProviderPort,
      "m",
    );
    await ai.suggestSize({ prompt: "p", brief, image, newRoom: true }, {});
    expect((generateJson.mock.calls as unknown[][])[0]![0]).toMatchObject({
      system: SIZE_SYSTEM_NEW_ROOM,
      schema: SIZE_NEW_ROOM_JSON_SCHEMA,
      image: { mediaType: "image/png" },
    });
    await ai.suggestSize({ prompt: "p", brief, image }, {});
    expect((generateJson.mock.calls as unknown[][])[1]![0]).toMatchObject({
      system: SIZE_SYSTEM_IMAGE,
      schema: SIZE_JSON_SCHEMA,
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

describe("createLayoutAi image", () => {
  const brief = buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
  const frame = roomFrame(12, 10, true);
  const minimum = { desk: 1, chair: 0, total: 1 };
  const image = {
    mediaType: "image/png" as const,
    bytes: new Uint8Array([1, 2, 3]),
    width: 400,
    height: 300,
  };
  const make = () => {
    const generateJson = vi.fn(async (_req: Record<string, unknown>) => ({
      ok: true as const,
      value: {},
    }));
    const port = { provider: "anthropic", generateJson } as unknown as AiProviderPort;
    return { generateJson, ai: createLayoutAi(port, "m-1") };
  };

  it("size: the image goes to generateJson with the image texts only when given", async () => {
    const a = make();
    await a.ai.suggestSize({ prompt: "p", brief, image }, {});
    const withImg = a.generateJson.mock.calls[0]![0];
    expect(withImg.image).toEqual({ mediaType: "image/png", bytes: image.bytes });
    expect(withImg.image).not.toHaveProperty("width");
    expect(withImg.system).toBe(SIZE_SYSTEM_IMAGE);
    expect(withImg.user).toBe(
      sizeUserMessage({
        prompt: "p",
        briefText: briefText(brief),
        image: { width: 400, height: 300 },
      }),
    );
    const b = make();
    await b.ai.suggestSize({ prompt: "p", brief }, {});
    const without = b.generateJson.mock.calls[0]![0];
    expect(Object.hasOwn(without, "image")).toBe(false);
    expect(without.system).toBe(SIZE_SYSTEM);
  });

  it("plan: the image goes with the fit of the grid only when given", async () => {
    const a = make();
    const input = { prompt: "p", brief, frame, minimum, tried: [] };
    await a.ai.generatePlan({ ...input, image }, {});
    const withImg = a.generateJson.mock.calls[0]![0];
    expect(withImg.image).toEqual({ mediaType: "image/png", bytes: image.bytes });
    expect(withImg.system).toBe(PLAN_SYSTEM_IMAGE);
    expect(withImg.user).toBe(
      planUserMessage({
        prompt: "p",
        briefText: briefText(brief, { frame, minimum }),
        tried: [],
        image: { width: 400, height: 300, gridW: 12, gridH: 10 },
      }),
    );
    const b = make();
    await b.ai.generatePlan(input, {});
    expect(Object.hasOwn(b.generateJson.mock.calls[0]![0], "image")).toBe(false);
  });
});
