import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getOrCreateMember = vi.fn();
const setOwnDisplayName = vi.fn();
const getMember = vi.fn();
const stampTier = vi.fn();
const getOrgSettings = vi.fn();
const readCurrentAnnouncement = vi.fn();
vi.mock("@/server/announcements/announcements", () => ({
  readCurrentAnnouncement: (...a: unknown[]) => readCurrentAnnouncement(...a),
}));
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/members/members", () => ({
  getMember: (...a: unknown[]) => getMember(...a),
  getOrCreateMember: (...a: unknown[]) => getOrCreateMember(...a),
  setOwnDisplayName: (...a: unknown[]) => setOwnDisplayName(...a),
  stampTier: (...a: unknown[]) => stampTier(...a),
}));

vi.mock("@/server/org-settings/org-settings", () => ({
  getOrgSettings: (...a: unknown[]) => getOrgSettings(...a),
}));

const { GET, PATCH } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const MEMBER = { id: "m1", displayName: "a", status: "active", needsProfile: true };

const SA_KEY = "simap:super-admin";
const fakeAuth = (
  orgRoles: string[] = ["simap:user"],
  superAdmin = false,
  gate: "active" | "maintenance" = "active",
) => {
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
      memberGate: async () => gate,
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const get = () =>
  GET(new Request("http://x/api/me", { headers: { authorization: "Bearer t" } }), ctx);
const patch = (body: unknown, type = "application/json") =>
  PATCH(
    new Request("http://x/api/me", {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "content-type": type, authorization: "Bearer t" },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  getOrCreateMember.mockReset();
  setOwnDisplayName.mockReset();
  getMember.mockReset();
  stampTier.mockReset();
  stampTier.mockResolvedValue(undefined);
  getOrgSettings.mockReset();
  getOrgSettings.mockResolvedValue({ season: null, effects: [] });
  readCurrentAnnouncement.mockReset();
  readCurrentAnnouncement.mockResolvedValue(null);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/me wiring", () => {
  it("no MM_IDENTITY_ISSUER -> 503 unavailable (fails closed, lazy config)", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await get();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });

  it("GET returns {sub,email,org,tier,member}", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({
      sub: "s1",
      email: "a@example.com",
      org: "o1",
      tier: "user",
      access: "member",
      member: MEMBER,
      season: null,
      effects: [],
      announcement: null,
    });
    expect(getOrCreateMember.mock.calls[0]![2]).toEqual({ sub: "s1", email: "a@example.com" });
  });

  it("member GET stamps ctx.tier after getOrCreateMember (pool, scope, sub, tier)", async () => {
    fakeAuth(["simap:manager"]);
    const pool = {};
    getPool.mockImplementation(() => pool);
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    expect((await get()).status).toBe(200);
    expect(stampTier).toHaveBeenCalledTimes(1);
    const a = stampTier.mock.calls[0]!;
    expect(a[0]).toBe(pool);
    expect(a[2]).toBe("s1");
    expect(a[3]).toBe("manager");
  });

  it("super_admin GET never stamps; a refusal never stamps", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(null);
    expect((await get()).status).toBe(200);
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: false, status: 403, code: "forbidden" });
    expect((await get()).status).toBe(403);
    expect(stampTier).not.toHaveBeenCalled();
  });

  it("stampTier rejects -> still 200 with the same body; one log line with event only", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    stampTier.mockRejectedValue(new Error("boom a@example.com"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await get();
    expect(r.status).toBe(200);
    expect((await r.json()).member).toEqual(MEMBER);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: "member_tier_stamp_failed" }));
    log.mockRestore();
  });

  it("GET, user tier, DATABASE_URL unset -> 503 unavailable", async () => {
    fakeAuth();
    getPool.mockImplementation(() => null);
    const r = await get();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });

  it("GET maps a service refusal to its status and code", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: false, status: 403, code: "forbidden" });
    const r = await get();
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: { code: "forbidden" } });
  });

  it("token without simap org role -> 403 forbidden, service not called", async () => {
    fakeAuth(["other:role"]);
    const r = await get();
    expect(r.status).toBe(403);
    expect(getOrCreateMember).not.toHaveBeenCalled();
  });

  it("no Authorization -> 401 on GET and PATCH, no network call", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const bare = (method: string) => new Request("http://x/api/me", { method });
    for (const [fn, m] of [
      [GET, "GET"],
      [PATCH, "PATCH"],
    ] as const) {
      const r = await fn(bare(m), ctx);
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: { code: "unauthenticated" } });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/me", () => {
  it("invalid bodies -> 400 invalid_request without a database", async () => {
    fakeAuth();
    getPool.mockImplementation(() => null);
    const bad = [
      patch({ displayName: "x" }, "text/plain"),
      patch({ displayName: "x", sub: "s2" }),
      patch({ displayName: "   " }),
      patch({ displayName: "a".repeat(51) }),
    ];
    for (const p of bad) {
      const r = await p;
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(setOwnDisplayName).not.toHaveBeenCalled();
  });

  it("valid body, DATABASE_URL unset -> 503", async () => {
    fakeAuth();
    getPool.mockImplementation(() => null);
    expect((await patch({ displayName: "An" })).status).toBe(503);
  });

  it("valid body -> 200 same shape as GET, sub from the token", async () => {
    fakeAuth();
    const m = { ...MEMBER, displayName: "An", needsProfile: false };
    setOwnDisplayName.mockResolvedValue({ ok: true, value: m });
    const r = await patch({ displayName: " An " });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      sub: "s1",
      email: "a@example.com",
      org: "o1",
      tier: "user",
      access: "member",
      member: m,
      season: null,
      effects: [],
      announcement: null,
    });
    expect(setOwnDisplayName.mock.calls[0]![2]).toEqual({ sub: "s1", email: "a@example.com" });
    expect(setOwnDisplayName.mock.calls[0]![3]).toBe("An");
  });

  it("service refusal member_deactivated -> 403", async () => {
    fakeAuth();
    setOwnDisplayName.mockResolvedValue({ ok: false, status: 403, code: "member_deactivated" });
    const r = await patch({ displayName: "An" });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: { code: "member_deactivated" } });
  });
});

