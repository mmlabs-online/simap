import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.hoisted(() => vi.fn(() => ({})));
const svc = vi.hoisted(() => ({
  bulkReturn: vi.fn(),
  bulkTransfer: vi.fn(),
  bulkPlace: vi.fn(),
}));
vi.mock("@/server/devices/bulk", () => svc);
vi.mock("@/server/db/pool", () => ({ getPool }));

import { POST as RETURN } from "./return/route";
import { POST as TRANSFER } from "./transfer/route";
import { POST as PLACEMENT } from "./placement/route";

const ISSUER = "https://api.mmlabs.online";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const M = "33333333-3333-4333-8333-333333333333";
const S = "55555555-5555-4555-8555-555555555555";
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
  new Request("http://x/api/devices/mine/bulk/x", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": type, authorization: "Bearer t" },
  });
const all = [
  ["return", RETURN, { ids: [A] }],
  ["transfer", TRANSFER, { ids: [A], toMemberId: M }],
  ["placement", PLACEMENT, { ids: [A], seatId: S, role: "secondary" }],
] as const;
const report = (action: string) => ({
  action,
  requested: 1,
  done: [{ id: A }],
  skipped: [],
});

beforeEach(() => {
  for (const f of [...Object.values(svc), getPool]) f.mockReset();
  getPool.mockReturnValue({});
  svc.bulkReturn.mockResolvedValue({ ok: true, value: report("return") });
  svc.bulkTransfer.mockResolvedValue({ ok: true, value: report("transfer") });
  svc.bulkPlace.mockResolvedValue({ ok: true, value: report("place") });
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("holder bulk device routes", () => {
  it("User, Manager and Admin: 200 no-store; service gets ctx.scope, ctx.sub and the deduped ids/values (no tier passed)", async () => {
    for (const role of ["simap:user", "simap:manager", "simap:admin"]) {
      fakeAuth([role]);
      for (const f of Object.values(svc)) f.mockClear();
      const r = await RETURN(req({ ids: [A, B, A], note: "n" }), noParams);
      const t = await TRANSFER(req({ ids: [A, A], toMemberId: M, note: "x" }), noParams);
      const p = await PLACEMENT(req({ ids: [B], seatId: S, role: "primary" }), noParams);
      for (const x of [r, t, p]) {
        expect(x.status).toBe(200);
        expect(x.headers.get("Cache-Control")).toBe("no-store");
      }
      expect((await t.json()).action).toBe("transfer");
      expect(svc.bulkReturn.mock.calls[0]!.length).toBe(5);
      expect(svc.bulkReturn.mock.calls[0]![1]).toBeTruthy();
      expect(svc.bulkReturn.mock.calls[0]!.slice(2)).toEqual(["s1", [A, B], { note: "n" }]);
      expect(svc.bulkTransfer.mock.calls[0]!.slice(2)).toEqual([
        "s1",
        [A],
        { toMemberId: M, note: "x" },
      ]);
      expect(svc.bulkPlace.mock.calls[0]!.slice(2)).toEqual([
        "s1",
        [B],
        { seatId: S, role: "primary" },
      ]);
    }
  });

  it("bad bodies are 422 invalid_request / bulk_empty / bulk_too_many; service not called", async () => {
    fakeAuth(["simap:user"]);
    const cases: [unknown, string][] = [
      [{ ids: "x" }, "invalid_request"],
      [{ ids: [A], extra: 1 }, "invalid_request"],
      [{ ids: [] }, "bulk_empty"],
      [{ ids: Array(1001).fill(A) }, "bulk_too_many"],
    ];
    for (const [, POST] of all) {
      for (const [body, code] of cases) {
        const r = await POST(req(body), noParams);
        expect([r.status, await r.json()]).toEqual([422, { error: { code } }]);
      }
      const wrong = await POST(req({ ids: [A] }, "text/plain"), noParams);
      expect(wrong.status).toBe(422);
    }
    expect((await TRANSFER(req({ ids: [A] }), noParams)).status).toBe(422);
    expect((await PLACEMENT(req({ ids: [A], seatId: S }), noParams)).status).toBe(422);
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  });

  it("a service refusal is returned with its status and code; 503 without a pool; no 401/403 from the handler", async () => {
    fakeAuth(["simap:user"]);
    const refusal = { ok: false, status: 422, code: "not_allowed" };
    svc.bulkReturn.mockResolvedValue(refusal);
    svc.bulkTransfer.mockResolvedValue({ ok: false, status: 422, code: "invalid_recipient" });
    svc.bulkPlace.mockResolvedValue({ ok: false, status: 422, code: "seat_not_yours" });
    const codes = ["not_allowed", "invalid_recipient", "seat_not_yours"];
    for (const [i, [, POST, body]] of all.entries()) {
      const r = await POST(req(body), noParams);
      expect([r.status, await r.json()]).toEqual([422, { error: { code: codes[i] } }]);
    }
    getPool.mockReturnValue(undefined as never);
    for (const [, POST, body] of all) {
      const r = await POST(req(body), noParams);
      expect([r.status, await r.json()]).toEqual([503, { error: { code: "unavailable" } }]);
    }
  });
});
