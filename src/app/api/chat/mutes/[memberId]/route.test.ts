import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const endMute = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/mute-vote", () => ({ endMute: (...a: unknown[]) => endMute(...a) }));

const { DELETE } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

const signIn = (role: string) => {
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: [role] },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};
beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  endMute.mockReset();
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  signIn("simap:admin");
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const end = (memberId = ID) =>
  DELETE(
    new Request("http://x/api", { method: "DELETE", headers: { authorization: "Bearer t" } }),
    { params: Promise.resolve({ memberId }) },
  );

describe("end mute route", () => {
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await end()).status).toBe(401);
    expect(endMute).not.toHaveBeenCalled();
  });

  it.each(["simap:user", "simap:manager"])(
    "403 forbidden for %s, service not called",
    async (r) => {
      signIn(r);
      const res = await end();
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: { code: "forbidden" } });
      expect(endMute).not.toHaveBeenCalled();
    },
  );

  it("404 for a bad id, 503 without a pool", async () => {
    expect((await end("nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await end()).status).toBe(503);
    expect(endMute).not.toHaveBeenCalled();
  });

  it("200 {ended}, no-store, service called with the verified sub", async () => {
    endMute.mockResolvedValue({ ok: true, value: { ended: true } });
    const res = await end();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ended: true });
    expect(endMute.mock.calls[0]!.slice(2)).toEqual(["s1", ID]);
  });

  it("maps the service's refusal", async () => {
    endMute.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    const res = await end();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found" } });
  });
});
