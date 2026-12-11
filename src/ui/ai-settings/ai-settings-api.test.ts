import { describe, expect, it, vi } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { createAiSettingsApi } from "./ai-settings-api";

const VIEW = {
  provider: "gemini",
  model: "gemini-2.5-pro",
  configured: true,
  last4: "abcd",
  needs_reentry: false,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const SECRET = "sk-secret-0123456789-abcdef";

describe("createAiSettingsApi", () => {
  it("GET, PUT and DELETE paths and methods; PUT body is {provider, model, api_key}", async () => {
    const fetcher = vi.fn(async () => json(VIEW));
    const api = createAiSettingsApi(fetcher as never);
    expect(await api.get()).toEqual({ ok: true, value: VIEW });
    await api.put({ provider: "gemini", model: "gemini-2.5-pro", apiKey: SECRET });
    await api.remove();
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map((c) => [c[0], c[1].method])).toEqual([
      ["/api/org/ai-settings", "GET"],
      ["/api/org/ai-settings", "PUT"],
      ["/api/org/ai-settings", "DELETE"],
    ]);
    expect(JSON.parse(calls[1]![1].body as string)).toEqual({
      provider: "gemini",
      model: "gemini-2.5-pro",
      api_key: SECRET,
    });
  });

  it("reads the error code from body.error.code; unreadable -> internal; never throws", async () => {
    const mk = (res: () => Promise<Response>) => createAiSettingsApi(res as never);
    expect(await mk(async () => json({ error: { code: "invalid_api_key" } }, 422)).get()).toEqual({
      ok: false,
      code: "invalid_api_key",
    });
    expect(await mk(async () => new Response("x", { status: 500 })).get()).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await mk(async () => json({ nope: 1 })).get()).toEqual({ ok: false, code: "internal" });
    expect(
      await mk(async () => {
        throw new Error("net");
      }).get(),
    ).toEqual({ ok: false, code: "unavailable" });
  });

  it("maps ApiAccessError and never logs the body", async () => {
    const spies = (["log", "warn", "error"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    const api = createAiSettingsApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as never);
    const r = await api.put({ provider: "gemini", model: "m", apiKey: SECRET });
    expect(r).toEqual({ ok: false, code: "unauthenticated" });
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(SECRET);
    vi.restoreAllMocks();
  });
});
