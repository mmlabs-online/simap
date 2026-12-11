import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as impactGET } from "./[id]/delete-impact/route";
import { POST as disablePOST } from "./[id]/disable/route";
import { GET as disableImpactGET } from "./[id]/disable-impact/route";
import { POST as enablePOST } from "./[id]/enable/route";
import { DELETE, PATCH } from "./[id]/route";
import { GET, POST } from "./route";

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

const json = (method: string, body: unknown = {}) =>
  new Request("http://x/api/rooms", {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", authorization: "Bearer t" },
  });
const plain = (method: string, url = "http://x/api/rooms/" + ID) =>
  new Request(url, { method, headers: { authorization: "Bearer t" } });

afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("rooms routes: authentication", () => {
  it("no Authorization -> 401 on every handler", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const bare = (m: string) => new Request("http://x/api/rooms", { method: m });
    const rs = [
      await GET(bare("GET"), { params: Promise.resolve({}) }),
      await POST(bare("POST"), { params: Promise.resolve({}) }),
      await PATCH(bare("PATCH"), idRoute),
      await DELETE(bare("DELETE"), idRoute),
      await impactGET(bare("GET"), idRoute),
    ];
    expect(rs.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  });
});

describe("rooms routes: permissions (AC4, API)", () => {
  it("User gets 403 and Manager 422 not_allowed on PATCH, with no database access", async () => {
    vi.stubEnv("DATABASE_URL", "");
    fakeAuth(["simap:user"]);
    const u = await PATCH(json("PATCH", { musicLounge: true }), idRoute);
    expect(u.status).toBe(403);
    expect(await u.json()).toEqual({ error: { code: "forbidden" } });
    fakeAuth(["simap:manager"]);
    const m = await PATCH(json("PATCH", { name: "n" }), idRoute);
    expect(m.status).toBe(422);
    expect(await m.json()).toEqual({ error: { code: "not_allowed" } });
  });

  it("User and Manager get 403 forbidden on POST, DELETE and delete-impact", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const rs = [
        await POST(json("POST", { code: "A", name: "n" }), { params: Promise.resolve({}) }),
        await DELETE(plain("DELETE"), idRoute),
        await impactGET(plain("GET"), idRoute),
      ];
      for (const r of rs) {
        expect(r.status).toBe(403);
        expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      }
    }
  });

  it("User passes the GET gate (503 unavailable with DATABASE_URL unset)", async () => {
    fakeAuth(["simap:user"]);
    vi.stubEnv("DATABASE_URL", "");
    const r = await GET(plain("GET", "http://x/api/rooms"), { params: Promise.resolve({}) });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });
});

describe("rooms routes: input", () => {
  it("non-UUID id -> 404 not_found without touching the DB (admin)", async () => {
    fakeAuth(["simap:admin"]);
    const bad = { params: Promise.resolve({ id: "not-a-uuid" }) };
    for (const r of [
      await PATCH(json("PATCH", { name: "n" }), bad),
      await DELETE(plain("DELETE"), bad),
      await impactGET(plain("GET"), bad),
    ]) {
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: { code: "not_found" } });
    }
  });

  it("admin with no database -> 503 unavailable", async () => {
    fakeAuth(["simap:admin"]);
    vi.stubEnv("DATABASE_URL", "");
    const r = await POST(json("POST", { code: "A", name: "n" }), { params: Promise.resolve({}) });
    expect(r.status).toBe(503);
  });
});

describe("rooms routes: disable, enable, disable-impact (ROO-03)", () => {
  const handlers = () => [
    (b: string) => disablePOST(plain("POST", b), idRoute),
    (b: string) => enablePOST(plain("POST", b), idRoute),
    (b: string) => disableImpactGET(plain("GET", b), idRoute),
  ];

  it("no Authorization -> 401", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const rs = [
      await disablePOST(new Request("http://x/", { method: "POST" }), idRoute),
      await enablePOST(new Request("http://x/", { method: "POST" }), idRoute),
      await disableImpactGET(new Request("http://x/"), idRoute),
    ];
    expect(rs.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  it("User 403, Manager 422 not_allowed with no database access", async () => {
    fakeAuth(["simap:user"]);
    for (const h of handlers()) expect((await h("http://x/")).status).toBe(403);
    fakeAuth(["simap:manager"]);
    vi.stubEnv("DATABASE_URL", "");
    for (const h of handlers()) {
      const r = await h("http://x/");
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
    }
  });

  it("Admin passes the gate: 503 without a database, 404 for a non-UUID id", async () => {
    fakeAuth(["simap:admin"]);
    vi.stubEnv("DATABASE_URL", "");
    for (const h of handlers()) expect((await h("http://x/")).status).toBe(503);
    const bad = { params: Promise.resolve({ id: "not-a-uuid" }) };
    for (const r of [
      await disablePOST(plain("POST"), bad),
      await enablePOST(plain("POST"), bad),
      await disableImpactGET(plain("GET"), bad),
    ]) {
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: { code: "not_found" } });
    }
  });
});
