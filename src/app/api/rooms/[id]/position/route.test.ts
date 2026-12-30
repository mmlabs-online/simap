import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const setOwnPosition = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/positions/positions", () => ({
  setOwnPosition: (...a: unknown[]) => setOwnPosition(...a),
}));

const { POST } = await import("./route");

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

const post = (id: string, body: unknown, raw = false) =>
  POST(
    new Request(`http://x/api/rooms/${id}/position`, {
      method: "POST",
      headers: { authorization: "Bearer t", "content-type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const OK = { ok: true, value: { position: { x: 1, y: 2, sit: false }, layoutVersion: 3 } };

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  setOwnPosition.mockReset();
  setOwnPosition.mockResolvedValue(OK);
  globalThis.__simapPositions = undefined;
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
  globalThis.__simapPositions = undefined;
});

describe("POST /api/rooms/[id]/position", () => {
  it("SIM-298: anySpot reaches the service", async () => {
    expect((await post(ID, { x: 1, y: 2, sit: true, anySpot: true })).status).toBe(200);
    expect(setOwnPosition.mock.calls[0]?.[6]).toEqual({
      kind: "move",
      x: 1,
      y: 2,
      sit: true,
      anySpot: true,
    });
  });
  it("a non-uuid id is 404 without a service call", async () => {
    expect((await post("nope", { x: 1, y: 1 })).status).toBe(404);
    expect(setOwnPosition).not.toHaveBeenCalled();
  });

  it("malformed JSON and bad bodies are 400", async () => {
    expect((await post(ID, "{", true)).status).toBe(400);
    expect((await post(ID, { x: 1.5, y: 1 })).status).toBe(400);
    expect((await post(ID, { x: 1, y: 1, memberId: "m" })).status).toBe(400);
    expect(setOwnPosition).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post(ID, { x: 1, y: 1 })).status).toBe(503);
  });

  it("200 no-store; the service gets the token org, sub, access and tier", async () => {
    const r = await post(ID, { x: 1, y: 2 });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(OK.value);
    const a = setOwnPosition.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, { kind: "move", x: 1, y: 2 }]);
  });

  it("maps service refusals to 409/422, never 401/403", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "not_checked_in"],
      [422, "not_checked_in_here"],
      [422, "position_invalid"],
      [409, "spot_taken"],
      [409, "not_your_chair"],
    ] as const) {
      globalThis.__simapPositions = undefined;
      setOwnPosition.mockResolvedValueOnce({ ok: false, status, code });
      const r = await post(ID, { x: 1, y: 1 });
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("the 6th write within 1 s is 429 too_many_moves with Retry-After; the service is not called", async () => {
    for (let i = 0; i < 5; i++) expect((await post(ID, { x: 1, y: 1 })).status).toBe(200);
    const r = await post(ID, { x: 1, y: 1 });
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("too_many_moves");
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(setOwnPosition).toHaveBeenCalledTimes(5);
  });
});
