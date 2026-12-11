import { inspect } from "node:util";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { createAiProvider } from "./provider";

const KEY = "sk-test-SENTINEL-0123456789abcdef";
const SCHEMA = { type: "object", properties: {}, additionalProperties: false } as const;
const REQ = {
  model: "claude-opus-5-5",
  system: "s",
  user: "u",
  schema: SCHEMA,
  maxOutputTokens: 10,
};

describe("createAiProvider", () => {
  it("dispatches by provider", () => {
    expect(createAiProvider({ provider: "anthropic", apiKey: KEY }).provider).toBe("anthropic");
    expect(createAiProvider({ provider: "gemini", apiKey: KEY }).provider).toBe("gemini");
    expect(() => createAiProvider({ provider: "x" as never, apiKey: KEY })).toThrow();
  });
  it("the port does not expose the key; accepts a non-enumerable apiKey", () => {
    const cred = { provider: "anthropic" as const, model: "m" };
    Object.defineProperty(cred, "apiKey", { value: KEY, enumerable: false });
    const port = createAiProvider(cred as unknown as { provider: "anthropic"; apiKey: string });
    expect(JSON.stringify(port)).not.toContain("SENTINEL");
    expect(inspect(port, { showHidden: true })).not.toContain("SENTINEL");
    expect(Object.keys(port).join()).not.toContain("SENTINEL");
    expect(Object.keys(port)).not.toContain("apiKey");
  });
  it("generateJson resolves to unknown", () => {
    const port = createAiProvider({ provider: "anthropic", apiKey: KEY });
    type R = Awaited<ReturnType<typeof port.generateJson>>;
    expectTypeOf<Extract<R, { ok: true }>["value"]>().toEqualTypeOf<unknown>();
  });
  it.each([
    ["non-portable schema", { ...REQ, schema: { type: "string", minLength: 1 } as never }],
    ["0 tokens", { ...REQ, maxOutputTokens: 0 }],
    ["64001 tokens", { ...REQ, maxOutputTokens: 64001 }],
    ["1.5 tokens", { ...REQ, maxOutputTokens: 1.5 }],
  ])("%s throws and never fetches", async (_n, req) => {
    const f = vi.fn<typeof fetch>();
    for (const provider of ["anthropic", "gemini"] as const) {
      const port = createAiProvider({ provider, apiKey: KEY }, { fetch: f });
      await expect(
        port.generateJson({ ...req, model: provider === "gemini" ? "gemini-2.5-pro" : req.model }),
      ).rejects.toThrow();
    }
    expect(f).not.toHaveBeenCalled();
  });
});
