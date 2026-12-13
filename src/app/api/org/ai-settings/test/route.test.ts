import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const readAiCredential = vi.fn();
const createAiProvider = vi.fn();
const takeAiCall = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true }));
vi.mock("@/server/ai/limits", () => ({
  takeAiCall: (...a: unknown[]) => takeAiCall(...a),
  aiRateLimited: (n: number) =>
    new Response(JSON.stringify({ error: { code: "ai_rate_limited" } }), {
      status: 429,
      headers: { "Retry-After": String(n) },
    }),
}));
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/ai/settings", () => ({
  readAiCredential: (...a: unknown[]) => readAiCredential(...a),
}));
vi.mock("@/server/ai/provider", () => ({
  createAiProvider: (...a: unknown[]) => createAiProvider(...a),
}));

const { POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const SECRET = "sk-test-SENTINEL-0123456789abcdef";
const fakeAuth = (orgRoles: string[] = ["simap:admin"], superAdmin = false) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: {
            sub: "s1",
            email: "a@example.com",
            org: "o1",
            orgRoles,
            ...(superAdmin && { appRoles: [SA_KEY], orgAccess: "super_admin", lifetimeS: 3600 }),
          },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const H = { "content-type": "application/json", authorization: "Bearer t" };
const url = "http://x/api/org/ai-settings/test";
const post = (body: unknown, raw = false, signal?: AbortSignal) =>
  POST(
    new Request(url, {
      method: "POST",
      body: raw ? (body as string) : JSON.stringify(body),
      headers: H,
      signal,
    }),
    ctx,
  );
const stored = (provider: string) => ({
  status: "ok",
  credential: { provider, model: "m", apiKey: "stored-key-0123456789abc" },
});

let spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  readAiCredential.mockReset();
  createAiProvider.mockReset();
  takeAiCall.mockReset();
  takeAiCall.mockResolvedValue({ ok: true });
  spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation(() => {}),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.__simapAuth = undefined;
});
const noLeak = (bodies: string[]) => {
  for (const b of bodies) expect(b).not.toContain(SECRET);
  expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(SECRET);
};

import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";

const port = (testConnection: (...a: unknown[]) => unknown) => {
  const p = { provider: "anthropic", testConnection: vi.fn(testConnection) };
  createAiProvider.mockReturnValue(p);
  return p;
};
const good = { provider: "anthropic", model: "claude-sonnet-4-5", api_key: SECRET };
const OK = async () => ({ ok: true, value: null });

