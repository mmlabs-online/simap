import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const addToLounge = vi.fn();
const removeFromLounge = vi.fn();
const skipLoungeItem = vi.fn();
const readMusic = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/music/lounge", () => ({
  addToLounge: (...a: unknown[]) => addToLounge(...a),
  removeFromLounge: (...a: unknown[]) => removeFromLounge(...a),
  skipLoungeItem: (...a: unknown[]) => skipLoungeItem(...a),
}));
vi.mock("@/server/music/playback", () => ({ readMusic: (...a: unknown[]) => readMusic(...a) }));

const addRoute = (await import("./route")).POST;
const removeRoute = (await import("./[itemId]/route")).DELETE;
const skipRoute = (await import("./[itemId]/skip/route")).POST;

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const T1 = "6b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const ITEM = "7b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

const SA_KEY = "simap:super-admin";
const fakeAuth = (orgRoles: string[], superAdmin = false) => {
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
  } as never;
};

const headers = { authorization: "Bearer t", "content-type": "application/json" };
const add = (id: string, o: { raw?: string; body?: unknown } = {}) =>
  addRoute(
    new Request(`http://x/api/rooms/${id}/music/queue`, {
      method: "POST",
      headers,
      body: o.raw ?? JSON.stringify(o.body ?? { trackId: T1 }),
    }),
    { params: Promise.resolve({ id }) },
  );
const remove = (id: string, itemId = ITEM) =>
  removeRoute(
    new Request(`http://x/api/rooms/${id}/music/queue/${itemId}`, { method: "DELETE", headers }),
    {
      params: Promise.resolve({ id, itemId }),
    },
  );

const skip = (id: string, itemId = ITEM, o: { raw?: string; body?: unknown } = {}) =>
  skipRoute(
    new Request(`http://x/api/rooms/${id}/music/queue/${itemId}/skip`, {
      method: "POST",
      headers,
      body: o.raw ?? JSON.stringify(o.body ?? {}),
    }),
    { params: Promise.resolve({ id, itemId }) },
  );

beforeEach(() => {
  skipLoungeItem.mockReset();
  getPool.mockImplementation(() => ({}));
  addToLounge.mockReset();
  removeFromLounge.mockReset();
  readMusic.mockReset();
  fakeAuth(["simap:user"]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("POST queue", () => {
  it("no auth is 401 from the wrapper with no service call", async () => {
    (globalThis.__simapAuth as any).deps.verifier.verify = async () => ({ ok: false });
    const r = await addRoute(
      new Request("http://x/api/rooms/x/music/queue", { method: "POST", body: "{}" }),
      { params: Promise.resolve({ id: ID }) },
    );
    expect(r.status).toBe(401);
    expect(addToLounge).not.toHaveBeenCalled();
  });

  it("a non-uuid room is 404, bad body or JSON is 400, no pool is 503", async () => {
    expect((await add("nope")).status).toBe(404);
    expect((await add(ID, { raw: "{" })).status).toBe(400);
    expect((await add(ID, { body: { nope: 1 } })).status).toBe(400);
    expect((await add(ID, { body: { trackId: "nope" } })).status).toBe(400);
    getPool.mockImplementation(() => null);
    expect((await add(ID)).status).toBe(503);
    expect(addToLounge).not.toHaveBeenCalled();
  });

  it("every tier reaches the service with the token scope, sub, access and tier; 200 is no-store", async () => {
    addToLounge.mockResolvedValue({ ok: true, value: { roomId: ID } });
    for (const [role, tier] of [
      ["simap:user", "user"],
      ["simap:manager", "manager"],
      ["simap:admin", "admin"],
    ] as const) {
      fakeAuth([role]);
      const r = await add(ID);
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const [, scope, sub, access, t, room, track] = addToLounge.mock.calls.at(-1)!;
      expect(scope).toMatchObject({ orgId: "o1" });
      expect([sub, access, t, room, track]).toEqual(["s1", "member", tier, ID, T1]);
    }
  });

  it("passes { requestId, expectedPrice } to the service; both null when absent", async () => {
    addToLounge.mockResolvedValue({ ok: true, value: { roomId: ID } });
    await add(ID);
    expect(addToLounge.mock.calls.at(-1)![7]).toEqual({ requestId: null, expectedPrice: null });
    await add(ID, { body: { trackId: T1, requestId: ITEM, expectedPrice: 1 } });
    expect(addToLounge.mock.calls.at(-1)![7]).toEqual({ requestId: ITEM, expectedPrice: 1 });
  });

  it("bad requestId or expectedPrice is 400 with no service call", async () => {
    for (const extra of [{ requestId: "nope" }, { expectedPrice: -1 }, { expectedPrice: 1001 }]) {
      expect((await add(ID, { body: { trackId: T1, ...extra } })).status).toBe(400);
    }
    expect(addToLounge).not.toHaveBeenCalled();
  });

  it("the D86 super-admin reaches the service with access super_admin", async () => {
    fakeAuth([], true);
    addToLounge.mockResolvedValue({ ok: true, value: { roomId: ID } });
    expect((await add(ID)).status).toBe(200);
    expect(addToLounge.mock.calls[0]![3]).toBe("super_admin");
  });

  it("service refusals pass through", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "not_a_lounge"],
      [409, "not_checked_in"],
      [422, "not_checked_in_here"],
      [422, "not_allowed"],
      [422, "track_hidden"],
      [409, "already_queued"],
      [409, "queue_limit"],
      [409, "queue_full"],
      [409, "price_changed"],
      [422, "not_enough_points"],
    ] as const) {
      addToLounge.mockResolvedValue({ ok: false, status, code });
      const r = await add(ID);
      expect(r.status).toBe(status);
      expect((await r.json()).error.code).toBe(code);
    }
  });
});

