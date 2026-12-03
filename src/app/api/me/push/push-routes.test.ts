import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getPushConfig = vi.fn<() => unknown>();
const subscribeOwn = vi.fn();
const unsubscribeOwn = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/push/config", () => ({ getPushConfig: () => getPushConfig() }));
vi.mock("@/server/push/subscriptions", () => ({
  subscribeOwn: (...a: unknown[]) => subscribeOwn(...a),
  unsubscribeOwn: (...a: unknown[]) => unsubscribeOwn(...a),
}));

const key = await import("./key/route");
const sub = await import("./subscription/route");

const ISSUER = "https://api.mmlabs.online";
const authz = { authorization: "Bearer t" };
const ctx = { params: Promise.resolve({}) };
const P = "B".repeat(87);
const A = "a".repeat(22);
const good = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: P, auth: A } };
const ON = { mode: "on", publicKey: "PUB", privateKey: "PRIV", subject: "mailto:a@b.c" };

const fakeAuth = () => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: ["simap:user"] },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};
const url = "http://x/api/me/push/subscription";
const send = (method: "PUT" | "DELETE", body: unknown) =>
  (method === "PUT" ? sub.PUT : sub.DELETE)(
    new Request(url, {
      method,
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...authz },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  getPushConfig.mockReset();
  getPushConfig.mockReturnValue(ON);
  subscribeOwn.mockReset();
  subscribeOwn.mockResolvedValue({ ok: true });
  unsubscribeOwn.mockReset();
  unsubscribeOwn.mockResolvedValue({ ok: true });
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/me/push/key", () => {
  const get = () => key.GET(new Request("http://x/api/me/push/key", { headers: authz }), ctx);
  it("on: enabled with the public key, no-store; never the private key", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ enabled: true, publicKey: "PUB" });
    expect(text).not.toContain("PRIV");
  });
  it("off: enabled false, publicKey null", async () => {
    getPushConfig.mockReturnValue({ mode: "off" });
    expect(await (await get()).json()).toEqual({ enabled: false, publicKey: null });
  });
});

describe("PUT /api/me/push/subscription", () => {
  it("push off: 409 push_disabled, service not called", async () => {
    getPushConfig.mockReturnValue({ mode: "off" });
    const r = await send("PUT", good);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "push_disabled" } });
    expect(subscribeOwn).not.toHaveBeenCalled();
  });
  it("bad JSON or shape: 400; bad keys: 422 invalid_subscription; bad host: 422 push_service_not_allowed", async () => {
    expect((await send("PUT", "{nope")).status).toBe(400);
    expect((await send("PUT", { endpoint: 1 })).status).toBe(400);
    const keys = await send("PUT", { ...good, keys: { p256dh: "x", auth: A } });
    expect(keys.status).toBe(422);
    expect(await keys.json()).toEqual({ error: { code: "invalid_subscription" } });
    const host = await send("PUT", { ...good, endpoint: "https://evil.com/x" });
    expect(host.status).toBe(422);
    expect(await host.json()).toEqual({ error: { code: "push_service_not_allowed" } });
    expect(subscribeOwn).not.toHaveBeenCalled();
  });
  it("odd but parseable endpoints: 422, never reach the service", async () => {
    for (const endpoint of [
      "HTTPS://fcm.googleapis.com/x",
      " https://fcm.googleapis.com/x",
      "https://evil.example;.notify.windows.com/x",
    ]) {
      const r = await send("PUT", { ...good, endpoint });
      expect(r.status).toBe(422);
      expect(["invalid_subscription", "push_service_not_allowed"]).toContain(
        (await r.json()).error.code,
      );
    }
    expect(subscribeOwn).not.toHaveBeenCalled();
  });
  it("ok: 200 {ok:true}, service gets scope and sub; refusals map; 503 without a pool", async () => {
    const r = await send("PUT", good);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(subscribeOwn).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      expect.objectContaining({ endpoint: good.endpoint }),
    );
    subscribeOwn.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    expect((await send("PUT", good)).status).toBe(422);
    getPool.mockImplementation(() => null);
    expect((await send("PUT", good)).status).toBe(503);
  });
});

describe("DELETE /api/me/push/subscription", () => {
  it("works with push off", async () => {
    getPushConfig.mockReturnValue({ mode: "off" });
    const r = await send("DELETE", { endpoint: "https://fcm.googleapis.com/x" });
    expect(r.status).toBe(200);
    expect(unsubscribeOwn).toHaveBeenCalledTimes(1);
  });
  it("bad shape: 400; missing member: 422", async () => {
    expect((await send("DELETE", {})).status).toBe(400);
    expect((await send("DELETE", "{")).status).toBe(400);
    unsubscribeOwn.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    expect((await send("DELETE", { endpoint: "https://fcm.googleapis.com/x" })).status).toBe(422);
  });
});
