import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const svc = { requestMemberRemoval: vi.fn(), markMemberRemoved: vi.fn() };
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/members/manage", () => ({
  requestMemberRemoval: (...a: unknown[]) => svc.requestMemberRemoval(...a),
  markMemberRemoved: (...a: unknown[]) => svc.markMemberRemoved(...a),
}));

const removal = await import("./[id]/removal/route");
const removed = await import("./[id]/removed/route");

const ISSUER = "https://api.mmlabs.online";
const ID = "33333333-3333-4333-8333-333333333333";
const idRoute = { params: Promise.resolve({ id: ID }) };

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
const req = (withAuth = true) =>
  new Request("http://x/api/members/" + ID, {
    method: "POST",
    headers: withAuth ? { authorization: "Bearer t" } : {},
  });
const DTO = { id: ID, displayName: "Nguyễn Thị Hạnh", removalPending: true };

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  for (const f of Object.values(svc)) f.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("member removal routes", () => {
  it("no Authorization -> 401 on both", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    expect((await removal.POST(req(false), idRoute)).status).toBe(401);
    expect((await removed.POST(req(false), idRoute)).status).toBe(401);
  });

  it("User and Manager get 403 forbidden on /removal and /removed; the service is never called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      for (const r of [await removal.POST(req(), idRoute), await removed.POST(req(), idRoute)]) {
        expect(r.status).toBe(403);
        expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      }
    }
    expect(svc.requestMemberRemoval).not.toHaveBeenCalled();
    expect(svc.markMemberRemoved).not.toHaveBeenCalled();
  });

  it("Admin passes the guard; /removal returns {sub, member}, /removed returns the DTO, both no-store", async () => {
    fakeAuth(["simap:admin"]);
    svc.requestMemberRemoval.mockResolvedValue({ ok: true, value: { sub: "u1", member: DTO } });
    svc.markMemberRemoved.mockResolvedValue({ ok: true, value: DTO });
    const a = await removal.POST(req(), idRoute);
    const b = await removed.POST(req(), idRoute);
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual({ sub: "u1", member: DTO });
    expect(await b.json()).toEqual(DTO);
    expect(a.headers.get("Cache-Control")).toBe("no-store");
    expect(b.headers.get("Cache-Control")).toBe("no-store");
    expect(svc.requestMemberRemoval.mock.calls[0]!.slice(2)).toEqual(["s1", ID]);
    expect(svc.markMemberRemoved.mock.calls[0]!.slice(2)).toEqual(["s1", ID]);
  });

  it("non-canonical id -> 404 without the service; no pool -> 503", async () => {
    fakeAuth(["simap:admin"]);
    const bad = { params: Promise.resolve({ id: "nope" }) };
    expect((await removal.POST(req(), bad)).status).toBe(404);
    expect((await removed.POST(req(), bad)).status).toBe(404);
    expect(svc.requestMemberRemoval).not.toHaveBeenCalled();
    getPool.mockImplementation(() => null);
    expect((await removal.POST(req(), idRoute)).status).toBe(503);
    expect((await removed.POST(req(), idRoute)).status).toBe(503);
  });

  it("route codes are only 401/403 from the wrapper and domain 404/409/503", async () => {
    fakeAuth(["simap:admin"]);
    svc.requestMemberRemoval.mockResolvedValue({
      ok: false,
      status: 409,
      code: "cannot_deactivate_self",
    });
    svc.markMemberRemoved.mockResolvedValue({
      ok: false,
      status: 409,
      code: "removal_not_requested",
    });
    const a = await removal.POST(req(), idRoute);
    const b = await removed.POST(req(), idRoute);
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await a.json()).toEqual({ error: { code: "cannot_deactivate_self" } });
    expect(await b.json()).toEqual({ error: { code: "removal_not_requested" } });
    svc.requestMemberRemoval.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await removal.POST(req(), idRoute)).status).toBe(404);
  });
});