describe("DELETE queue item", () => {
  it("User and Manager get 422 not_allowed with no service call and no DB access", async () => {
    getPool.mockImplementation(() => {
      throw new Error("pool touched");
    });
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await remove("nope");
      expect(r.status).toBe(422);
      expect((await r.json()).error.code).toBe("not_allowed");
    }
    expect(removeFromLounge).not.toHaveBeenCalled();
  });

  it("a non-uuid room or item is 404; no pool is 503", async () => {
    fakeAuth(["simap:admin"]);
    expect((await remove("nope")).status).toBe(404);
    expect((await remove(ID, "nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await remove(ID)).status).toBe(503);
    expect(removeFromLounge).not.toHaveBeenCalled();
  });

  it("Admin and the D86 super-admin reach the service; 200 is no-store", async () => {
    removeFromLounge.mockResolvedValue({ ok: true, value: { roomId: ID } });
    fakeAuth(["simap:admin"]);
    const r = await remove(ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const [, scope, room, item] = removeFromLounge.mock.calls[0]!;
    expect(scope).toMatchObject({ orgId: "o1" });
    expect([room, item]).toEqual([ID, ITEM]);
    fakeAuth([], true);
    expect((await remove(ID)).status).toBe(200);
    expect(removeFromLounge).toHaveBeenCalledTimes(2);
  });

  it("a room that is no longer a lounge answers with its current music state", async () => {
    fakeAuth(["simap:admin"]);
    removeFromLounge.mockResolvedValue({ ok: true, value: null });
    readMusic.mockResolvedValue({ ok: true, value: { roomId: ID, source: "jukebox" } });
    const r = await remove(ID);
    expect(r.status).toBe(200);
    expect((await r.json()).source).toBe("jukebox");
  });

  it("service refusal 404 passes through", async () => {
    fakeAuth(["simap:admin"]);
    removeFromLounge.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await remove(ID)).status).toBe(404);
  });
});

describe("POST skip", () => {
  it("no auth is 401 from the wrapper with no service call", async () => {
    (globalThis.__simapAuth as any).deps.verifier.verify = async () => ({ ok: false });
    const r = await skipRoute(
      new Request("http://x/api/rooms/x/music/queue/y/skip", { method: "POST", body: "{}" }),
      { params: Promise.resolve({ id: ID, itemId: ITEM }) },
    );
    expect(r.status).toBe(401);
    expect(skipLoungeItem).not.toHaveBeenCalled();
  });

  it("a non-uuid room or item is 404, bad JSON or body is 400, no pool is 503, all with no service call", async () => {
    expect((await skip("nope")).status).toBe(404);
    expect((await skip(ID, "nope")).status).toBe(404);
    expect((await skip(ID, ITEM, { raw: "{" })).status).toBe(400);
    expect((await skip(ID, ITEM, { body: { expectedPrice: -1 } })).status).toBe(400);
    expect((await skip(ID, ITEM, { body: { nope: 1 } })).status).toBe(400);
    getPool.mockImplementation(() => null);
    expect((await skip(ID)).status).toBe(503);
    expect(skipLoungeItem).not.toHaveBeenCalled();
  });

  it("every tier and the D86 super-admin reach the service with scope, sub, access, tier, room, item and { expectedPrice }; 200 is no-store", async () => {
    skipLoungeItem.mockResolvedValue({ ok: true, value: { roomId: ID, skipped: true } });
    for (const [role, tier] of [
      ["simap:user", "user"],
      ["simap:manager", "manager"],
      ["simap:admin", "admin"],
    ] as const) {
      fakeAuth([role]);
      const r = await skip(ID, ITEM, { body: { expectedPrice: 2 } });
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const [, scope, sub, access, t, room, item, opts] = skipLoungeItem.mock.calls.at(-1)!;
      expect(scope).toMatchObject({ orgId: "o1" });
      expect([sub, access, t, room, item, opts]).toEqual([
        "s1",
        "member",
        tier,
        ID,
        ITEM,
        { expectedPrice: 2 },
      ]);
    }
    await skip(ID);
    expect(skipLoungeItem.mock.calls.at(-1)![7]).toEqual({ expectedPrice: null });
    fakeAuth([], true);
    expect((await skip(ID)).status).toBe(200);
    expect(skipLoungeItem.mock.calls.at(-1)![3]).toBe("super_admin");
  });

  it("service refusals pass through", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "not_a_lounge"],
      [409, "not_checked_in"],
      [422, "not_checked_in_here"],
      [422, "not_allowed"],
      [409, "price_changed"],
      [422, "not_enough_points"],
    ] as const) {
      skipLoungeItem.mockResolvedValue({ ok: false, status, code });
      const r = await skip(ID);
      expect(r.status).toBe(status);
      expect((await r.json()).error.code).toBe(code);
    }
  });
});
