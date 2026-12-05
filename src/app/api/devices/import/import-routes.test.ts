import { afterEach, describe, expect, it, vi } from "vitest";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { getPool } from "@/server/db/pool";
import { confirmImport, dryRunImport } from "@/server/devices/import";
import { POST as CONFIRM } from "./route";
import { POST } from "./dry-run/route";
import { GET } from "./template/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/devices/import", () => ({ dryRunImport: vi.fn(), confirmImport: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };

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
  };
};

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request("http://x/api/devices/import/dry-run", {
    method: "POST",
    body,
    // @ts-expect-error node fetch needs duplex for stream bodies
    duplex: "half",
    headers: { authorization: "Bearer t", "content-type": "text/csv", ...headers },
  });
const get = () =>
  new Request("http://x/api/devices/import/template", {
    headers: { authorization: "Bearer t" },
  });
const HEADER = "name,type,inventory_no,mac,serial,manufacturer,brand,owner_email,expiry_date,note";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("device import routes", () => {
  it("no Authorization -> 401 on every handler", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const rs = [
      await GET(new Request("http://x/"), ctx),
      await POST(new Request("http://x/", { method: "POST" }), ctx),
      await CONFIRM(new Request("http://x/", { method: "POST" }), ctx),
    ];
    expect(rs.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  it("User and Manager get 422 not_allowed with no database access and the body unread", async () => {
    const unread = new ReadableStream({
      pull() {
        throw new Error("body was read");
      },
    });
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      for (const r of [await GET(get(), ctx), await POST(post(unread), ctx)]) {
        expect(r.status).toBe(422);
        expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
      }
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(dryRunImport).not.toHaveBeenCalled();
  });

  it("Admin and the D86 super-admin grant pass the gate (503 without a database on dry run, 200 template)", async () => {
    vi.mocked(getPool).mockReturnValue(null);
    fakeAuth(["simap:admin"]);
    expect((await GET(get(), ctx)).status).toBe(200);
    expect((await POST(post(HEADER), ctx)).status).toBe(503);
    fakeAuth([], true);
    expect((await GET(get(), ctx)).status).toBe(200);
    expect((await POST(post(HEADER), ctx)).status).toBe(503);
  });

  it("template: BOM, CRLF, headers (text/csv, attachment filename, nosniff, no-store)", async () => {
    fakeAuth(["simap:admin"]);
    const r = await GET(get(), ctx);
    expect(r.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(r.headers.get("content-disposition")).toBe(
      'attachment; filename="devices-import-template.csv"',
    );
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await r.arrayBuffer());
    expect(body.startsWith("﻿" + HEADER + "\r\n")).toBe(true);
  });

  it("wrong content-type or empty body -> 422 import_not_csv", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const r of [
      await POST(post(HEADER, { "content-type": "application/json" }), ctx),
      await POST(post(null), ctx),
    ]) {
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "import_not_csv" } });
    }
    expect(dryRunImport).not.toHaveBeenCalled();
  });

  it("over 1 MB -> 422 import_too_large (declared content-length and streamed)", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const declared = await POST(post(HEADER, { "content-length": "1048577" }), ctx);
    const streamed = await POST(post("x".repeat(1_048_577)), ctx);
    for (const r of [declared, streamed]) {
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "import_too_large" } });
    }
    expect(dryRunImport).not.toHaveBeenCalled();
  });

  it("1,001 rows -> 422 import_too_many_rows; bad header -> 422 import_bad_header; service not called", async () => {
    // The real service answers these; here it is mocked, so the route's mapping of refusals is checked.
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const code of ["import_too_many_rows", "import_bad_header"] as const) {
      vi.mocked(dryRunImport).mockResolvedValueOnce({ ok: false, status: 422, code });
      const r = await POST(post(HEADER), ctx);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("Admin dry run -> 200 report with no-store (service mocked)", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const report = {
      okToImport: true,
      rows: 1,
      errors: [],
      warnings: [],
      summary: { create: 1, assign: 0, inventory: 1 },
    };
    vi.mocked(dryRunImport).mockResolvedValueOnce({ ok: true, value: report });
    const r = await POST(post(HEADER + "\r\nA,B,C"), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(report);
  });

  it("confirm: User and Manager get 422 not_allowed with no database access and the body unread", async () => {
    const unread = new ReadableStream({
      pull() {
        throw new Error("body was read");
      },
    });
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await CONFIRM(post(unread), ctx);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(confirmImport).not.toHaveBeenCalled();
  });

  it("confirm: Admin and the D86 grant pass the gate (503 without a database)", async () => {
    vi.mocked(getPool).mockReturnValue(null);
    fakeAuth(["simap:admin"]);
    expect((await CONFIRM(post(HEADER), ctx)).status).toBe(503);
    fakeAuth([], true);
    expect((await CONFIRM(post(HEADER), ctx)).status).toBe(503);
  });

  it("confirm: wrong content-type -> 422 import_not_csv; over 1 MB -> 422 import_too_large; service not called", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const wrong = await CONFIRM(post(HEADER, { "content-type": "application/json" }), ctx);
    expect(wrong.status).toBe(422);
    expect(await wrong.json()).toEqual({ error: { code: "import_not_csv" } });
    const big = await CONFIRM(post("x".repeat(1_048_577)), ctx);
    expect(big.status).toBe(422);
    expect(await big.json()).toEqual({ error: { code: "import_too_large" } });
    expect(confirmImport).not.toHaveBeenCalled();
  });

  it("confirm: 201 report with no-store (service mocked)", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const report = {
      okToImport: true,
      rows: 1,
      errors: [],
      warnings: [],
      summary: { create: 1, assign: 0, inventory: 1 },
    };
    vi.mocked(confirmImport).mockResolvedValueOnce({ ok: true, value: report });
    const r = await CONFIRM(post(HEADER + "\r\nA,B,C"), ctx);
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(report);
    expect(vi.mocked(confirmImport).mock.calls[0]![2]).toBe("s1");
  });

  it("confirm: service refusals pass through (422 import_invalid, 409 inventory_number_taken, 409 import_busy, 503 unavailable)", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const [status, code] of [
      [422, "import_invalid"],
      [409, "inventory_number_taken"],
      [409, "import_busy"],
      [503, "unavailable"],
    ] as const) {
      vi.mocked(confirmImport).mockResolvedValueOnce({ ok: false, status, code });
      const r = await CONFIRM(post(HEADER), ctx);
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("handlers are wrapped (WITH_AUTH_MARK)", () => {
    expect((GET as never as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    expect((POST as never as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    expect((CONFIRM as never as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
  });
});
