import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = { deactivateMember: vi.fn(), reactivateMember: vi.fn() };
const read = vi.fn();
vi.mock("@/server/db/pool", () => ({
  getPool: () => ({
    query: async () => ({ rows: [{ sub: "22222222-2222-4222-8222-222222222222" }] }),
  }),
}));
vi.mock("@/server/members/manage", () => ({
  deactivateMember: (...a: unknown[]) => svc.deactivateMember(...a),
  reactivateMember: (...a: unknown[]) => svc.reactivateMember(...a),
}));
vi.mock("@/server/identity/org-members", () => ({
  readAllOrgMembers: (...a: unknown[]) => read(...a),
}));

const deactivate = await import("./[id]/deactivate/route");
const reactivate = await import("./[id]/reactivate/route");

const ISSUER = "https://api.mmlabs.online";
const ID = "33333333-3333-4333-8333-333333333333";
const TARGET = "22222222-2222-4222-8222-222222222222";
const idRoute = { params: Promise.resolve({ id: ID }) };
const ORG = "44444444-4444-4444-8444-444444444444";

const fakeAuth = (orgRoles: string[]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  vi.stubEnv("MMLABS_ORG_MEMBERS_CREDENTIAL", `mmak_${"a".repeat(16)}_${"B".repeat(43)}`);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: ORG, orgRoles },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};
const req = () =>
  new Request("http://x/api/members/" + ID, {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    body: JSON.stringify({ release: false }),
  });
const upstream = (tier: string | null) => ({
  ok: true,
  members: [{ sub: TARGET, email: "t@example.com", displayName: "T", status: "active", tier }],
});
const routes = [
  ["deactivate", deactivate, svc.deactivateMember],
  ["reactivate", reactivate, svc.reactivateMember],
] as const;

beforeEach(() => {
  svc.deactivateMember.mockReset().mockResolvedValue({ ok: true, value: { id: ID } });
  svc.reactivateMember.mockReset().mockResolvedValue({ ok: true, value: { id: ID } });
  read.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe.each(routes)("%s route and Admin targets (D122)", (_name, route, fn) => {
  it("Manager on an Admin target -> 409 not_allowed, nothing written", async () => {
    fakeAuth(["simap:manager"]);
    read.mockResolvedValue(upstream("admin"));
    const r = await route.POST(req(), idRoute);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
    expect(fn).not.toHaveBeenCalled();
  });

  it("Admin on an Admin target -> 200 with no Identity read", async () => {
    fakeAuth(["simap:admin"]);
    const r = await route.POST(req(), idRoute);
    expect(r.status).toBe(200);
    expect(read).not.toHaveBeenCalled();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("Manager on a User target -> 200", async () => {
    fakeAuth(["simap:manager"]);
    read.mockResolvedValue(upstream("user"));
    const r = await route.POST(req(), idRoute);
    expect(r.status).toBe(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
