import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getOwnLook = vi.fn();
const saveOwnLook = vi.fn();
const resetOwnLook = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/members/look", () => ({
  getOwnLook: (...a: unknown[]) => getOwnLook(...a),
  saveOwnLook: (...a: unknown[]) => saveOwnLook(...a),
  resetOwnLook: (...a: unknown[]) => resetOwnLook(...a),
}));

const { GET, PUT, DELETE } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const LOOK = { skin: U(1), hair: U(2), style: U(3), shirt: U(4), pants: U(5) };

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

const ctx = { params: Promise.resolve({}) };
const url = "http://x/api/me/look";
const authz = { authorization: "Bearer t" };
const get = () => GET(new Request(url, { headers: authz }), ctx);
const del = () => DELETE(new Request(url, { method: "DELETE", headers: authz }), ctx);
const put = (body: unknown, type = "application/json", headers: Record<string, string> = authz) =>
  PUT(
    new Request(url, {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": type, ...headers },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  for (const f of [getOwnLook, saveOwnLook, resetOwnLook]) f.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("/api/me/look", () => {
  it("no token -> 401 and the server fn is not called", async () => {
    globalThis.__simapAuth = undefined;
    const r = await PUT(
      new Request(url, {
        method: "PUT",
        body: JSON.stringify(LOOK),
        headers: { "content-type": "application/json" },
      }),
      ctx,
    );
    expect(r.status).toBe(401);
    expect((await GET(new Request(url), ctx)).status).toBe(401);
    expect((await DELETE(new Request(url, { method: "DELETE" }), ctx)).status).toBe(401);
    expect(saveOwnLook).not.toHaveBeenCalled();
    expect(getOwnLook).not.toHaveBeenCalled();
    expect(resetOwnLook).not.toHaveBeenCalled();
  });

  it("wrong content type / invalid JSON / body over 1024 bytes -> 400 invalid_request, saveOwnLook not called", async () => {
    const big = { ...LOOK, pad: "x".repeat(1100) };
    for (const r of [
      await put(LOOK, "text/plain"),
      await put("{nope"),
      await put(big),
      await put([1]),
    ]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(saveOwnLook).not.toHaveBeenCalled();
  });

  it("extra key, missing key, bad uuid -> 422 invalid_look, saveOwnLook not called", async () => {
    const { skin: _s, ...missing } = LOOK;
    for (const body of [{ ...LOOK, extra: U(9) }, missing, { ...LOOK, hair: "nope" }]) {
      const r = await put(body);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_look" } });
    }
    expect(saveOwnLook).not.toHaveBeenCalled();
  });

  it("saveOwnLook refusals pass through (422 not_allowed, 403 member_deactivated, 404 not_found); ok -> 200 {look}, no-store", async () => {
    for (const [status, code] of [
      [422, "not_allowed"],
      [422, "item_locked"],
      [403, "member_deactivated"],
      [404, "not_found"],
    ] as const) {
      saveOwnLook.mockResolvedValue({ ok: false, status, code });
      const r = await put(LOOK);
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
    saveOwnLook.mockResolvedValue({ ok: true, value: LOOK });
    const r = await put(LOOK);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ look: LOOK });
    const a = saveOwnLook.mock.calls.at(-1)!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2)).toEqual(["s1", LOOK]);
  });

  it("GET and DELETE call getOwnLook / resetOwnLook; no pool -> 503", async () => {
    getOwnLook.mockResolvedValue({ ok: true, value: LOOK });
    const g = await get();
    expect(g.status).toBe(200);
    expect(g.headers.get("cache-control")).toBe("no-store");
    expect(await g.json()).toEqual({ look: LOOK });
    resetOwnLook.mockResolvedValue({ ok: true, value: null });
    const d = await del();
    expect(await d.json()).toEqual({ look: null });
    expect(resetOwnLook.mock.calls[0]!.slice(2)).toEqual(["s1"]);
    getPool.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
    expect((await del()).status).toBe(503);
    expect((await put(LOOK)).status).toBe(503);
  });
});
