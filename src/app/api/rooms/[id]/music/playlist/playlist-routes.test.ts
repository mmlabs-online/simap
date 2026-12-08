import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const editPlaylist = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/music/playlist", () => ({
  editPlaylist: (...a: unknown[]) => editPlaylist(...a),
}));

const addRoute = (await import("./route")).POST;
const removeRoute = (await import("./[trackId]/route")).DELETE;
const orderRoute = (await import("./order/route")).PUT;

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const T1 = "6b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const T2 = "7b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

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

type Name = "add" | "remove" | "order";
const call = (
  name: Name,
  id: string,
  o: { trackId?: string; raw?: string; body?: unknown } = {},
) => {
  const headers = { authorization: "Bearer t", "content-type": "application/json" };
  const base = `http://x/api/rooms/${id}/music/playlist`;
  const trackId = o.trackId ?? T1;
  if (name === "add") {
    const body = o.raw ?? JSON.stringify(o.body ?? { trackId: T1 });
    return addRoute(new Request(base, { method: "POST", headers, body }), {
      params: Promise.resolve({ id }),
    });
  }
  if (name === "order") {
    const body = o.raw ?? JSON.stringify(o.body ?? { trackIds: [T2, T1] });
    return orderRoute(new Request(`${base}/order`, { method: "PUT", headers, body }), {
      params: Promise.resolve({ id }),
    });
  }
  return removeRoute(new Request(`${base}/${trackId}`, { method: "DELETE", headers }), {
    params: Promise.resolve({ id, trackId }),
  });
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  editPlaylist.mockReset();
  fakeAuth(["simap:admin"]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const names: Name[] = ["add", "remove", "order"];
const edits = {
  add: { kind: "add", trackId: T1 },
  remove: { kind: "remove", trackId: T1 },
  order: { kind: "reorder", trackIds: [T2, T1] },
} as const;

describe.each(names)("playlist %s", (name) => {
  it("User and Manager get 422 not_allowed before the room id, pool and service", async () => {
    getPool.mockImplementation(() => null);
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await call(name, "nope");
      expect(r.status).toBe(422);
      expect((await r.json()).error.code).toBe("not_allowed");
    }
    expect(editPlaylist).not.toHaveBeenCalled();
  });

  it("a non-uuid room id is 404; no pool is 503", async () => {
    expect((await call(name, "nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await call(name, ID)).status).toBe(503);
    expect(editPlaylist).not.toHaveBeenCalled();
  });

  it("Admin reaches the service with the token scope and sub; 200 is no-store", async () => {
    editPlaylist.mockResolvedValue({ ok: true, value: { roomId: ID } });
    const r = await call(name, ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const [, scope, sub, room, edit] = editPlaylist.mock.calls[0]!;
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(sub).toBe("s1");
    expect(room).toBe(ID);
    expect(edit).toEqual(edits[name]);
  });

  it("the D86 super-admin reaches the service", async () => {
    fakeAuth([], true);
    editPlaylist.mockResolvedValue({ ok: true, value: { roomId: ID } });
    expect((await call(name, ID)).status).toBe(200);
  });

  it("service refusals pass through", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "no_jukebox"],
      [422, "track_hidden"],
      [409, "playlist_full"],
      [409, "playlist_changed"],
    ] as const) {
      editPlaylist.mockResolvedValue({ ok: false, status, code });
      const r = await call(name, ID);
      expect(r.status).toBe(status);
      expect((await r.json()).error.code).toBe(code);
    }
  });
});

describe("bad input", () => {
  it("DELETE with a malformed trackId is 404", async () => {
    expect((await call("remove", ID, { trackId: "nope" })).status).toBe(404);
    expect(editPlaylist).not.toHaveBeenCalled();
  });

  it("POST and PUT with bad JSON or a bad body give 400 with no service call", async () => {
    for (const name of ["add", "order"] as const) {
      expect((await call(name, ID, { raw: "{" })).status).toBe(400);
      expect((await call(name, ID, { body: { nope: 1 } })).status).toBe(400);
    }
    expect((await call("order", ID, { body: { trackIds: [T1, T1] } })).status).toBe(400);
    expect(editPlaylist).not.toHaveBeenCalled();
  });
});
