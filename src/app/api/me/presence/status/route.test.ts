import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const setPresenceStatus = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/presence/presence", () => ({
  setPresenceStatus: (...a: unknown[]) => setPresenceStatus(...a),
}));

const { PUT } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const DTO = { roomId: "r", seatId: "s", status: "busy" };
const authz = { authorization: "Bearer t" };
const ctx = { params: Promise.resolve({}) };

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
const send = (body?: unknown, headers: Record<string, string> = authz) =>
  PUT(
    new Request("http://x/api/me/presence/status", {
      method: "PUT",
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  setPresenceStatus.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("PUT /api/me/presence/status", () => {
  it("200 returns { presence } and calls setPresenceStatus with (scope, sub, status)", async () => {
    setPresenceStatus.mockResolvedValue({ ok: true, value: DTO });
    const r = await send({ status: "busy" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ presence: DTO });
    const a = setPresenceStatus.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2)).toEqual(["s1", "busy"]);
  });
  it("200 with in_call (service called with it)", async () => {
    setPresenceStatus.mockResolvedValue({ ok: true, value: { ...DTO, status: "in_call" } });
    expect((await send({ status: "in_call" })).status).toBe(200);
    expect(setPresenceStatus.mock.calls[0]!.slice(2)).toEqual(["s1", "in_call"]);
  });
  it("null clears (service called with null)", async () => {
    setPresenceStatus.mockResolvedValue({ ok: true, value: { ...DTO, status: null } });
    expect((await send({ status: null })).status).toBe(200);
    expect(setPresenceStatus.mock.calls[0]!.slice(2)).toEqual(["s1", null]);
  });
  it("unknown value -> 422 invalid_status, service not called", async () => {
    for (const v of ["Busy", "away", "meeting", "lunch", "focus", "in call", 1, {}]) {
      const r = await send({ status: v });
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_status" } });
    }
    expect(setPresenceStatus).not.toHaveBeenCalled();
  });
  it("bad body / not JSON -> 400 invalid_request; no pool -> 503", async () => {
    for (const b of ["{nope", {}, { status: "busy", x: 1 }, [1]]) {
      const r = await send(b);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    getPool.mockImplementation(() => null);
    expect((await send({ status: "busy" })).status).toBe(503);
    expect(setPresenceStatus).not.toHaveBeenCalled();
  });
  it("service 409 not_checked_in -> 409 not_checked_in", async () => {
    setPresenceStatus.mockResolvedValue({ ok: false, status: 409, code: "not_checked_in" });
    const r = await send({ status: "busy" });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "not_checked_in" } });
  });
  it("no bearer -> 401 from withAuth, body not read, service not called", async () => {
    globalThis.__simapAuth = undefined;
    const r = await send({ status: "busy" }, {});
    expect(r.status).toBe(401);
    expect(setPresenceStatus).not.toHaveBeenCalled();
  });
});
