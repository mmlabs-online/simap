import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getAiSettingView = vi.fn();
const saveAiSetting = vi.fn();
const removeAiSetting = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/ai/settings", () => ({
  getAiSettingView: (...a: unknown[]) => getAiSettingView(...a),
  saveAiSetting: (...a: unknown[]) => saveAiSetting(...a),
  removeAiSetting: (...a: unknown[]) => removeAiSetting(...a),
}));

const { GET, PUT, DELETE } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const SECRET = "sk-secret-0123456789-abcdef";
const accessAudit = vi.fn(async () => {});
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
      accessAudit,
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const H = { "content-type": "application/json", authorization: "Bearer t" };
const url = "http://x/api/org/ai-settings";
const get = () => GET(new Request(url, { headers: H }), ctx);
const del = () => DELETE(new Request(url, { method: "DELETE", headers: H }), ctx);
const put = (body: unknown, raw = false) =>
  PUT(
    new Request(url, {
      method: "PUT",
      body: raw ? (body as string) : JSON.stringify(body),
      headers: H,
    }),
    ctx,
  );
const good = { provider: "anthropic", model: "claude-sonnet-4-5", api_key: SECRET };
const VIEW = {
  provider: "anthropic",
  model: "claude-sonnet-4-5",
  configured: true,
  last4: "cdef",
  needs_reentry: false,
};
const EMPTY = { provider: null, model: null, configured: false, last4: null, needs_reentry: false };

let spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  for (const m of [getAiSettingView, saveAiSetting, removeAiSetting]) m.mockReset();
  accessAudit.mockClear();
  spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation(() => {}),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/org/ai-settings", () => {
  it("user and manager -> 403 forbidden on GET/PUT/DELETE, server module not called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      for (const r of [await get(), await put(good), await del()]) {
        expect(r.status).toBe(403);
        expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      }
    }
    expect(getAiSettingView).not.toHaveBeenCalled();
    expect(saveAiSetting).not.toHaveBeenCalled();
    expect(removeAiSetting).not.toHaveBeenCalled();
  });

  it("admin GET -> 200 view, no-store, scope o1", async () => {
    fakeAuth();
    getAiSettingView.mockResolvedValue(VIEW);
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(VIEW);
    expect(getAiSettingView.mock.calls[0]![1]).toMatchObject({ orgId: "o1" });
  });

  it("admin PUT -> 200 view with last4 and no api_key; module gets scope, sub and input", async () => {
    fakeAuth();
    saveAiSetting.mockResolvedValue({ ok: true, value: VIEW });
    const r = await put(good);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = await r.json();
    expect(body).toEqual(VIEW);
    expect("api_key" in body).toBe(false);
    const a = saveAiSetting.mock.calls[0]!;
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a.slice(2)).toEqual([
      "s1",
      { provider: "anthropic", model: "claude-sonnet-4-5", apiKey: SECRET },
    ]);
  });

  it("admin DELETE -> 200 empty view", async () => {
    fakeAuth();
    removeAiSetting.mockResolvedValue(EMPTY);
    const r = await del();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(EMPTY);
    expect(removeAiSetting.mock.calls[0]!.slice(2)).toEqual(["s1"]);
  });

  it("malformed -> 400 invalid_request; bad fields -> 422 codes; module not called", async () => {
    fakeAuth();
    for (const [b, raw] of [
      ["not json", true],
      [[], false],
      [{ provider: "anthropic" }, false],
      [{ ...good, extra: 1 }, false],
    ] as const) {
      const r = await put(b, raw);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    for (const [b, code] of [
      [{ ...good, provider: "openai" }, "invalid_provider"],
      [{ ...good, model: "a b" }, "invalid_model"],
      [{ ...good, api_key: "short" }, "invalid_api_key"],
    ] as const) {
      const r = await put(b);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code } });
    }
    expect(saveAiSetting).not.toHaveBeenCalled();
  });

  it("keyring unavailable -> 503 ai_keyring_unavailable; no pool -> 503 unavailable after validation", async () => {
    fakeAuth();
    saveAiSetting.mockResolvedValue({ ok: false, code: "ai_keyring_unavailable" });
    const r = await put(good);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "ai_keyring_unavailable" } });
    getPool.mockImplementation(() => null);
    expect(await (await put(good)).json()).toEqual({ error: { code: "unavailable" } });
    expect((await put({ ...good, provider: "x" })).status).toBe(422);
    expect((await get()).status).toBe(503);
    expect((await del()).status).toBe(503);
  });

  it("D86 super-admin -> 200 and the access audit is written", async () => {
    fakeAuth([], true);
    saveAiSetting.mockResolvedValue({ ok: true, value: VIEW });
    expect((await put(good)).status).toBe(200);
    expect(accessAudit).toHaveBeenCalled();
  });

  it("the key appears in no response body and no console call", async () => {
    fakeAuth();
    getAiSettingView.mockResolvedValue(VIEW);
    saveAiSetting
      .mockResolvedValueOnce({ ok: true, value: VIEW })
      .mockResolvedValueOnce({ ok: false, code: "ai_keyring_unavailable" });
    removeAiSetting.mockResolvedValue(EMPTY);
    const bodies = [
      await (await get()).text(),
      await (await put(good)).text(),
      await (await put(good)).text(),
      await (await del()).text(),
      await (await put({ ...good, model: "a b" })).text(),
      await (await put({ ...good, api_key: `${SECRET} x` })).text(),
      await (await put({ ...good, extra: 1 })).text(),
      await (await put("{bad", true)).text(),
    ];
    for (const b of bodies) expect(b).not.toContain(SECRET);
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(SECRET);
  });
});
