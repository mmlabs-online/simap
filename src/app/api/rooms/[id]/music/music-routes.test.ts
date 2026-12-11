import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const controlJukebox = vi.fn();
const readMusic = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/music/playback", () => ({
  controlJukebox: (...a: unknown[]) => controlJukebox(...a),
  readMusic: (...a: unknown[]) => readMusic(...a),
}));

const routes = {
  play: (await import("./play/route")).POST,
  pause: (await import("./pause/route")).POST,
  skip: (await import("./skip/route")).POST,
  pick: (await import("./pick/route")).POST,
};
const { GET } = await import("./route");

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

const bodies = {
  play: undefined,
  pause: undefined,
  skip: { trackId: T1 },
  pick: { currentTrackId: null, trackId: T2 },
} as const;
type Name = keyof typeof routes;

const post = (name: Name, id: string, body: unknown = bodies[name]) =>
  routes[name](
    new Request(`http://x/api/rooms/${id}/music/${name}`, {
      method: "POST",
      headers: { authorization: "Bearer t", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const get = (id: string) =>
  GET(new Request(`http://x/api/rooms/${id}/music`, { headers: { authorization: "Bearer t" } }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  controlJukebox.mockReset();
  readMusic.mockReset();
  fakeAuth(["simap:admin"]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const names = Object.keys(routes) as Name[];

describe.each(names)("POST music/%s", (name) => {
  it("User and Manager get 422 not_allowed with no service call", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await post(name, ID);
      expect(r.status).toBe(422);
      expect((await r.json()).error.code).toBe("not_allowed");
    }
    expect(controlJukebox).not.toHaveBeenCalled();
  });

  it("a non-uuid id is 404; no pool is 503", async () => {
    expect((await post(name, "nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await post(name, ID)).status).toBe(503);
    expect(controlJukebox).not.toHaveBeenCalled();
  });

  it("Admin reaches the service with the token org; 200 is no-store", async () => {
    controlJukebox.mockResolvedValue({ ok: true, value: { roomId: ID } });
    const r = await post(name, ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const [, scope, room, control] = controlJukebox.mock.calls[0]!;
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(room).toBe(ID);
    expect((control as { kind: string }).kind).toBe(name);
  });

  it("the D86 super-admin reaches the service", async () => {
    fakeAuth([], true);
    controlJukebox.mockResolvedValue({ ok: true, value: { roomId: ID } });
    expect((await post(name, ID)).status).toBe(200);
  });

  it("service refusals pass through", async () => {
    for (const [status, code] of [
      [409, "no_jukebox"],
      [409, "playlist_empty"],
      [422, "room_disabled"],
      [404, "not_found"],
    ] as const) {
      controlJukebox.mockResolvedValue({ ok: false, status, code });
      const r = await post(name, ID);
      expect(r.status).toBe(status);
      expect((await r.json()).error.code).toBe(code);
    }
  });
});

describe("bad bodies", () => {
  it("skip and pick give 400 with no service call", async () => {
    for (const [name, body] of [
      ["skip", {}],
      ["skip", { trackId: "x" }],
      ["pick", { trackId: T1 }],
      ["pick", { currentTrackId: "x", trackId: T1 }],
    ] as const) {
      expect((await post(name, ID, body)).status).toBe(400);
    }
    expect(controlJukebox).not.toHaveBeenCalled();
  });
});

describe("GET /api/rooms/[id]/music", () => {
  it("a User gets 200 from the service, no-store, scoped by the token org", async () => {
    fakeAuth(["simap:user"]);
    readMusic.mockResolvedValue({ ok: true, value: { roomId: ID } });
    const r = await get(ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(readMusic.mock.calls[0]![1]).toMatchObject({ orgId: "o1" });
    expect(readMusic.mock.calls[0]![2]).toBe("user");
  });
  it("non-uuid is 404; no pool is 503; a refusal passes through", async () => {
    expect((await get("nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
    getPool.mockImplementation(() => ({}));
    readMusic.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await get(ID)).status).toBe(404);
  });
});
