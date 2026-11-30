import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";

const CANARY = `mmak_0123456789abcdef_${"Q".repeat(43)}`;
const getPool = vi.fn<() => unknown>(() => ({}));
const svc = { runMemberSync: vi.fn(), getSyncState: vi.fn() };
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/identity/sync", () => ({
  runMemberSync: (...a: unknown[]) => svc.runMemberSync(...a),
  getSyncState: (...a: unknown[]) => svc.getSyncState(...a),
}));

const route = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const fakeAuth = (orgRoles: string[]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};
const post = (body?: unknown) =>
  new Request("http://x/api/members/sync", {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "content-type": "application/json", authorization: "Bearer t" },
  });
const get = () =>
  new Request("http://x/api/members/sync", { headers: { authorization: "Bearer t" } });
const none = { params: Promise.resolve({}) };
const STATE = {
  enabled: true,
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastResult: null,
  counts: null,
};

let logs: string[];
beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  svc.runMemberSync.mockReset();
  svc.getSyncState.mockReset().mockResolvedValue(STATE);
  logs = [];
  vi.spyOn(console, "error").mockImplementation((m: unknown) => void logs.push(String(m)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/members/sync", () => {
  it("exports are wrapped by withAuth", () => {
    expect((route.GET as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBeTruthy();
    expect((route.POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBeTruthy();
  });

  it("no token -> 401; User -> 403 from withAuth before any sync", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    expect(
      (await route.POST(new Request("http://x/api/members/sync", { method: "POST" }), none)).status,
    ).toBe(401);
    fakeAuth(["simap:user"]);
    for (const r of [
      await route.GET(get(), none),
      await route.POST(post({ mode: "auto" }), none),
    ]) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(svc.runMemberSync).not.toHaveBeenCalled();
    expect(svc.getSyncState).not.toHaveBeenCalled();
  });

  it("Manager POST runs a sync and returns counts", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    const value = {
      ran: true,
      state: { ...STATE, counts: { created: 2, updated: 0, left: 1, returned: 0, total: 5 } },
    };
    svc.runMemberSync.mockResolvedValue({ ok: true, value });
    const r = await route.POST(post({ mode: "auto" }), none);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(value);
    const [, scope, actor, mode, deps] = svc.runMemberSync.mock.calls[0]!;
    expect(scope).toMatchObject({ orgId: "o1" });
    expect([actor, mode]).toEqual(["s1", "auto"]);
    expect(deps).toMatchObject({ issuer: ISSUER, credential: CANARY });
  });

  it("unset credential: GET enabled false, POST 409 sync_disabled, no sync", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", "");
    svc.getSyncState.mockResolvedValue({ ...STATE, enabled: false });
    expect(await (await route.GET(get(), none)).json()).toMatchObject({ enabled: false });
    expect(svc.getSyncState.mock.calls[0]![2]).toBe(false);
    const r = await route.POST(post({ mode: "now" }), none);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "sync_disabled" } });
    expect(svc.runMemberSync).not.toHaveBeenCalled();
  });

  it("malformed credential: 503 unavailable, logged once without the value", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", `${CANARY}-bad`);
    const a = await route.POST(post({ mode: "auto" }), none);
    const b = await route.GET(get(), none);
    expect([a.status, b.status]).toEqual([503, 503]);
    expect(svc.runMemberSync).not.toHaveBeenCalled();
    expect(logs.filter((l) => l.includes("member_sync_config_invalid"))).toHaveLength(1);
    expect(logs.join("")).not.toContain("0123456789abcdef");
  });

  it("upstream refusals map to 502/409/429, never 401/403", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    const run = async (o: unknown) => {
      svc.runMemberSync.mockResolvedValueOnce(o);
      return route.POST(post({ mode: "now" }), none);
    };
    const a = await run({ ok: false, kind: "identity_unavailable" });
    expect([a.status, (await a.json()).error.code]).toEqual([502, "identity_unavailable"]);
    const b = await run({ ok: false, kind: "identity_org_unavailable" });
    expect([b.status, (await b.json()).error.code]).toEqual([409, "identity_org_unavailable"]);
    const c = await run({ ok: false, kind: "sync_in_progress" });
    expect([c.status, (await c.json()).error.code]).toEqual([409, "sync_in_progress"]);
    const d = await run({ ok: false, kind: "rate_limited", retryAfterS: 30 });
    expect([d.status, d.headers.get("Retry-After")]).toEqual([429, "30"]);
    expect((await d.json()).error.code).toBe("rate_limited");
  });

  it("invalid body or unknown mode -> 400 invalid_request", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    for (const b of [
      undefined,
      {},
      { mode: "later" },
      { mode: "auto", x: 1 },
      ["auto"],
      "auto",
      null,
    ]) {
      const r = await route.POST(post(b), none);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(svc.runMemberSync).not.toHaveBeenCalled();
  });

  it("no database -> 503 unavailable", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    getPool.mockImplementation(() => null);
    expect((await route.POST(post({ mode: "auto" }), none)).status).toBe(503);
    expect((await route.GET(get(), none)).status).toBe(503);
  });

  it("canary credential never appears in any response body or log", async () => {
    fakeAuth(["simap:manager"]);
    vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", CANARY);
    const bodies: string[] = [];
    for (const o of [
      { ok: true, value: { ran: true, state: STATE } },
      { ok: false, kind: "identity_unavailable" },
      { ok: false, kind: "rate_limited", retryAfterS: 5 },
    ]) {
      svc.runMemberSync.mockResolvedValueOnce(o);
      const r = await route.POST(post({ mode: "auto" }), none);
      bodies.push(await r.text(), JSON.stringify([...r.headers]));
    }
    bodies.push(await (await route.GET(get(), none)).text());
    expect(bodies.join("")).not.toContain(CANARY);
    expect(logs.join("")).not.toContain(CANARY);
  });
});