describe("super admin (D86) on /api/me", () => {
  it("without row: GET returns member null + access super_admin, never calls getOrCreateMember", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(null);
    const r = await get();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      sub: "s1",
      email: "a@example.com",
      org: "o1",
      tier: "admin",
      access: "super_admin",
      member: null,
      season: null,
      effects: [],
      announcement: null,
    });
    expect(getOrCreateMember).not.toHaveBeenCalled();
  });

  it("with an existing row: GET returns that row, no create", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(MEMBER);
    const r = await get();
    expect((await r.json()).member).toEqual(MEMBER);
    expect(getMember.mock.calls[0]![2]).toBe("s1");
    expect(getOrCreateMember).not.toHaveBeenCalled();
  });

  it("without row: PATCH -> 422 no_linked_member, setOwnDisplayName not called", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(null);
    const r = await patch({ displayName: "An" });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "no_linked_member" } });
    expect(setOwnDisplayName).not.toHaveBeenCalled();
  });

  it("member token: GET calls getOrCreateMember and returns access member", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    const r = await get();
    expect((await r.json()).access).toBe("member");
    expect(getOrCreateMember).toHaveBeenCalledTimes(1);
    expect(getMember).not.toHaveBeenCalled();
  });
});

describe("effects field", () => {
  it("GET returns effects from getOrgSettings, read with scope org o1", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    getOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    const r = await get();
    const j = await r.json();
    expect(j.season).toBe("christmas");
    expect(j.effects).toEqual(["snowfall"]);
    expect(getOrgSettings.mock.calls[0]![1]).toMatchObject({ orgId: "o1" });
  });

  it("getOrgSettings throws -> 200 with season null, effects [] and org_season_read_failed logged", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    getOrgSettings.mockRejectedValue(new Error("boom a@example.com"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await get();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.season).toBeNull();
    expect(j.effects).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: "org_season_read_failed" }));
    log.mockRestore();
  });

  it("super-admin GET and PATCH carry effects", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(null);
    getOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    const j = await (await get()).json();
    expect(j.season).toBe("christmas");
    expect(j.effects).toEqual(["snowfall"]);
  });

  it("a getOrCreateMember refusal never reads the season", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: false, status: 403, code: "forbidden" });
    expect((await get()).status).toBe(403);
    expect(getOrgSettings).not.toHaveBeenCalled();
  });

  it("PATCH response and PATCH carry effects", async () => {
    fakeAuth();
    setOwnDisplayName.mockResolvedValue({ ok: true, value: MEMBER });
    getOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    const j = await (await patch({ displayName: "An" })).json();
    expect(j.season).toBe("christmas");
    expect(j.effects).toEqual(["snowfall"]);
  });
});

