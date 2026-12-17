import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const moveRoom = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/presence/presence", () => ({ moveRoom: (...a: unknown[]) => moveRoom(...a) }));

const { PUT } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const DTO = {
  roomId: ID,
  roomCode: "LA",
  seatId: null,
  seatCode: null,
  checkedInAt: "2026-11-26T01:00:00.000000Z",
  source: "self",
};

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
const send = (body?: unknown, headers: Record<string, string> = { authorization: "Bearer t" }) =>
  PUT(
    new Request("http://x/api/me/presence/room", {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  moveRoom.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("PUT /api/me/presence/room", () => {
  it("401 without a token and the service is not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await send({ roomId: ID }, {})).status).toBe(401);
    expect(moveRoom).not.toHaveBeenCalled();
  });

  it("400 on bad JSON, an extra key or a bad uuid, service not called", async () => {
    for (const b of ["{nope", { roomId: ID, x: 1 }, { roomId: "nope" }, {}]) {
      const r = await send(b);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(moveRoom).not.toHaveBeenCalled();
  });

  it("200 answers {presence} with no-store and passes scope, sub and access", async () => {
    moveRoom.mockResolvedValue({ ok: true, value: DTO });
    const r = await send({ roomId: ID });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ presence: DTO });
    const a = moveRoom.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 4)).toEqual(["s1", ID]);
    expect(a[5]).toBe("member");
  });

  it("409 already_checked_in carries the room code", async () => {
    moveRoom.mockResolvedValue({
      ok: false,
      status: 409,
      code: "already_checked_in",
      room: "C302",
    });
    const r = await send({ roomId: ID });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "already_checked_in", room: "C302" } });
  });

  it("other refusals pass through", async () => {
    for (const [status, code] of [
      [409, "not_checked_in"],
      [409, "lobby_no_space"],
      [422, "room_disabled"],
      [422, "no_seat_in_room"],
      [422, "not_allowed"],
      [404, "not_found"],
    ] as const) {
      moveRoom.mockResolvedValue({ ok: false, status, code });
      const r = await send({ roomId: ID });
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await send({ roomId: ID })).status).toBe(503);
  });
});