describe("POST /api/org/ai-settings/test", () => {
  it("user and manager -> 403 forbidden, no credential read, no provider created", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await post(good);
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(readAiCredential).not.toHaveBeenCalled();
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("D86 super-admin -> 200", async () => {
    fakeAuth([], true);
    port(OK);
    expect((await post(good)).status).toBe(200);
  });

  it("typed key ok -> 200 {ok:true}, no-store; testConnection got the model and req.signal", async () => {
    fakeAuth();
    const p = port(OK);
    const r = await post(good, false, new AbortController().signal);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ok: true });
    expect(p.testConnection.mock.calls[0]![0]).toBe("claude-sonnet-4-5");
    expect(p.testConnection.mock.calls[0]![1]).toHaveProperty("signal");
    expect(createAiProvider.mock.calls[0]![0].apiKey).toBe(SECRET);
    expect(readAiCredential).not.toHaveBeenCalled();
  });

  it.each([...AI_FAILURE_CODES])(
    "failure %s -> aiFailureStatus, body exactly {error:{code}}, never 401/403",
    async (code) => {
      fakeAuth();
      port(async () => ({ ok: false, code, reason: "timeout" }));
      const r = await post(good);
      expect(r.status).toBe(aiFailureStatus(code));
      expect([401, 403]).not.toContain(r.status);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ error: { code } });
    },
  );

  it("no typed key: stored missing / needs_reentry / other provider -> 422 invalid_api_key", async () => {
    fakeAuth();
    for (const res of [
      { status: "not_configured" },
      { status: "needs_reentry" },
      stored("gemini"),
    ]) {
      readAiCredential.mockResolvedValue(res);
      const r = await post({ provider: "anthropic", model: "claude-sonnet-4-5" });
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_api_key" } });
    }
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("no typed key, stored ok -> stored key used", async () => {
    fakeAuth();
    readAiCredential.mockResolvedValue(stored("anthropic"));
    port(OK);
    const r = await post({ provider: "anthropic", model: "claude-sonnet-4-5" });
    expect(r.status).toBe(200);
    expect(createAiProvider.mock.calls[0]![0].apiKey).toBe("stored-key-0123456789abc");
  });

  it("wrong-family model -> 422 invalid_model before any credential read or provider call", async () => {
    fakeAuth();
    const r = await post({ ...good, model: "gemini-2.5-pro" });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_model" } });
    expect(readAiCredential).not.toHaveBeenCalled();
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("malformed -> 400; bad fields -> 422; no pool without typed key -> 503", async () => {
    fakeAuth();
    for (const [b, raw] of [
      ["nope", true],
      [{ provider: "anthropic" }, false],
      [{ ...good, extra: 1 }, false],
    ] as const) {
      expect((await post(b, raw)).status).toBe(400);
    }
    for (const [b, code] of [
      [{ ...good, provider: "x" }, "invalid_provider"],
      [{ ...good, api_key: "short" }, "invalid_api_key"],
    ] as const) {
      const r = await post(b);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code } });
    }
    getPool.mockImplementation(() => null);
    const r = await post({ provider: "anthropic", model: "claude-sonnet-4-5" });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });

  it("the key appears in no response body and no console call", async () => {
    fakeAuth();
    const bodies: string[] = [];
    port(OK);
    bodies.push(await (await post(good)).text());
    port(async () => ({ ok: false, code: "ai_key_invalid" }));
    bodies.push(await (await post(good)).text());
    bodies.push(await (await post({ ...good, extra: 1 })).text());
    bodies.push(await (await post({ ...good, model: "x y" })).text());
    bodies.push(await (await post(`{bad ${SECRET}`, true)).text());
    noLeak(bodies);
  });

  it("limiter refused -> 429 ai_rate_limited, Retry-After, no credential read, no provider", async () => {
    fakeAuth();
    for (const body of [good, { ...good, api_key: undefined }]) {
      takeAiCall.mockResolvedValueOnce({ ok: false, retryAfterS: 7 });
      const r = await post(body);
      expect(r.status).toBe(429);
      expect(r.headers.get("retry-after")).toBe("7");
      expect(await r.json()).toEqual({ error: { code: "ai_rate_limited" } });
    }
    takeAiCall.mockReset();
    takeAiCall.mockResolvedValue({ ok: true });
    expect(readAiCredential).not.toHaveBeenCalled();
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("invalid body and non-Admin never reach the limiter", async () => {
    fakeAuth();
    expect((await post({ ...good, extra: 1 })).status).toBe(400);
    expect((await post({ ...good, provider: "x" })).status).toBe(422);
    fakeAuth(["simap:user"]);
    expect((await post(good)).status).toBe(403);
    expect(takeAiCall).not.toHaveBeenCalled();
  });

  it("typed key logs ai_key_probe (also when refused); stored key logs nothing; key never logged", async () => {
    fakeAuth();
    port(OK);
    await post(good);
    takeAiCall.mockResolvedValueOnce({ ok: false, retryAfterS: 3 });
    await post(good);
    const lines = spies.flatMap((s) => s.mock.calls).map((c) => String(c[0]));
    const probe = JSON.stringify({ event: "ai_key_probe", org: "o1", op: "test" });
    expect(lines.filter((l) => l === probe)).toHaveLength(2);
    expect(takeAiCall.mock.calls[0]!.slice(2)).toEqual(["test"]);
    const before = lines.length;
    readAiCredential.mockResolvedValue({ status: "not_configured" });
    await post({ ...good, api_key: undefined });
    expect(spies.flatMap((s) => s.mock.calls)).toHaveLength(before);
    noLeak([]);
  });
});
