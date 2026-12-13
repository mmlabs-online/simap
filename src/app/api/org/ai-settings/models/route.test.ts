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
const url = "http://x/api/org/ai-settings/models";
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

const port = (listModels: (...a: unknown[]) => unknown) => {
  const p = { provider: "anthropic", listModels: vi.fn(listModels) };
  createAiProvider.mockReturnValue(p);
  return p;
};
const LIST = [{ id: "claude-x-1", label: "X" }];
const good = { provider: "anthropic", api_key: SECRET };

describe("POST /api/org/ai-settings/models", () => {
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
    port(async () => ({ ok: true, value: LIST }));
    expect((await post(good)).status).toBe(200);
  });

  it("typed key, listing ok -> 200 source provider, no-store; stored key not read", async () => {
    fakeAuth();
    port(async () => ({ ok: true, value: LIST }));
    const r = await post(good);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ provider: "anthropic", source: "provider", models: LIST });
    const cred = createAiProvider.mock.calls[0]![0];
    expect(cred.provider).toBe("anthropic");
    expect(cred.apiKey).toBe(SECRET);
    expect(readAiCredential).not.toHaveBeenCalled();
  });

  it.each(["ai_key_invalid", "ai_quota", "ai_unavailable", "ai_bad_output"])(
    "typed key, listing fails with %s -> 200 curated + reason",
    async (code) => {
      fakeAuth();
      port(async () => ({ ok: false, code }));
      const r = await post(good);
      expect(r.status).toBe(200);
      const b = await r.json();
      expect(b).toMatchObject({ provider: "anthropic", source: "curated", reason: code });
      expect(b.models.length).toBeGreaterThan(0);
    },
  );

  it("no typed key, stored ok same provider -> stored key used", async () => {
    fakeAuth();
    readAiCredential.mockResolvedValue(stored("anthropic"));
    port(async () => ({ ok: true, value: LIST }));
    const r = await post({ provider: "anthropic" });
    expect((await r.json()).source).toBe("provider");
    expect(createAiProvider.mock.calls[0]![0].apiKey).toBe("stored-key-0123456789abc");
  });

  it("no typed key, stored missing / needs_reentry / other provider -> 200 curated, ai_key_invalid", async () => {
    fakeAuth();
    for (const res of [
      { status: "not_configured" },
      { status: "needs_reentry" },
      stored("gemini"),
    ]) {
      readAiCredential.mockResolvedValue(res);
      const r = await post({ provider: "anthropic" });
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ source: "curated", reason: "ai_key_invalid" });
    }
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("no typed key, no pool -> 503 unavailable; typed key, no pool -> 503 (the limiter needs the DB)", async () => {
    fakeAuth();
    getPool.mockImplementation(() => null);
    const r = await post({ provider: "anthropic" });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
    expect((await post(good)).status).toBe(503);
  });

  it("malformed -> 400 invalid_request; bad fields -> 422 codes; no provider created", async () => {
    fakeAuth();
    for (const [b, raw] of [
      ["not json", true],
      [[], false],
      [{ api_key: SECRET }, false],
      [{ ...good, extra: 1 }, false],
    ] as const) {
      const r = await post(b, raw);
      expect(r.status).toBe(400);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    for (const [b, code] of [
      [{ ...good, provider: "openai" }, "invalid_provider"],
      [{ ...good, api_key: "" }, "invalid_api_key"],
      [{ ...good, api_key: null }, "invalid_api_key"],
    ] as const) {
      const r = await post(b);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code } });
    }
    expect(createAiProvider).not.toHaveBeenCalled();
  });

  it("req.signal is passed to the port", async () => {
    fakeAuth();
    const p = port(async () => ({ ok: true, value: LIST }));
    await post(good, false, new AbortController().signal);
    expect(p.listModels.mock.calls[0]![0]).toHaveProperty("signal");
  });

  it("the key appears in no response body and no console call", async () => {
    fakeAuth();
    const bodies: string[] = [];
    port(async () => ({ ok: true, value: LIST }));
    bodies.push(await (await post(good)).text());
    port(async () => ({ ok: false, code: "ai_key_invalid" }));
    bodies.push(await (await post(good)).text());
    bodies.push(await (await post({ ...good, extra: 1 })).text());
    bodies.push(await (await post({ ...good, provider: "x" })).text());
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
    port(async () => ({ ok: true, value: LIST }));
    await post(good);
    takeAiCall.mockResolvedValueOnce({ ok: false, retryAfterS: 3 });
    await post(good);
    const lines = spies.flatMap((s) => s.mock.calls).map((c) => String(c[0]));
    const probe = JSON.stringify({ event: "ai_key_probe", org: "o1", op: "models" });
    expect(lines.filter((l) => l === probe)).toHaveLength(2);
    expect(takeAiCall.mock.calls[0]!.slice(2)).toEqual(["models"]);
    const before = lines.length;
    readAiCredential.mockResolvedValue({ status: "not_configured" });
    await post({ ...good, api_key: undefined });
    expect(spies.flatMap((s) => s.mock.calls)).toHaveLength(before);
    noLeak([]);
  });
});
