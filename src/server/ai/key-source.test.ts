import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { resolveAiKey } from "./key-source";

const scope = { orgId: "o1" } as OrgScope;
const SECRET = "sk-test-SENTINEL-0123456789abcdef";
const db = {} as never;
const stored = (provider: "anthropic" | "gemini") =>
  vi.fn(async () => ({
    status: "ok" as const,
    credential: { provider, model: "m", apiKey: "stored-key-0123456789abc" },
  }));

describe("resolveAiKey", () => {
  it("typed key -> ok with the typed key; getDb and readCredential never called", async () => {
    const getDb = vi.fn(() => db);
    const readCredential = vi.fn();
    const r = await resolveAiKey({ provider: "gemini", apiKey: SECRET }, scope, {
      getDb,
      readCredential,
    });
    expect(r.ok && r.credential.apiKey).toBe(SECRET);
    expect(getDb).not.toHaveBeenCalled();
    expect(readCredential).not.toHaveBeenCalled();
  });

  it("no typed key, no db -> unavailable", async () => {
    expect(await resolveAiKey({ provider: "gemini" }, scope, { getDb: () => null })).toEqual({
      ok: false,
      code: "unavailable",
    });
  });

  it.each(["not_configured", "needs_reentry"] as const)("%s -> invalid_api_key", async (status) => {
    const readCredential = vi.fn(async () => ({ status }));
    expect(
      await resolveAiKey({ provider: "gemini" }, scope, { getDb: () => db, readCredential }),
    ).toEqual({ ok: false, code: "invalid_api_key" });
  });

  it("stored provider differs from the request -> invalid_api_key", async () => {
    expect(
      await resolveAiKey({ provider: "gemini" }, scope, {
        getDb: () => db,
        readCredential: stored("anthropic"),
      }),
    ).toEqual({ ok: false, code: "invalid_api_key" });
  });

  it("stored ok same provider -> ok; apiKey is not enumerable", async () => {
    const r = await resolveAiKey({ provider: "gemini" }, scope, {
      getDb: () => db,
      readCredential: stored("gemini"),
    });
    expect(r.ok && r.credential.apiKey).toBe("stored-key-0123456789abc");
    expect(JSON.stringify(r)).not.toContain("stored-key");
  });
});