describe("announcement field (NTF-02)", () => {
  const ANN = {
    id: "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b",
    title: "T",
    versionLabel: null,
    body: "B",
    publishedAt: "2026-12-10T01:02:03.123456Z",
    closed: false,
  };

  it("member GET returns the announcement; read keyed by scope org o1 and sub s1", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    readCurrentAnnouncement.mockResolvedValue(ANN);
    const j = await (await get()).json();
    expect(j.announcement).toEqual(ANN);
    const a = readCurrentAnnouncement.mock.calls[0]!;
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a[2]).toBe("s1");
  });

  it("D86 GET without a member row and PATCH carry the field", async () => {
    fakeAuth([], true);
    getMember.mockResolvedValue(null);
    readCurrentAnnouncement.mockResolvedValue({ ...ANN, closed: true });
    expect((await (await get()).json()).announcement).toEqual({ ...ANN, closed: true });
    fakeAuth();
    setOwnDisplayName.mockResolvedValue({ ok: true, value: MEMBER });
    readCurrentAnnouncement.mockResolvedValue(ANN);
    expect((await (await patch({ displayName: "An" })).json()).announcement).toEqual(ANN);
  });

  it("a failed read -> 200, field absent, other fields intact, one log line without text", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    getOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    readCurrentAnnouncement.mockRejectedValue(new Error("boom a@example.com"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await get();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect("announcement" in j).toBe(false);
    expect(j.season).toBe("christmas");
    expect(j.effects).toEqual(["snowfall"]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: "announcement_read_failed" }));
    log.mockRestore();
  });

  it("a getOrCreateMember refusal never reads the announcement", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: false, status: 403, code: "forbidden" });
    expect((await get()).status).toBe(403);
    expect(readCurrentAnnouncement).not.toHaveBeenCalled();
  });

  it("the field has exactly the MemberAnnouncement keys", async () => {
    fakeAuth();
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    readCurrentAnnouncement.mockResolvedValue(ANN);
    const j = await (await get()).json();
    expect(Object.keys(j.announcement).sort()).toEqual(
      ["body", "closed", "id", "publishedAt", "title", "versionLabel"].sort(),
    );
  });
});

describe("maintenance field (SHL-08)", () => {
  it("an Admin and the D86 grant get maintenance: true on GET and PATCH while the switch is on", async () => {
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    setOwnDisplayName.mockResolvedValue({ ok: true, value: MEMBER });
    getMember.mockResolvedValue(MEMBER);
    for (const [roles, superAdmin] of [
      [["simap:admin"], false],
      [[], true],
    ] as const) {
      fakeAuth([...roles], superAdmin, "maintenance");
      expect((await (await get()).json()).maintenance).toBe(true);
      expect((await (await patch({ displayName: "An" })).json()).maintenance).toBe(true);
    }
  });

  it("the key is absent while the switch is off", async () => {
    fakeAuth(["simap:admin"]);
    getOrCreateMember.mockResolvedValue({ ok: true, value: MEMBER });
    expect("maintenance" in (await (await get()).json())).toBe(false);
  });
});
