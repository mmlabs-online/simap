import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const listRoomPositions = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/positions/positions", () => ({
  listRoomPositions: (...a: unknown[]) => listRoomPositions(...a),
}));

const { GET } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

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

const get = (id: string) =>
  GET(
    new Request(`http://x/api/rooms/${id}/positions`, { headers: { authorization: "Bearer t" } }),
    { params: Promise.resolve({ id }) },
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  listRoomPositions.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/rooms/[id]/positions", () => {
  it("a non-uuid id is 404 without a service call", async () => {
    expect((await get("nope")).status).toBe(404);
    expect(listRoomPositions).not.toHaveBeenCalled();
  });

  it("200 no-store with the body; scoped by the token org", async () => {
    const body = {
      roomId: ID,
      workDate: "2026-12-01",
      layoutVersion: 1,
      positions: [{ memberId: "m1", x: 1, y: 2, sit: false }],
    };
    listRoomPositions.mockResolvedValue({ ok: true, value: body });
    const r = await get(ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(body);
    const a = listRoomPositions.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 5)).toEqual(["s1", "user", ID]);
  });

  it("404 passes through; 503 without a pool", async () => {
    listRoomPositions.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await get(ID)).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
  });
});
