import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.hoisted(() => vi.fn(() => ({})));
const svc = vi.hoisted(() => ({
  bulkAssign: vi.fn(),
  bulkTakeBack: vi.fn(),
  bulkDelete: vi.fn(),
}));
const exp = vi.hoisted(() => ({ exportSelectedDevices: vi.fn() }));
vi.mock("@/server/devices/bulk", () => svc);
vi.mock("@/server/export/export", () => exp);
vi.mock("@/server/db/pool", () => ({ getPool }));

import { POST as ASSIGN } from "./assign/route";
import { POST as TAKE_BACK } from "./take-back/route";
import { POST as DELETE } from "./delete/route";
import { POST as EXPORT } from "./export/route";

const ISSUER = "https://api.mmlabs.online";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const M = "33333333-3333-4333-8333-333333333333";
const noParams = { params: Promise.resolve({}) };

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

const req = (body?: unknown, type = "application/json") =>
  new Request("http://x/api/devices/bulk/x", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": type, authorization: "Bearer t" },
  });
const all = [
  ["assign", ASSIGN, { ids: [A], memberId: M }],
  ["take-back", TAKE_BACK, { ids: [A] }],
  ["delete", DELETE, { ids: [A] }],
  ["export", EXPORT, { ids: [A] }],
] as const;
const report = { action: "delete", requested: 1, done: [{ id: A }], skipped: [] };

beforeEach(() => {
  for (const f of [...Object.values(svc), ...Object.values(exp), getPool]) f.mockReset();
  getPool.mockReturnValue({});
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("bulk device routes", () => {
  it("Manager and User get 422 not_allowed on all four routes; services and getPool not called", async () => {
    for (const role of ["simap:manager", "simap:user"]) {
      fakeAuth([role]);
      for (const [, POST, body] of all) {
        const r = await POST(req(body), noParams);
        expect([r.status, await r.json()]).toEqual([422, { error: { code: "not_allowed" } }]);
      }
    }
    expect(getPool).not.toHaveBeenCalled();
    for (const f of [...Object.values(svc), ...Object.values(exp)])
      expect(f).not.toHaveBeenCalled();
  });

  it("Admin: 200 no-store; the service gets ctx.scope, ctx.sub and the deduped ids", async () => {
    fakeAuth(["simap:admin"]);
    svc.bulkAssign.mockResolvedValue({ ok: true, value: { ...report, action: "assign" } });
    svc.bulkTakeBack.mockResolvedValue({ ok: true, value: { ...report, action: "take_back" } });
    svc.bulkDelete.mockResolvedValue({ ok: true, value: report });
    const a = await ASSIGN(req({ ids: [A, B, A], memberId: M, note: "n" }), noParams);
    const t = await TAKE_BACK(req({ ids: [A, A] }), noParams);
    const d = await DELETE(req({ ids: [B] }), noParams);
    for (const r of [a, t, d]) {
      expect(r.status).toBe(200);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
    }
    expect((await d.json()).action).toBe("delete");
    const [, scopeArg, sub, ids, assign] = svc.bulkAssign.mock.calls[0]!;
    expect(scopeArg).toBeTruthy();
    expect([sub, ids, assign]).toEqual(["s1", [A, B], { memberId: M, note: "n", expiresOn: null }]);
    expect(svc.bulkTakeBack.mock.calls[0]!.slice(2)).toEqual(["s1", [A]]);
    expect(svc.bulkDelete.mock.calls[0]!.slice(2)).toEqual(["s1", [B]]);
  });

  it("bad bodies are 422 invalid_request / bulk_empty / bulk_too_many; the service is not called", async () => {
    fakeAuth(["simap:admin"]);
    const cases: [unknown, string, string?][] = [
      [{ ids: "x" }, "invalid_request"],
      [{ ids: [A], extra: 1 }, "invalid_request"],
      [{ ids: [] }, "bulk_empty"],
      [{ ids: Array(1001).fill(A) }, "bulk_too_many"],
    ];
    for (const [, POST] of all.slice(1)) {
      for (const [body, code] of cases) {
        const r = await POST(req(body), noParams);
        expect([r.status, await r.json()]).toEqual([422, { error: { code } }]);
      }
      const wrong = await POST(req({ ids: [A] }, "text/plain"), noParams);
      expect(wrong.status).toBe(422);
    }
    const bad = await ASSIGN(req({ ids: [A] }), noParams);
    expect(bad.status).toBe(422);
    for (const f of [...Object.values(svc), ...Object.values(exp)])
      expect(f).not.toHaveBeenCalled();
  });

  it("a service refusal is 422 with that code", async () => {
    fakeAuth(["simap:admin"]);
    svc.bulkAssign.mockResolvedValue({ ok: false, status: 422, code: "member_not_assignable" });
    svc.bulkTakeBack.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    for (const [r, code] of [
      [await ASSIGN(req({ ids: [A], memberId: M }), noParams), "member_not_assignable"],
      [await TAKE_BACK(req({ ids: [A] }), noParams), "not_allowed"],
    ] as const) {
      expect([r.status, await r.json()]).toEqual([422, { error: { code } }]);
    }
  });

  it("503 when there is no pool", async () => {
    fakeAuth(["simap:admin"]);
    getPool.mockReturnValue(null as never);
    const r = await DELETE(req({ ids: [A] }), noParams);
    expect(r.status).toBe(503);
  });

  it("export: text/csv with BOM and CRLF, attachment, nosniff, X-Export-Skipped", async () => {
    fakeAuth(["simap:admin"]);
    exp.exportSelectedDevices.mockResolvedValue({
      columns: ["Name", "Type"],
      rows: [["Laptop Á", "laptop"]],
      truncated: false,
    });
    const r = await EXPORT(req({ ids: [A, B] }), noParams);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(r.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="simap-devices-.*\.csv"$/,
    );
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("X-Export-Skipped")).toBe("1");
    expect(exp.exportSelectedDevices.mock.calls[0]![2]).toEqual([A, B]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(await r.arrayBuffer())).toBe(
      "﻿Name,Type\r\nLaptop Á,laptop\r\n",
    );
  });
});
