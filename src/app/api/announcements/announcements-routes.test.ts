import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import {
  closeAnnouncement,
  listAnnouncementHistory,
  publishAnnouncement,
  withdrawAnnouncement,
} from "@/server/announcements/announcements";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { GET as HISTORY, POST as PUBLISH } from "./route";
import { POST as WITHDRAW } from "./[id]/withdraw/route";
import { POST as CLOSE } from "./[id]/close/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/announcements/announcements", () => ({
  publishAnnouncement: vi.fn(),
  listAnnouncementHistory: vi.fn(),
  withdrawAnnouncement: vi.fn(),
  closeAnnouncement: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const REQ = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const SA_KEY = "simap:super-admin";
const USER = "simap:user";
const MANAGER = "simap:manager";
const ADMIN = "simap:admin";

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
      superAdminRole: superAdmin ? SA_KEY : null,
      accessAudit: async () => {},
    },
  };
};

const req = (url: string, body?: unknown) =>
  new Request(`http://x${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const withId = (id: string) => ({ params: Promise.resolve({ id }) });
const ctx = { params: Promise.resolve({}) };
const pub = (o: Record<string, unknown> = {}, body?: string) =>
  PUBLISH(req("/api/announcements", body ?? { requestId: REQ, title: "T", body: "B", ...o }), ctx);
const ADM = {
  id: ID,
  title: "T",
  versionLabel: null,
  body: "B",
  publishedAt: "2026-12-10T01:02:03.123456Z",
  publishedBy: { sub: "s1", displayName: "An" },
  withdrawnAt: null,
  current: true,
  closedCount: 2,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

const arrange = () => {
  vi.mocked(getPool).mockReturnValue({} as never);
};

describe("announcements routes", () => {
  it("every export goes through withAuth", () => {
    for (const h of [PUBLISH, HISTORY, WITHDRAW, CLOSE]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("User and Manager get 403 forbidden on publish, history and withdraw; no service call", async () => {
    for (const role of [USER, MANAGER]) {
      fakeAuth([role]);
      arrange();
      const rs = [
        await pub(),
        await HISTORY(req("/api/announcements"), ctx),
        await WITHDRAW(req(`/api/announcements/${ID}/withdraw`, {}), withId(ID)),
      ];
      for (const r of rs) {
        expect(r.status).toBe(403);
        expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      }
    }
    expect(publishAnnouncement).not.toHaveBeenCalled();
    expect(listAnnouncementHistory).not.toHaveBeenCalled();
    expect(withdrawAnnouncement).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it("Admin and the D86 grant pass publish, history and withdraw", async () => {
    vi.mocked(publishAnnouncement).mockResolvedValue({
      ok: true,
      status: 201,
      announcement: ADM,
    });
    vi.mocked(listAnnouncementHistory).mockResolvedValue({ items: [], nextCursor: null });
    vi.mocked(withdrawAnnouncement).mockResolvedValue({
      ok: true,
      status: 200,
      announcement: ADM,
    });
    for (const [roles, sa] of [
      [[ADMIN], false],
      [[], true],
    ] as const) {
      fakeAuth([...roles], sa);
      arrange();
      expect((await pub()).status).toBe(201);
      expect((await HISTORY(req("/api/announcements"), ctx)).status).toBe(200);
      expect(
        (await WITHDRAW(req(`/api/announcements/${ID}/withdraw`, {}), withId(ID))).status,
      ).toBe(200);
    }
  });

  it("publish: malformed JSON, non-object, extra key, bad requestId -> 400; no service call", async () => {
    fakeAuth([ADMIN]);
    arrange();
    const rs = [
      await pub({}, "{nope"),
      await pub({}, '"x"'),
      await pub({ sub: "other" }),
      await pub({ org: "o2" }),
      await pub({ requestId: "NOT-A-UUID" }),
    ];
    for (const r of rs) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(publishAnnouncement).not.toHaveBeenCalled();
  });

  it("publish: blank title, long label, empty body -> 422 per field; no service or pool call", async () => {
    fakeAuth([ADMIN]);
    const cases = [
      [{ title: " " }, "invalid_title"],
      [{ versionLabel: "a".repeat(21) }, "invalid_version_label"],
      [{ body: "" }, "invalid_body"],
    ] as const;
    for (const [o, c] of cases) {
      const r = await pub(o);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: c } });
    }
    expect(publishAnnouncement).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it("publish: 201, 200 replay, 409 not_allowed; service gets pool, scope, sub and the validator value", async () => {
    fakeAuth([ADMIN]);
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    vi.mocked(publishAnnouncement).mockResolvedValueOnce({
      ok: true,
      status: 201,
      announcement: ADM,
    });
    let r = await pub();
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ announcement: ADM });
    const a = vi.mocked(publishAnnouncement).mock.calls[0]!;
    expect(a[0]).toBe(pool);
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a[2]).toEqual({ sub: "s1" });
    expect(a[3]).toEqual({ requestId: REQ, title: "T", versionLabel: null, body: "B" });

    vi.mocked(publishAnnouncement).mockResolvedValueOnce({
      ok: true,
      status: 200,
      announcement: ADM,
    });
    r = await pub();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ announcement: ADM });

    vi.mocked(publishAnnouncement).mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
    r = await pub();
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
  });

  it("publish: no pool -> 503 unavailable", async () => {
    fakeAuth([ADMIN]);
    vi.mocked(getPool).mockReturnValue(null as never);
    const r = await pub();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });

  it("history: defaults, bad params -> 400, page returned unchanged", async () => {
    fakeAuth([ADMIN]);
    arrange();
    const page = { items: [ADM], nextCursor: null };
    vi.mocked(listAnnouncementHistory).mockResolvedValue(page);
    const r = await HISTORY(req("/api/announcements"), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(page);
    expect(vi.mocked(listAnnouncementHistory).mock.calls[0]![2]).toEqual({ limit: 20 });
    vi.mocked(listAnnouncementHistory).mockClear();
    for (const q of ["limit=0", "limit=51", "limit=abc", "limit=1&limit=2", "cursor=%%bad"]) {
      const b = await HISTORY(req(`/api/announcements?${q}`), ctx);
      expect(b.status).toBe(400);
      expect(await b.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(listAnnouncementHistory).not.toHaveBeenCalled();
  });

  it("withdraw: bad id 404 before service and pool; service 404, 409, 200", async () => {
    fakeAuth([ADMIN]);
    for (const id of ["not-a-uuid", ID.toUpperCase()]) {
      const r = await WITHDRAW(req(`/api/announcements/${id}/withdraw`, {}), withId(id));
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: { code: "not_found" } });
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(withdrawAnnouncement).not.toHaveBeenCalled();

    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const call = () => WITHDRAW(req(`/api/announcements/${ID}/withdraw`, {}), withId(ID));
    vi.mocked(withdrawAnnouncement).mockResolvedValueOnce({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect((await call()).status).toBe(404);
    vi.mocked(withdrawAnnouncement).mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "not_current",
    });
    const c = await call();
    expect(c.status).toBe(409);
    expect(await c.json()).toEqual({ error: { code: "not_current" } });
    vi.mocked(withdrawAnnouncement).mockResolvedValueOnce({
      ok: true,
      status: 200,
      announcement: ADM,
    });
    const ok = await call();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ announcement: ADM });
    const a = vi.mocked(withdrawAnnouncement).mock.calls[2]!;
    expect(a[0]).toBe(pool);
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a[2]).toEqual({ sub: "s1" });
    expect(a[3]).toBe(ID);
  });

  it("close: User, Manager, Admin and D86 -> 204, empty body, no-store; keyed by token sub", async () => {
    for (const [roles, sa] of [
      [[USER], false],
      [[MANAGER], false],
      [[ADMIN], false],
      [[], true],
    ] as const) {
      fakeAuth([...roles], sa);
      const pool = {};
      vi.mocked(getPool).mockReturnValue(pool as never);
      vi.mocked(closeAnnouncement).mockClear();
      vi.mocked(closeAnnouncement).mockResolvedValue({ ok: true });
      const r = await CLOSE(req(`/api/announcements/${ID}/close`, { sub: "evil" }), withId(ID));
      expect(r.status).toBe(204);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.text()).toBe("");
      const a = vi.mocked(closeAnnouncement).mock.calls[0]!;
      expect(a[0]).toBe(pool);
      expect(a[1]).toMatchObject({ orgId: "o1" });
      expect(a[2]).toBe("s1");
      expect(a[3]).toBe(ID);
    }
  });

  it("close: bad id -> 404 without service; service 404 -> 404 not_found", async () => {
    fakeAuth([USER]);
    arrange();
    const bad = await CLOSE(req("/api/announcements/x/close", {}), withId("x"));
    expect(bad.status).toBe(404);
    expect(closeAnnouncement).not.toHaveBeenCalled();
    vi.mocked(closeAnnouncement).mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    const r = await CLOSE(req(`/api/announcements/${ID}/close`, {}), withId(ID));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: { code: "not_found" } });
  });
});
